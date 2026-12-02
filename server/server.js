import dotenv from "dotenv";
import "./emails/email.js";
import { emailProcessor } from "./emails/emailProcessor.js";
import "./config/database.js";
import "./utils/ImageUrlGenerator.js";
import { app } from "./app.js";

dotenv.config();

const required = [
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "STRIPE_SECRET_KEY",
  "RESEND_KEY",
  "DBURL",
  "CLOUDINARY_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

required.forEach((key) => {
  if (!process.env[key]) {
    console.error(`Missing required env variable: ${key}`);
    process.exit(1);
  }
});

const PORT = process.env.PORT || 8000;

app.listen(PORT, () => console.log(`Listening on port: ${PORT}`));

emailProcessor().catch((err) => console.error("Email processor crashed:", err));
