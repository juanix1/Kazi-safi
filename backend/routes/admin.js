import { Router } from "express";
import mongoose from "mongoose";
import crypto from "node:crypto";
import { requireAuth, requireRole } from "../middleware/auth.js";
import User from "../models/User.js";
import { FundiProfile, Project, PaymentTransaction, FieldAgent, FundiIdentityDocument } from "../models/Marketplace.js";

const router = Router();
router.use(requireAuth, requireRole("admin"));

router.get("/identity-documents", async (req, res, next) => {
  try {
    const rows = await FundiIdentityDocument.find({ status: "pending" })
      .select("+frontObjectKey +backObjectKey")
      .populate("fundi", "fullName email")
      .sort({ createdAt: 1 }).limit(100);
    res.json({ success: true, documents: rows.map(row => ({
      id: row._id.toString(), fundiId: row.fundi?._id?.toString(),
      fundiName: row.fundi?.fullName || "Fundi", fundiEmail: row.fundi?.email || "",
      legalName: row.legalName, status: row.status, submittedAt: row.createdAt,
      frontKey: row.frontObjectKey, backKey: row.backObjectKey
    })) });
  } catch (error) { next(error); }
});

router.patch("/identity-documents/:documentId", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.documentId)) return res.status(400).json({ success: false, message: "Invalid identity document ID." });
    const status = String(req.body.status || "");
    if (!["approved", "rejected"].includes(status)) return res.status(400).json({ success: false, message: "Choose approved or rejected." });
    const reviewNote = String(req.body.reviewNote || "").trim().slice(0, 2000);
    if (status === "rejected" && reviewNote.length < 5) return res.status(400).json({ success: false, message: "Explain what needs correction." });
    const document = await FundiIdentityDocument.findByIdAndUpdate(req.params.documentId, {
      $set: { status, reviewNote, reviewedBy: req.user._id, reviewedAt: new Date() }
    }, { new: true, runValidators: true });
    if (!document) return res.status(404).json({ success: false, message: "Identity document record not found." });
    res.json({ success: true, status: document.status, reviewNote: document.reviewNote });
  } catch (error) { next(error); }
});

router.get("/overview", async (req, res, next) => {
  try {
    const [users, clients, fundis, projects, openProjects, payments] = await Promise.all([
      User.countDocuments(), User.countDocuments({ role: "client" }),
      User.countDocuments({ role: "fundi" }), Project.countDocuments(),
      Project.countDocuments({ status: "open" }), PaymentTransaction.countDocuments()
    ]);
    res.json({ success: true, overview: { users, clients, fundis, projects, openProjects, paymentTransactions: payments } });
  } catch (error) { next(error); }
});

router.get("/users", async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const filter = {};
    if (["client", "fundi", "field_agent", "admin"].includes(req.query.role)) filter.role = req.query.role;
    if (["active", "suspended", "pending"].includes(req.query.status)) filter.status = req.query.status;
    const [rows, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      User.countDocuments(filter)
    ]);
    res.json({ success: true, users: rows.map(user => user.toSafeJSON()), page, limit, total });
  } catch (error) { next(error); }
});

router.patch("/users/:userId/status", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ success: false, message: "Invalid user ID." });
    const status = String(req.body.status || "");
    if (!["active", "suspended", "pending"].includes(status)) return res.status(400).json({ success: false, message: "Invalid account status." });
    if (req.params.userId === req.user._id.toString()) return res.status(400).json({ success: false, message: "Administrators cannot change their own account status here." });
    const user = await User.findByIdAndUpdate(req.params.userId, { status }, { new: true, runValidators: true });
    if (!user) return res.status(404).json({ success: false, message: "User not found." });
    res.json({ success: true, user: user.toSafeJSON() });
  } catch (error) { next(error); }
});

router.get("/fundis", async (req, res, next) => {
  try {
    const rows = await FundiProfile.find().populate("user", "fullName email avatarUrl status").sort({ updatedAt: -1 }).limit(200);
    const ids = rows.map(row => row.user?._id).filter(Boolean);
    const identity = await FundiIdentityDocument.find({ fundi: { $in: ids } }).select("fundi status");
    const identityByUser = new Map(identity.map(row => [row.fundi.toString(), row.status]));
    res.json({ success: true, fundis: rows.filter(row => row.user).map(row => ({
      userId: row.user._id.toString(), fullName: row.user.fullName, email: row.user.email,
      accountStatus: row.user.status, avatarUrl: row.user.avatarUrl || null,
      verificationStatus: row.verificationStatus, identityStatus: identityByUser.get(row.user._id.toString()) || "not_submitted",
      portfolioCount: row.portfolio.length, skills: row.skills, serviceAreas: row.serviceAreas
    })) });
  } catch (error) { next(error); }
});

