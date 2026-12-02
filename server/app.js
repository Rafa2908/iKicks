import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import userRouter from "./routes/user.routes.js";
import productRouter from "./routes/product.routes.js";
import cartRouter from "./routes/cart.routes.js";
import shippingRouter from "./routes/shipping.routes.js";
import orderRouter from "./routes/order.routes.js";
import paymentRouter from "./routes/payment.routes.js";
import wishlistRouter from "./routes/wishlist.routes.js";
import { stripeWebhook } from "./controllers/payment.controller.js";
import { errorHandler } from "./middleware/errorHandler.js";
import authRouter from "./routes/auth.routes.js";

dotenv.config();

export const app = express();

app.post("/webhook", express.raw({ type: "application/json" }), stripeWebhook);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "js.stripe.com"],
        frameSrc: ["'self'", "js.stripe.com"],
        connectSrc: ["'self'", "api.stripe.com"],
        imgSrc: ["'self'", "res.cloudinary.com", "data:"],
      },
    },
  }),
);
app.use(
  express.json({ limit: "2mb" }),
  express.urlencoded({ extended: true, limit: "2mb" }),
);
app.use(cookieParser());
app.use(
  cors({
    // process.env.FRONTEND_URL ||
    origin: "http://localhost:5173",
    credentials: true,
  }),
);
app.set("trust proxy", 1);

app.use("/api/auth", authRouter);
app.use("/api/user", userRouter);
app.use("/api/product", productRouter);
app.use("/api/cart", cartRouter);
app.use("/api/shipping", shippingRouter);
app.use("/api/order", orderRouter);
app.use("/api/payment", paymentRouter);
app.use("/api/wishlist", wishlistRouter);
app.use(errorHandler);
