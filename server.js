import "dotenv/config";

import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";

import { connectDB } from "./backend/config/db.js";
import authRoutes from "./backend/routes/auth.js";
import healthRoutes from "./backend/routes/health.js";
import projectRoutes from "./backend/routes/projects.js";
import fundiRoutes from "./backend/routes/fundis.js";
import messageRoutes from "./backend/routes/messages.js";
import adminRoutes from "./backend/routes/admin.js";
import profileRoutes from "./backend/routes/profile.js";
import workflowRoutes from "./backend/routes/workflows.js";
import fileRoutes from "./backend/routes/files.js";
import verificationRoutes from "./backend/routes/verification.js";
import paymentRoutes from "./backend/routes/payments.js";

const app = express();
const PORT = Number(process.env.PORT || 5000);
const allowedOrigins = [process.env.CLIENT_ORIGIN || "http://localhost:5173", ...(process.env.ALLOWED_ORIGINS || "").split(",")]
  .map((origin) => origin.trim()).filter(Boolean);

if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

app.use(helmet());
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const isMutation = !["GET", "HEAD", "OPTIONS"].includes(req.method);
  const isMpesaCallback = req.path === "/api/payments/mpesa/callback";
  if (isMutation && origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({ success: false, message: "Request origin is not allowed." });
  }
  // Browser mutations must carry an allow-listed Origin. The Daraja callback is
  // the only origin-less POST exception; it is independently reconciled with Safaricom.
  if (isMutation && process.env.NODE_ENV === "production" && !origin && !isMpesaCallback) {
    return res.status(403).json({ success: false, message: "A valid request origin is required." });
  }
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-CSRF-Token");
  }
  if (req.method === "OPTIONS") return res.sendStatus(origin && allowedOrigins.includes(origin) ? 204 : 403);
  next();
});

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());

app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please try again later." }
}));

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/verification", verificationRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/fundis", fundiRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api", workflowRoutes);

app.use((req, res) => res.status(404).json({
  success: false,
  message: "Endpoint not found."
}));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error("API error:", err);
  const status = err.status || (err.name === "ValidationError" ? 400 : 500);
  res.status(status).json({
    success: false,
    message: process.env.NODE_ENV === "production" && status >= 500
      ? "Something went wrong."
      : err.message
  });
});

async function startServer() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required. Configure MongoDB Atlas before starting the API.");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET is required and must contain at least 32 characters.");
  if (process.env.NODE_ENV === "production" && !/^[a-f0-9]{64}$/i.test(process.env.PII_ENCRYPTION_KEY || "")) throw new Error("PII_ENCRYPTION_KEY must be configured as a 64-character hexadecimal key in production.");
  await connectDB(process.env.MONGODB_URI, process.env.MONGODB_DB_NAME);
  app.listen(PORT, "0.0.0.0", () => console.log(`Kazi Safi API running on port ${PORT}`));
}

startServer().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exit(1);
});
