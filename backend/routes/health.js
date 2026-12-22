import { Router } from "express";
import mongoose from "mongoose";

const router = Router();

router.get("/", (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    service: "Kazi Safi API",
    database: databaseConnected ? "connected" : "disconnected",
    timestamp: new Date().toISOString()
  });
});

router.get("/ready", (req, res) => {
  const piiReady = process.env.NODE_ENV !== "production" || /^[a-f0-9]{64}$/i.test(process.env.PII_ENCRYPTION_KEY || "");
  const ready = mongoose.connection.readyState === 1 && Boolean(process.env.JWT_SECRET) && piiReady;
  res.status(ready ? 200 : 503).json({
    success: ready,
    ready,
    services: { database: mongoose.connection.readyState === 1, passwordRecovery: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM) }
  });
});

export default router;
