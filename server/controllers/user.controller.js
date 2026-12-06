import { randomInt } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import pool from "../config/database.js";
import { client } from "../utils/redisClient.js";
import { HttpError } from "../utils/httpError.js";
import { withTransaction } from "../utils/withTransaction.js";
import { authCookieOptions, issueAuthTokens } from "../utils/authTokens.js";

const RESET_CODE_TTL_MS = 15 * 60 * 1000;
const PROFILE_CACHE_TTL_SECONDS = 3600;

// Used when the email doesn't exist so login takes the same time either way
// (otherwise the faster response reveals which emails are registered).
const DUMMY_HASH = await bcrypt.hash("dummy-password-for-timing", 10);

const profileKey = (userId) => `user:${userId}:profile`;

// Postgres error code for a UNIQUE constraint violation.
const UNIQUE_VIOLATION = "23505";

// Email arrives trimmed + lowercased from validate (see user.routes.js).

export const registerUser = async (req, res) => {
  const { firstName, lastName, email, password, confirmPassword } = req.body;

  if (confirmPassword !== password) {
    throw new HttpError(400, "Passwords do not match");
  }

  const hashedPassword = await bcrypt.hash(password, 10);

  const result = await pool.query(
    `
      WITH new_user AS (
        INSERT INTO users(first_name, last_name, email, password)
        VALUES($1, $2, $3, $4)
        ON CONFLICT (email) DO NOTHING
        RETURNING id, email, first_name, role
      ),
      new_cart AS (
        INSERT INTO cart (user_id)
        SELECT id FROM new_user
      )
      SELECT id, email, first_name, role FROM new_user
    `,
    [firstName, lastName, email, hashedPassword],
  );

  if (result.rowCount === 0) {
    throw new HttpError(409, "Email already exists");
  }

  const user = result.rows[0];

  await client.rPush(
    "queue:email",
    JSON.stringify({
      type: "register",
      to: user.email,
      data: { name: user.first_name },
    }),
  );

  await issueAuthTokens(res, user);

  return res.status(201).json({
    message: "Registration successful",
    userId: user.id,
    email: user.email,
    role: user.role,
  });
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  const { rows } = await pool.query(
    `
      SELECT id, first_name, last_name, email, password, role
      FROM users
      WHERE email=$1
    `,
    [email],
  );

  const user = rows[0];

  // Always run bcrypt, even when the user doesn't exist (timing).
  const passwordMatches = await bcrypt.compare(
    password,
    user ? user.password : DUMMY_HASH,
  );

  if (!user || !passwordMatches) {
    throw new HttpError(401, "Invalid credentials");
  }

  await issueAuthTokens(res, user);

  const profile = {
    id: user.id,
    email: user.email,
    role: user.role,
    first_name: user.first_name,
    last_name: user.last_name,
  };

  await client.set(profileKey(user.id), JSON.stringify(profile), {
    EX: PROFILE_CACHE_TTL_SECONDS,
  });

  return res.status(200).json({ message: "Logged in successfully" });
};

export const logoutUser = async (req, res) => {
  const { userId } = req.user;

  await client.del(`refresh:${userId}`);
  res.clearCookie("accessToken");
  res.clearCookie("refreshToken");

  return res.status(200).json({ message: "Logout successfully" });
};

export const getMe = async (req, res) => {
  const { userId } = req.user;

  const cache = await client.get(profileKey(userId));

  if (cache) {
    return res.status(200).json(JSON.parse(cache));
  }

  const user = await pool.query(
    `SELECT id, first_name, last_name, email, role FROM users WHERE id=$1`,
    [userId],
  );

  if (user.rowCount === 0) {
    throw new HttpError(404, "User not found");
  }

  await client.set(profileKey(userId), JSON.stringify(user.rows[0]), {
    EX: PROFILE_CACHE_TTL_SECONDS,
  });

  return res.status(200).json(user.rows[0]);
};

export const getAllUsers = async (req, res) => {
  const users = await pool.query(`
    SELECT email, first_name, last_name, role
    FROM users
  `);

  // An empty list is a valid answer, not a "not found".
  return res.status(200).json(users.rows);
};

export const updateUserInfo = async (req, res) => {
  const { userId } = req.user;
  const { firstName, lastName, email } = req.body;

  let result;

  try {
    result = await pool.query(
      `
        UPDATE users
        SET first_name=$1, last_name=$2, email=$3
        WHERE id=$4
        RETURNING id, email, role
      `,
      [firstName, lastName, email, userId],
    );
  } catch (error) {
    if (error.code === UNIQUE_VIOLATION) {
      throw new HttpError(409, "Email already in use");
    }
    throw error;
  }

  if (result.rowCount === 0) {
    throw new HttpError(404, "User not found");
  }

  await client.del(profileKey(userId));

  // The tokens carry the email, so re-issue them with the new one.
  await issueAuthTokens(res, result.rows[0]);

  return res.status(200).json({ message: "Profile updated successfully" });
};

