import { Router } from "express";
import authMiddleware from "../middleware/auth.js";
import {
  activateUserAccount,
  deactivateUserAccount,
  generateCode,
  getAllUsers,
  getMe,
  loginUser,
  logoutUser,
  registerUser,
  resetPassword,
  updateUserInfo,
  verifyCode,
} from "../controllers/user.controller.js";
import { authManager } from "../middleware/admin.js";
import {
  accountStatusLimiter,
  adminDataLimiter,
  authLimiter,
  codeVerifyLimiter,
  generateCodeLimiter,
  getDataLimiter,
  resetPasswordLimiter,
  signInLimiter,
  updateDataLimiter,
} from "../utils/rateLimiter.js";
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
import { asyncHandler } from "../utils/asyncHandler.js";

const userRouter = Router();

// Reusable rule lists. Transforms (trim, toLowerCase) run in order and
// replace the value, so the controller receives the normalized version.
const nameRules = [required, nonEmptyString, trim, nameVerification];
const emailRules = [required, nonEmptyString, trim, toLowerCase, emailVerification];
const newPasswordRules = [required, nonEmptyString, passwordVerification];
// Never trim passwords: spaces are valid characters.
const anyPasswordRules = [required, nonEmptyString];

const registerUserRule = {
  firstName: nameRules,
  lastName: nameRules,
  email: emailRules,
  password: newPasswordRules,
  confirmPassword: anyPasswordRules,
};

// Login must not enforce the password policy: the policy may change after
// a user registered, and the error would reveal the policy to attackers.
const loginUserRule = {
  email: emailRules,
  password: anyPasswordRules,
};

const updateUserInfoRule = {
  firstName: nameRules,
  lastName: nameRules,
  email: emailRules,
};

const codeGenerationRule = {
  email: emailRules,
};

const verifyCodeRule = {
  email: emailRules,
  resetCode: [required, trim, sixDigitCode],
};

const resetPasswordRule = {
  newPassword: newPasswordRules,
  confirmPassword: anyPasswordRules,
};

userRouter
  .route("/admin")
  .get(
    authMiddleware,
    adminDataLimiter,
    authManager,
    asyncHandler(getAllUsers),
  );
userRouter
  .route("/register")
  .post(signInLimiter, validate(registerUserRule), asyncHandler(registerUser));
userRouter
  .route("/login")
  .post(signInLimiter, validate(loginUserRule), asyncHandler(loginUser));
userRouter
  .route("/logout")
  .post(authMiddleware, authLimiter, asyncHandler(logoutUser));
userRouter.route("/me").get(authMiddleware, asyncHandler(getMe));
userRouter
  .route("/profile")
  .get(authMiddleware, getDataLimiter, asyncHandler(getMe))
  .put(
    authMiddleware,
    updateDataLimiter,
    validate(updateUserInfoRule),
    asyncHandler(updateUserInfo),
  );
userRouter
  .route("/deactivate")
  .put(
    authMiddleware,
    accountStatusLimiter,
    asyncHandler(deactivateUserAccount),
  );
userRouter
  .route("/activate")
  .put(authMiddleware, accountStatusLimiter, asyncHandler(activateUserAccount));

//Password Reset
userRouter
  .route("/auth/get-code")
  .post(
    generateCodeLimiter,
    validate(codeGenerationRule),
    asyncHandler(generateCode),
  );
userRouter
  .route("/auth/verify-code")
  .post(codeVerifyLimiter, validate(verifyCodeRule), asyncHandler(verifyCode));
userRouter
  .route("/auth/reset")
  .post(
    resetPasswordLimiter,
    validate(resetPasswordRule),
    asyncHandler(resetPassword),
  );

export default userRouter;
