import { HttpError } from "./httpError.js";

// Letters from any language (José, Zoë, Nuñez), spaces, apostrophes, hyphens.
// Must start with a letter, 2-50 characters total.
const NAME_REGEX = /^\p{L}[\p{L} '-]{1,49}$/u;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// At least 1 lowercase, 1 uppercase, 1 digit and 1 character that is not a
// letter or digit (any symbol). Length is checked separately.
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/;
const CODE_REGEX = /^\d{6}$/;

const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MIN_LENGTH = 8;
// bcrypt ignores everything after the first 72 bytes.
const PASSWORD_MAX_BYTES = 72;

// ─── Rules ────────────────────────────────────────────────────────────────
// A rule receives the value and returns null (valid) or an error message.

export const required = (value) =>
  value === undefined || value === null || value === "" ? "is required" : null;

export const positiveInt = (value) =>
  value < 1 || !Number.isInteger(value)
    ? "must be a positive whole number"
    : null;

export const positiveNumber = (value) =>
  !Number.isFinite(value) || value <= 0 ? "must be a positive number" : null;

export const nonEmptyString = (value) =>
  typeof value !== "string" || value.trim() === ""
    ? "must be a non-empty string"
    : null;

export const nameVerification = (value) =>
  typeof value !== "string" || !NAME_REGEX.test(value)
    ? "must be 2-50 letters and may only contain spaces, apostrophes or hyphens"
    : null;

export const emailVerification = (value) =>
  typeof value !== "string" ||
  value.length > EMAIL_MAX_LENGTH ||
  !EMAIL_REGEX.test(value)
    ? "must be a valid email address"
    : null;

export const passwordVerification = (value) =>
  typeof value !== "string" ||
  value.length < PASSWORD_MIN_LENGTH ||
  Buffer.byteLength(value, "utf8") > PASSWORD_MAX_BYTES ||
  !PASSWORD_REGEX.test(value)
    ? "must be 8-72 characters and include an uppercase letter, a lowercase letter, a number and a symbol"
    : null;

export const sixDigitCode = (value) =>
  typeof value !== "string" || !CODE_REGEX.test(value)
    ? "must be a 6-digit code"
    : null;

// ─── Transforms ───────────────────────────────────────────────────────────
// A transform receives the value and returns the NEW value instead of an
// error. `validate` recognises them by the `isTransform` flag.
// Put them after the type checks so they always receive a string.

const transform = (fn) => Object.assign(fn, { isTransform: true });

export const trim = transform((value) =>
  typeof value === "string" ? value.trim() : value,
);

export const toLowerCase = transform((value) =>
  typeof value === "string" ? value.toLowerCase() : value,
);

// ─── Middleware ───────────────────────────────────────────────────────────

export const validate = (rules) => (req, res, next) => {
  const body = req.body ?? {};
  const errors = [];
  const clean = {};

  for (const [field, fieldRules] of Object.entries(rules)) {
    let value = body[field];
    let message = null;

    for (const rule of fieldRules) {
      if (rule.isTransform) {
        value = rule(value);
        continue;
      }

      message = rule(value);
      if (message) break;
    }

    if (message) {
      errors.push({ field, message: `${field} ${message}` });
    } else {
      clean[field] = value;
    }
  }

  if (errors.length > 0) {
    throw new HttpError(400, "Validation failed", errors);
  }

  req.body = clean;
  next();
};
