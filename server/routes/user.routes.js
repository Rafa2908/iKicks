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
  validate,
} from "../utils/validator.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const userRouter = Router();

const registerUserRule = {
  firstName: [required, nonEmptyString, nameVerification],
  lastName: [required, nonEmptyString, nameVerification],
  email: [required, nonEmptyString, emailVerification],
  password: [required, nonEmptyString, passwordVerification],
  confirmPassword: [required, nonEmptyString, passwordVerification],
};

userRouter
  .route("/admin")
  .get(authMiddleware, adminDataLimiter, authManager, getAllUsers);
userRouter
  .route("/register")
  .post(signInLimiter, validate(registerUserRule), asyncHandler(registerUser));
userRouter.route("/login").post(signInLimiter, loginUser);
userRouter.route("/logout").post(authMiddleware, authLimiter, logoutUser);
userRouter.route("/me").get(authMiddleware, getMe);
userRouter
  .route("/profile")
  .get(authMiddleware, getDataLimiter, getMe)
  .put(authMiddleware, updateDataLimiter, updateUserInfo);
userRouter
  .route("/deactivate")
  .put(authMiddleware, accountStatusLimiter, deactivateUserAccount);
userRouter
  .route("/activate")
  .put(authMiddleware, accountStatusLimiter, activateUserAccount);

//Password Reset
userRouter.route("/auth/get-code").post(generateCodeLimiter, generateCode);
userRouter.route("/auth/verify-code").post(codeVerifyLimiter, verifyCode);
userRouter.route("/auth/reset").post(resetPasswordLimiter, resetPassword);

export default userRouter;
