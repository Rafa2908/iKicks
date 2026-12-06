import { describe, it, expect, jest } from "@jest/globals";
import {
  emailVerification,
  nameVerification,
  nonEmptyString,
  passwordVerification,
  required,
  sixDigitCode,
  toLowerCase,
  trim,
  validate,
} from "../utils/validator.js";
import { HttpError } from "../utils/httpError.js";

describe("nameVerification", () => {
  it("accepts accented and hyphenated names", () => {
    expect(nameVerification("José")).toBeNull();
    expect(nameVerification("Mary-Jane O'Neil")).toBeNull();
  });

  it("rejects digits, a single letter and non-strings", () => {
    expect(nameVerification("J0se")).not.toBeNull();
    expect(nameVerification("J")).not.toBeNull();
    expect(nameVerification(42)).not.toBeNull();
  });
});

describe("emailVerification", () => {
  it("accepts a normal email", () => {
    expect(emailVerification("jose@mail.com")).toBeNull();
  });

  it("rejects malformed, too long and non-string values", () => {
    expect(emailVerification("jose@mail")).not.toBeNull();
    expect(emailVerification(`${"a".repeat(250)}@x.com`)).not.toBeNull();
    expect(emailVerification(undefined)).not.toBeNull();
  });
});

describe("passwordVerification", () => {
  it("accepts a strong password with any symbol", () => {
    expect(passwordVerification("Secret#123")).toBeNull();
    expect(passwordVerification("Secret_123")).toBeNull();
  });

  it("rejects short, weak and over-72-byte passwords", () => {
    expect(passwordVerification("Ab1!")).not.toBeNull();
    expect(passwordVerification("alllowercase1!")).not.toBeNull();
    expect(passwordVerification(`Aa1!${"x".repeat(69)}`)).not.toBeNull();
  });
});

describe("sixDigitCode", () => {
  it("accepts exactly 6 digits as a string", () => {
    expect(sixDigitCode("012345")).toBeNull();
  });

  it("rejects other lengths, letters and numbers", () => {
    expect(sixDigitCode("12345")).not.toBeNull();
    expect(sixDigitCode("12a456")).not.toBeNull();
    expect(sixDigitCode(123456)).not.toBeNull();
  });
});

describe("transforms", () => {
  it("are flagged so validate can tell them apart from rules", () => {
    expect(trim.isTransform).toBe(true);
    expect(toLowerCase.isTransform).toBe(true);
  });

  it("change strings and leave other values alone", () => {
    expect(trim("  a  ")).toBe("a");
    expect(toLowerCase("JoSe@Mail.COM")).toBe("jose@mail.com");
    expect(trim(5)).toBe(5);
  });
});

// Runs the middleware like Express would and reports what happened.
const run = (rules, body) => {
  const req = { body };
  const next = jest.fn();
  let error = null;

  try {
    validate(rules)(req, {}, next);
  } catch (err) {
    error = err;
  }

  return { req, next, error };
};

describe("validate middleware", () => {
  const emailRules = [required, nonEmptyString, trim, toLowerCase, emailVerification];

  it("normalizes values and passes them on", () => {
    const { req, next } = run({ email: emailRules }, { email: "  Jose@Mail.COM " });

    expect(req.body).toEqual({ email: "jose@mail.com" });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("drops fields that have no rules", () => {
    const { req } = run(
      { email: emailRules },
      { email: "jose@mail.com", role: "admin" },
    );

    expect(req.body).toEqual({ email: "jose@mail.com" });
  });

  it("throws a 400 HttpError listing every invalid field", () => {
    const { error, next } = run(
      { email: emailRules, password: [required] },
      { email: "nope" },
    );

    expect(error).toBeInstanceOf(HttpError);
    expect(error.statusCode).toBe(400);
    expect(error.details.map((e) => e.field)).toEqual(["email", "password"]);
    expect(next).not.toHaveBeenCalled();
  });

  it("stops at the first failing rule of a field", () => {
    const { error } = run({ email: emailRules }, {});

    expect(error.details).toEqual([
      { field: "email", message: "email is required" },
    ]);
  });
});
