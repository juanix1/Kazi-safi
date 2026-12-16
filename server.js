import "dotenv/config";

import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";
import mongoose from "mongoose";

import { connectDB } from "./backend/config/db.js";

const app = express();
const PORT = process.env.PORT || 3000;

// Render and other reverse-proxy deployments
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// Basic security
app.use(helmet());

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(cookieParser());

// General API rate limit
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "Too many requests. Please try again later."
  }
});

app.use("/api", apiLimiter);

// Health check
app.get("/api/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;

  res.status(200).json({
    success: true,
    service: "Kazi Safi API",
    database: connected ? "connected" : "disconnected",
    timestamp: new Date().toISOString()
  });
});

// Not found
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Endpoint not found."
  });
});

// General error handler
app.use((err, req, res, next) => {
  console.error(err);

  res.status(err.status || 500).json({
    success: false,
    message:
      process.env.NODE_ENV === "production"
        ? "Something went wrong."
        : err.message
  });
});

async function startServer() {
  if (process.env.MONGODB_URI) {
    await connectDB(
      process.env.MONGODB_URI,
      process.env.MONGODB_DB_NAME
    );
  } else {
    console.warn(
      "MONGODB_URI not configured. Server will start without a database."
    );
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Kazi Safi API running on port ${PORT}`);
  });
}

startServer().catch((error) => {
  console.error("Server startup failed:", error.message);
  process.exit(1);
});
