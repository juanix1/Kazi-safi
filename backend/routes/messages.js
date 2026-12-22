import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import { Project, Message } from "../models/Marketplace.js";

const router = Router();
router.use(requireAuth);

async function accessibleProject(projectId, user) {
  if (!mongoose.isValidObjectId(projectId)) return null;
  const project = await Project.findById(projectId).select("client fundi");
  if (!project) return null;
  const id = user._id.toString();
  return [project.client?.toString(), project.fundi?.toString()].includes(id) || user.role === "admin" ? project : null;
}

router.get("/inbox", async (req, res, next) => {
  try {
    const rows = await Message.find({ $or: [{ sender: req.user._id }, { recipient: req.user._id }] })
      .populate("sender", "fullName").populate("recipient", "fullName")
      .populate("project", "title").sort({ createdAt: -1 }).limit(500);
    const threads = new Map();
    for (const message of rows) {
      const other = message.sender?._id.toString() === req.user._id.toString() ? message.recipient : message.sender;
      const key = message.project?._id?.toString();
      if (!key || !other) continue;
      if (!threads.has(key)) threads.set(key, {
        projectId: key, projectTitle: message.project.title,
        otherUserId: other._id.toString(), otherUserName: other.fullName,
        body: message.body, createdAt: message.createdAt
      });
    }
    res.json({ success: true, threads: [...threads.values()] });
  } catch (error) { next(error); }
});

router.get("/:projectId", async (req, res, next) => {
  try {
    const project = await accessibleProject(req.params.projectId, req.user);
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const messages = await Message.find({ project: project._id }).populate("sender", "fullName role")
      .sort({ createdAt: 1 }).limit(limit);
    await Message.updateMany({ project: project._id, recipient: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
    res.json({ success: true, messages: messages.map(m => ({
      id: m._id.toString(), body: m.body, sender: m.sender ? { id: m.sender._id.toString(), fullName: m.sender.fullName, role: m.sender.role } : null,
      createdAt: m.createdAt, readAt: m.readAt || null, attachments: m.attachments
    })) });
  } catch (error) { next(error); }
});

router.post("/:projectId", async (req, res, next) => {
  try {
    const project = await accessibleProject(req.params.projectId, req.user);
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const body = String(req.body.body || "").trim();
    if (!body || body.length > 5000) return res.status(400).json({ success: false, message: "Message must be between 1 and 5,000 characters." });
    const recipient = project.client.toString() === req.user._id.toString() ? project.fundi : project.client;
    if (!recipient) return res.status(409).json({ success: false, message: "This project has no assigned fundi yet." });
    const message = await Message.create({ project: project._id, sender: req.user._id, recipient, body });
    res.status(201).json({ success: true, message: { id: message._id.toString(), body: message.body, createdAt: message.createdAt } });
  } catch (error) { next(error); }
});

export default router;
