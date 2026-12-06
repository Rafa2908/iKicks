import jwt from "jsonwebtoken";
import { client } from "./redisClient.js";

const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000;
const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

// One place for cookie settings so every route gets the same, correct
// sameSite/secure combination. Browsers reject sameSite "none" without secure.
export const authCookieOptions = (maxAge) => {
  const isProduction = process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    maxAge,
  };
};

// Signs access + refresh tokens, stores the refresh token in Redis
// (one per user, so issuing a new one invalidates the old one) and sets
// both cookies. `user` needs id, email and role.
export const issueAuthTokens = async (res, user) => {
  const payload = { userId: user.id, email: user.email, role: user.role };

  const accessToken = jwt.sign(payload, process.env.JWT_ACCESS_SECRET, {
    expiresIn: "15m",
  });

  const refreshToken = jwt.sign(payload, process.env.JWT_REFRESH_SECRET, {
    expiresIn: "7d",
  });

  await client.set(`refresh:${user.id}`, refreshToken, {
    EX: REFRESH_TOKEN_TTL_SECONDS,
  });

  res.cookie("accessToken", accessToken, authCookieOptions(ACCESS_TOKEN_TTL_MS));
  res.cookie(
    "refreshToken",
    refreshToken,
    authCookieOptions(REFRESH_TOKEN_TTL_SECONDS * 1000),
  );
};