export const activateUserAccount = async (req, res) => {
  const { userId } = req.user;

  const update = await pool.query(
    `UPDATE users SET is_active=true WHERE id=$1 RETURNING id`,
    [userId],
  );

  if (update.rowCount === 0) {
    throw new HttpError(404, "User not found");
  }

  return res.status(200).json({ message: "Account activated successfully" });
};

export const deactivateUserAccount = async (req, res) => {
  const { userId } = req.user;

  const update = await pool.query(
    `UPDATE users SET is_active=false WHERE id=$1 RETURNING id`,
    [userId],
  );

  if (update.rowCount === 0) {
    throw new HttpError(
      400,
      "Error deactivating account. Please contact customer support",
    );
  }

  return res.status(200).json({ message: "Account deactivated successfully" });
};

// ─── Password reset ───────────────────────────────────────────────────────
// 1. get-code:    email            -> code emailed (same answer either way)
// 2. verify-code: email + code     -> resetToken cookie
// 3. reset:       resetToken + pwd -> password changed, logged in

const GENERIC_CODE_MESSAGE =
  "If an account exists for this email, a code has been sent";

export const generateCode = async (req, res) => {
  const { email } = req.body;

  const code = randomInt(100000, 1000000).toString();
  const hashedCode = await bcrypt.hash(code, 10);
  const expiration = new Date(Date.now() + RESET_CODE_TTL_MS);

  // Transaction: replace any previous code atomically. No network calls here.
  const userExists = await withTransaction(async (db) => {
    const user = await db.query(`SELECT id FROM users WHERE email=$1`, [
      email,
    ]);

    if (user.rowCount === 0) return false;

    const userId = user.rows[0].id;

    await db.query(`DELETE FROM password_reset WHERE user_id=$1`, [userId]);

    await db.query(
      `
        INSERT INTO password_reset(user_id, reset_code, code_expiration)
        VALUES($1, $2, $3)
      `,
      [userId, hashedCode, expiration],
    );

    return true;
  });

  if (userExists) {
    await client.rPush(
      "queue:email",
      JSON.stringify({
        type: "password",
        to: email,
        data: { tempCode: code },
      }),
    );
  }

  // Same response whether or not the email exists (no account enumeration).
  return res.status(200).json({ message: GENERIC_CODE_MESSAGE });
};

export const verifyCode = async (req, res) => {
  const { email, resetCode } = req.body;

  const { rows } = await pool.query(
    `
      SELECT pr.user_id, pr.reset_code, pr.code_expiration
      FROM password_reset pr
      JOIN users u ON pr.user_id = u.id
      WHERE u.email=$1
    `,
    [email],
  );

  const resetRequest = rows[0];

  if (!resetRequest) {
    throw new HttpError(400, "Invalid or expired code");
  }

  if (new Date() > resetRequest.code_expiration) {
    await pool.query(`DELETE FROM password_reset WHERE user_id=$1`, [
      resetRequest.user_id,
    ]);
    throw new HttpError(400, "Code expired. Please request a new code.");
  }

  const isValid = await bcrypt.compare(resetCode, resetRequest.reset_code);

  if (!isValid) {
    throw new HttpError(400, "Invalid or expired code");
  }

  const resetToken = jwt.sign(
    { email, purpose: "password-reset" },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: "15m" },
  );

  res.cookie("resetToken", resetToken, authCookieOptions(RESET_CODE_TTL_MS));

  return res.status(200).json({ message: "Code verified" });
};

export const resetPassword = async (req, res) => {
  const { resetToken } = req.cookies;
  const { newPassword, confirmPassword } = req.body;

  let decoded;

  try {
    decoded = jwt.verify(resetToken, process.env.JWT_ACCESS_SECRET);
  } catch {
    throw new HttpError(401, "Reset session expired. Please start again.");
  }

  // A normal access token is signed with the same secret: reject it.
  if (decoded.purpose !== "password-reset") {
    throw new HttpError(401, "Not authorized");
  }

  if (newPassword !== confirmPassword) {
    throw new HttpError(400, "Passwords do not match");
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);

  const user = await withTransaction(async (db) => {
    const update = await db.query(
      `UPDATE users SET password=$1 WHERE email=$2 RETURNING id, email, role`,
      [hashedPassword, decoded.email],
    );

    if (update.rowCount === 0) {
      throw new HttpError(404, "User not found");
    }

    await db.query(`DELETE FROM password_reset WHERE user_id=$1`, [
      update.rows[0].id,
    ]);

    return update.rows[0];
  });

  res.clearCookie("resetToken");

  // Overwrites refresh:<id>, so any old session's refresh token stops working.
  await issueAuthTokens(res, user);

  return res.status(200).json({ message: "Password reset successfully" });
};
