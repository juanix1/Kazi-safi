import { Router } from "express";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import User from "../models/User.js";
import { FundiProfile } from "../models/Marketplace.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

// Dedicated authentication throttles sit in addition to the API-wide limiter.
// They slow credential stuffing and automated account/reset abuse.
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many sign-in attempts. Try again in 15 minutes." } });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many account creation attempts. Try again later." } });
const recoveryLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many recovery requests. Try again later." } });
const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, message: { success: false, message: "Too many password reset attempts. Try again later." } });
const COOKIE_NAME = "kazi_session";
const isProduction = process.env.NODE_ENV === "production";
const cookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  path: "/",
  maxAge: 7 * 24 * 60 * 60 * 1000
};
const csrfOptions = { httpOnly: false, secure: isProduction, sameSite: "lax", path: "/", maxAge: 7 * 24 * 60 * 60 * 1000 };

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
  res.cookie("kazi_csrf", crypto.randomBytes(32).toString("hex"), csrfOptions);
}

router.post("/register", registerLimiter, async (req, res, next) => {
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

router.post("/login", loginLimiter, async (req, res, next) => {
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

router.post("/forgot-password", recoveryLimiter, async (req, res, next) => {
  try {
    if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) {
      return res.status(503).json({ success: false, message: "Password recovery email is not configured yet. Please contact support." });
    }
    const email = String(req.body.email || "").trim().toLowerCase();
    const user = await User.findOne({ email });
    if (user && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
      const token = crypto.randomBytes(32).toString("hex");
      user.passwordResetTokenHash = crypto.createHash("sha256").update(token).digest("hex");
      user.passwordResetExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await user.save();
      const origin = (process.env.CLIENT_ORIGIN || "").replace(/\/$/, "");
      const link = origin + "/#/reset?token=" + encodeURIComponent(token);
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM, to: [user.email], subject: "Reset your Kazi Safi password",
          html: "<p>We received a request to reset your Kazi Safi password.</p><p><a href=\"" + link + "\">Choose a new password</a></p><p>This link expires in 30 minutes. If you did not request this, ignore this email.</p>"
        })
      });
      if (!response.ok) {
        user.passwordResetTokenHash = undefined; user.passwordResetExpiresAt = undefined; await user.save();
        throw new Error("Password reset email could not be sent. Please try again later.");
      }
    }
    res.json({ success: true, message: "If that email has an account, a password reset link is on its way." });
  } catch (error) { next(error); }
});

router.post("/reset-password", resetLimiter, async (req, res, next) => {
  try {
    const token = String(req.body.token || "");
    const password = String(req.body.password || "");
    if (password.length < 10 || password.length > 128) return res.status(400).json({ success: false, message: "Password must be at least 10 characters." });
    const hash = crypto.createHash("sha256").update(token).digest("hex");
    const user = await User.findOne({ passwordResetTokenHash: hash, passwordResetExpiresAt: { $gt: new Date() } }).select("+passwordHash +passwordResetTokenHash +passwordResetExpiresAt");
    if (!user) return res.status(400).json({ success: false, message: "This password reset link is invalid or has expired. Request a new one." });
    await user.setPassword(password);
    user.passwordChangedAt = new Date();
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;
    await user.save();
    res.json({ success: true, message: "Your password has been updated. You can now log in." });
  } catch (error) { next(error); }
});

router.post("/logout", (req, res) => {
  res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: undefined });
  res.clearCookie("kazi_csrf", { ...csrfOptions, maxAge: undefined });
  res.json({ success: true, message: "Signed out." });
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ success: true, user: req.user.toSafeJSON() });
});

export default router;
