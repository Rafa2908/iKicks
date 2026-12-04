import { HttpError } from "./httpError.js";

const NAME_REGEX = /^[a-zA-Z\s'-]{2,50}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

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
  typeof value !== "string" || value.length > 255 || !NAME_REGEX.test(value)
    ? "Please provide a valid first name or/and last name"
    : null;

export const emailVerification = (value) =>
  typeof value !== "string" || !EMAIL_REGEX.test(value)
    ? "Please provide a valid email"
    : null;

export const passwordVerification = (value) =>
  typeof value !== "string" || value.length < 8 || !PASSWORD_REGEX.test(value)
    ? "Password must be at least 8 characters long, 1 uppercase, 1 lowercase, 1 number, and 1 special character"
    : null;

export const validate = (rules) => (req, res, next) => {
  const body = req.body ?? {};
  const errors = [];
  const clean = {};

  for (const [field, fieldRules] of Object.entries(rules)) {
    const value = body[field];

    let message = null;

    for (const rule of fieldRules) {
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