router.patch("/fundis/:userId/verification", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ success: false, message: "Invalid fundi ID." });
    const verificationStatus = String(req.body.verificationStatus || "");
    if (!["pending", "verified", "rejected"].includes(verificationStatus)) return res.status(400).json({ success: false, message: "Invalid verification status." });
    const user = await User.findOne({ _id: req.params.userId, role: "fundi" });
    if (!user) return res.status(404).json({ success: false, message: "Fundi not found." });
    const currentProfile = await FundiProfile.findOne({ user: user._id });
    const identity = await FundiIdentityDocument.findOne({ fundi: user._id, status: "approved" });
    if (verificationStatus === "verified" && (!identity || !user.avatarUrl || !currentProfile || currentProfile.portfolio.length < 1)) {
      return res.status(409).json({ success: false, message: "Before verification, approve the fundi ID, confirm their profile photo, and review at least one portfolio image." });
    }
    const profile = await FundiProfile.findOneAndUpdate(
      { user: user._id }, { $set: { verificationStatus } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json({ success: true, profile: { userId: user._id.toString(), verificationStatus: profile.verificationStatus } });
  } catch (error) { next(error); }
});

router.get("/projects", async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const filter = {};
    if (req.query.status) filter.status = String(req.query.status);
    const [projects, total] = await Promise.all([
      Project.find(filter).populate("client", "fullName email").populate("fundi", "fullName email")
        .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Project.countDocuments(filter)
    ]);
    res.json({ success: true, projects: projects.map(p => ({
      id: p._id.toString(), title: p.title, status: p.status, budget: p.budget,
      location: p.location, client: p.client ? { id: p.client._id.toString(), fullName: p.client.fullName, email: p.client.email } : null,
      fundi: p.fundi ? { id: p.fundi._id.toString(), fullName: p.fundi.fullName, email: p.fundi.email } : null,
      createdAt: p.createdAt
    })), page, limit, total });
  } catch (error) { next(error); }
});

router.get("/field-agents", async (req, res, next) => {
  try {
    const rows = await FieldAgent.find().populate("user", "fullName email phone area status").sort({ updatedAt: -1 });
    res.json({ success: true, fieldAgents: rows.filter(row => row.user).map(row => ({
      userId: row.user._id.toString(), fullName: row.user.fullName, email: row.user.email,
      phone: row.user.phone || "", area: row.user.area || "", accountStatus: row.user.status,
      active: row.active, serviceAreas: row.serviceAreas
    })) });
  } catch (error) { next(error); }
});

router.post("/field-agents", async (req, res, next) => {
  try {
    if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return res.status(503).json({ success: false, message: "Configure Resend email before inviting field agents." });
    const fullName = String(req.body.fullName || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const phone = String(req.body.phone || "").trim();
    const area = String(req.body.area || "").trim();
    const serviceAreas = Array.isArray(req.body.serviceAreas) ? req.body.serviceAreas.map(x => String(x).trim()).filter(Boolean).slice(0, 30) : [];
    if (fullName.length < 2 || !email.includes("@") || email.lastIndexOf(".") <= email.indexOf("@")) return res.status(400).json({ success: false, message: "Enter a valid name and email address." });
    if (await User.exists({ email })) return res.status(409).json({ success: false, message: "An account with this email already exists." });
    const randomPassword = crypto.randomBytes(32).toString("hex");
    const user = new User({ fullName, email, phone, area, role: "field_agent", status: "active" });
    await user.setPassword(randomPassword);
    const token = crypto.randomBytes(32).toString("hex");
    user.passwordResetTokenHash = crypto.createHash("sha256").update(token).digest("hex");
    user.passwordResetExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();
    const profile = await FieldAgent.create({ user: user._id, active: false, serviceAreas });
    const link = (process.env.CLIENT_ORIGIN || "") + "/#/reset?token=" + encodeURIComponent(token);
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [email], subject: "Your Kazi Safi field-agent account",
        html: "<p>Hello " + fullName.replace(/[&<>\"]/g, "") + ",</p><p>An administrator created your field-agent account. Set your password using the secure link below. Your inspection access remains inactive until approved.</p><p><a href=\"" + link + "\">Set your Kazi Safi password</a></p><p>This link expires in 24 hours.</p>" })
    });
    if (!response.ok) {
      await FieldAgent.deleteOne({ _id: profile._id }); await User.deleteOne({ _id: user._id });
      return res.status(502).json({ success: false, message: "Invitation email could not be sent. No field-agent account was kept." });
    }
    res.status(201).json({ success: true, fieldAgent: { userId: user._id.toString(), active: false } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "An account with this email already exists." });
    next(error);
  }
});

router.patch("/field-agents/:userId/activation", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ success: false, message: "Invalid field-agent ID." });
    const active = req.body.active;
    if (typeof active !== "boolean") return res.status(400).json({ success: false, message: "Active must be true or false." });
    const user = await User.findOne({ _id: req.params.userId, role: "field_agent" });
    if (!user) return res.status(404).json({ success: false, message: "Field-agent account not found." });
    const profile = await FieldAgent.findOneAndUpdate(
      { user: user._id }, { $set: { active } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json({ success: true, fieldAgent: { userId: user._id.toString(), active: profile.active } });
  } catch (error) { next(error); }
});

export default router;
