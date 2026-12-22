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
  const ready = mongoose.connection.readyState === 1 && Boolean(process.env.JWT_SECRET);
  res.status(ready ? 200 : 503).json({ success: ready, ready });
});

export default router;
