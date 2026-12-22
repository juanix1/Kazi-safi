import "dotenv/config";
import mongoose from "mongoose";
import User from "../models/User.js";

const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const fullName = String(process.env.ADMIN_FULL_NAME || "").trim();
const password = String(process.env.ADMIN_PASSWORD || "");

if (!email || !fullName || password.length < 14) {
  throw new Error("Set ADMIN_EMAIL, ADMIN_FULL_NAME and ADMIN_PASSWORD (at least 14 characters) before bootstrapping.");
}
if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
if (process.env.NODE_ENV === "production" && process.env.ALLOW_ADMIN_BOOTSTRAP !== "true") {
  throw new Error("Set ALLOW_ADMIN_BOOTSTRAP=true only for the one-time bootstrap, then remove it immediately.");
}

try {
  await mongoose.connect(process.env.MONGODB_URI, { dbName: process.env.MONGODB_DB_NAME || "kazi_safi" });
  const existing = await User.findOne({ role: "admin" }).select("_id");
  if (existing) throw new Error("An administrator already exists. Bootstrap refused.");
  const user = new User({ fullName, email, role: "admin", status: "active" });
  await user.setPassword(password);
  await user.save();
  console.log("Initial Kazi Safi administrator created:", user.email);
} finally {
  await mongoose.disconnect();
}
