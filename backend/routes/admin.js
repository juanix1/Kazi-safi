import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth, requireRole } from "../middleware/auth.js";
import User from "../models/User.js";
import { FundiProfile, Project, PaymentTransaction, FieldAgent } from "../models/Marketplace.js";

const router = Router();
router.use(requireAuth, requireRole("admin"));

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

router.patch("/fundis/:userId/verification", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ success: false, message: "Invalid fundi ID." });
    const verificationStatus = String(req.body.verificationStatus || "");
    if (!["pending", "verified", "rejected"].includes(verificationStatus)) return res.status(400).json({ success: false, message: "Invalid verification status." });
    const user = await User.findOne({ _id: req.params.userId, role: "fundi" });
    if (!user) return res.status(404).json({ success: false, message: "Fundi not found." });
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
