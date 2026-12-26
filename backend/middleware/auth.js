import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import User from "../models/User.js";

export async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.kazi_session || (req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null);
    if (!token) return res.status(401).json({ success: false, message: "Please sign in to continue." });
    if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not configured.");
    const payload = jwt.verify(token, process.env.JWT_SECRET, { issuer: "kazi-safi-api", audience: "kazi-safi-web" });
    const user = await User.findById(payload.sub).select("+passwordChangedAt");
    if (!user || user.status !== "active") return res.status(401).json({ success: false, message: "This account is unavailable." });
    // Revoke all existing JWT sessions after a password reset/change.
    if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime()) {
      return res.status(401).json({ success: false, message: "Your password was changed. Please sign in again." });
    }
    if (req.cookies?.kazi_session && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const cookieToken = String(req.cookies.kazi_csrf || "");
      const headerToken = String(req.headers["x-csrf-token"] || "");
      const same = cookieToken.length === headerToken.length && cookieToken.length >= 32 && crypto.timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken));
      if (!same) return res.status(403).json({ success: false, message: "CSRF token missing or invalid. Refresh the page and try again." });
    }
    req.user = user;
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError" || error.name === "TokenExpiredError") {
      return res.status(401).json({ success: false, message: "Your session has expired. Please sign in again." });
    }
    next(error);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "You do not have permission to perform this action." });
    }
    next();
  };
}
