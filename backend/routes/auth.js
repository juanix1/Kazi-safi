import { Router } from "express";
import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { FundiProfile } from "../models/Marketplace.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const COOKIE_NAME = "kazi_session";
const isProduction = process.env.NODE_ENV === "production";
const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000
};

function issueSession(user, res) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  }
  const token = jwt.sign({ role: user.role }, process.env.JWT_SECRET, {
    subject: user._id.toString(),
    issuer: "kazi-safi-api",
    audience: "kazi-safi-web",
    expiresIn: "7d"
  });
  res.cookie(COOKIE_NAME, token, cookieOptions);
}

router.post("/register", async (req, res, next) => {
  try {
    const fullName = String(req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const phone = String(req.body.phone || "").trim();
    const area = String(req.body.area || "").trim();
    const mpesaPhone = String(req.body.mpesaPhone || phone).trim();
    const requestedRole = String(req.body.role || "client").toLowerCase();
    if (fullName.length < 2 || fullName.length > 100) return res.status(400).json({ success: false, message: "Enter your full name." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ success: false, message: "Enter a valid email address." });
    if (password.length < 10 || password.length > 128) return res.status(400).json({ success: false, message: "Password must be at least 10 characters." });
    if (!["client", "fundi"].includes(requestedRole)) return res.status(400).json({ success: false, message: "Invalid account type." });
    const user = new User({ fullName, email, phone, area, mpesaPhone, role: requestedRole });
    await user.setPassword(password);
    await user.save();
    if (requestedRole === "fundi") {
      const specialities = Array.isArray(req.body.specialities) ? req.body.specialities.map((item) => String(item).trim()).filter(Boolean).slice(0, 40) : [];
      await FundiProfile.create({
        user: user._id,
        bio: String(req.body.bio || "").trim().slice(0, 2000),
        skills: specialities,
        specialities,
        serviceAreas: area ? [area] : [],
        experienceYears: Math.max(0, Math.min(80, Number(req.body.yearsExperience) || 0))
      });
    }
    issueSession(user, res);
    return res.status(201).json({ success: true, user: user.toSafeJSON() });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "An account with this email already exists." });
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ success: false, message: "Enter your email and password." });
    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user || !(await user.verifyPassword(password))) return res.status(401).json({ success: false, message: "Email or password is incorrect." });
    if (user.status !== "active") return res.status(403).json({ success: false, message: "This account is not active. Contact support." });
    user.lastLoginAt = new Date();
    await user.save();
    issueSession(user, res);
    return res.json({ success: true, user: user.toSafeJSON() });
  } catch (error) { next(error); }
});

router.post("/logout", (req, res) => {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: undefined });
  res.json({ success: true, message: "Signed out." });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ success: true, user: req.user.toSafeJSON() });
});

export default router;
