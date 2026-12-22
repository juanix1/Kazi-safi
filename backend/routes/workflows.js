import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  Project, ProjectStage, StageActivity, ProjectActivity,
  Dispute, Review, Notification
} from "../models/Marketplace.js";

const router = Router();
router.use(requireAuth);

const validId = (id) => mongoose.isValidObjectId(id);
const userId = (user) => user._id.toString();

async function participantProject(projectId, user) {
  if (!validId(projectId)) return null;
  const project = await Project.findById(projectId);
  if (!project) return null;
  const id = userId(user);
  return project.client.toString() === id || project.fundi?.toString() === id || user.role === "admin"
    ? project : null;
}

async function logProject(project, actor, action, details = {}) {
  await ProjectActivity.create({ project: project._id, actor: actor?._id || null, action, details });
}

// Project timeline and staged work
router.get("/projects/:projectId/activity", async (req, res, next) => {
  try {
    const project = await participantProject(req.params.projectId, req.user);
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const activity = await ProjectActivity.find({ project: project._id })
      .populate("actor", "fullName role").sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, activity: activity.map(item => ({
      id: item._id.toString(), action: item.action, details: item.details,
      actor: item.actor ? { id: item.actor._id.toString(), fullName: item.actor.fullName, role: item.actor.role } : null,
      createdAt: item.createdAt
    })) });
  } catch (error) { next(error); }
});

router.get("/projects/:projectId/stages", async (req, res, next) => {
  try {
    const project = await participantProject(req.params.projectId, req.user);
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const stages = await ProjectStage.find({ project: project._id }).sort({ sequence: 1 });
    res.json({ success: true, stages });
  } catch (error) { next(error); }
});

router.post("/projects/:projectId/stages", requireRole("fundi"), async (req, res, next) => {
  try {
    const project = await participantProject(req.params.projectId, req.user);
    if (!project || project.fundi?.toString() !== userId(req.user)) {
      return res.status(404).json({ success: false, message: "Assigned project not found." });
    }
    if (!["hired", "in_progress"].includes(project.status)) {
      return res.status(409).json({ success: false, message: "Stages can only be proposed after a fundi is hired." });
    }
    const title = String(req.body.title || "").trim();
    const description = String(req.body.description || "").trim();
    if (title.length < 2 || title.length > 100 || description.length > 2000) {
      return res.status(400).json({ success: false, message: "Enter a stage title (2–100 characters) and a description up to 2,000 characters." });
    }
    const sequence = await ProjectStage.countDocuments({ project: project._id });
    const stage = await ProjectStage.create({ project: project._id, sequence, title, description, status: "proposed" });
    await StageActivity.create({ project: project._id, stage: stage._id, actor: req.user._id, action: "proposed", note: description });
    await Notification.create({ user: project.client, type: "stage_proposed", title: "A work stage needs your approval", body: title, link: "/project/" + project._id });
    await logProject(project, req.user, "stage_proposed", { stageId: stage._id.toString(), title });
    res.status(201).json({ success: true, stage });
  } catch (error) { next(error); }
});

router.patch("/projects/:projectId/stages/:stageId", async (req, res, next) => {
  try {
    if (!validId(req.params.stageId)) return res.status(400).json({ success: false, message: "Invalid stage ID." });
    const project = await participantProject(req.params.projectId, req.user);
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const stage = await ProjectStage.findOne({ _id: req.params.stageId, project: project._id });
    if (!stage) return res.status(404).json({ success: false, message: "Stage not found." });
    const action = String(req.body.action || "");
    const isClient = project.client.toString() === userId(req.user);
    const isFundi = project.fundi?.toString() === userId(req.user);
    if (["approve", "reject"].includes(action)) {
      if (!isClient || stage.status !== "proposed") return res.status(403).json({ success: false, message: "Only the project client can approve or reject a proposed stage." });
      stage.status = action === "approve" ? "approved" : "rejected";
    } else if (action === "start") {
      if (!isFundi || stage.status !== "approved") return res.status(403).json({ success: false, message: "Only the assigned fundi can start an approved stage." });
      stage.status = "in_progress";
      stage.startedAt = new Date();
      project.status = "in_progress";
      await project.save();
    } else if (action === "complete") {
      if (!isFundi || stage.status !== "in_progress") return res.status(403).json({ success: false, message: "Only the assigned fundi can submit an active stage as complete." });
      stage.status = "completed";
      stage.completedAt = new Date();
    } else {
      return res.status(400).json({ success: false, message: "Action must be approve, reject, start or complete." });
    }
    await stage.save();
    await StageActivity.create({ project: project._id, stage: stage._id, actor: req.user._id, action: action === "start" ? "started" : action === "complete" ? "completed" : action === "approve" ? "approved" : "rejected" });
    const notifyUser = isClient ? project.fundi : project.client;
    if (notifyUser) await Notification.create({ user: notifyUser, type: "stage_" + action, title: "Project stage updated", body: stage.title, link: "/project/" + project._id });
    await logProject(project, req.user, "stage_" + action, { stageId: stage._id.toString(), title: stage.title });
    res.json({ success: true, stage });
  } catch (error) { next(error); }
});

// Disputes are recorded for admin review; this endpoint does not move or release money.
router.get("/projects/:projectId/disputes", async (req, res, next) => {
  try {
    const project = await participantProject(req.params.projectId, req.user);
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const disputes = await Dispute.find({ project: project._id }).sort({ createdAt: -1 });
    res.json({ success: true, disputes });
  } catch (error) { next(error); }
});

router.post("/projects/:projectId/disputes", async (req, res, next) => {
  try {
    const project = await participantProject(req.params.projectId, req.user);
    if (!project || req.user.role === "admin") return res.status(404).json({ success: false, message: "Project not found." });
    const reason = String(req.body.reason || "").trim();
    if (reason.length < 10 || reason.length > 3000) return res.status(400).json({ success: false, message: "Explain the dispute in 10–3,000 characters." });
    const dispute = await Dispute.create({ project: project._id, raisedBy: req.user._id, reason });
    const recipient = project.client.toString() === userId(req.user) ? project.fundi : project.client;
    if (recipient) await Notification.create({ user: recipient, type: "dispute_opened", title: "A project dispute was opened", body: reason.slice(0, 180), link: "/project/" + project._id });
    await logProject(project, req.user, "dispute_opened", { disputeId: dispute._id.toString() });
    res.status(201).json({ success: true, dispute });
  } catch (error) { next(error); }
});

router.patch("/disputes/:disputeId/resolve", requireRole("admin"), async (req, res, next) => {
  try {
    if (!validId(req.params.disputeId)) return res.status(400).json({ success: false, message: "Invalid dispute ID." });
    const decision = String(req.body.decision || "");
    if (!["release", "refund"].includes(decision)) return res.status(400).json({ success: false, message: "Decision must be release or refund." });
    const dispute = await Dispute.findOneAndUpdate(
      { _id: req.params.disputeId, status: "open" },
      { $set: { status: "resolved", decision, resolvedBy: req.user._id, resolvedAt: new Date() } },
      { new: true, runValidators: true }
    );
    if (!dispute) return res.status(404).json({ success: false, message: "Open dispute not found." });
    await Notification.create({ user: dispute.raisedBy, type: "dispute_resolved", title: "Your dispute has been reviewed", body: "The administrator recorded a decision. No funds are moved by this record.", link: "/project/" + dispute.project });
    res.json({ success: true, dispute, moneyMoved: false });
  } catch (error) { next(error); }
});

// One review per project, submitted by the client after completion.
router.post("/projects/:projectId/reviews", requireRole("client"), async (req, res, next) => {
  try {
    const project = await Project.findOne({ _id: req.params.projectId, client: req.user._id, status: "completed", fundi: { $ne: null } });
    if (!project) return res.status(404).json({ success: false, message: "Only a completed project assigned to you can be reviewed." });
    const rating = Number(req.body.rating);
    const body = String(req.body.body || "").trim();
    if (!Number.isInteger(rating) || rating < 1 || rating > 5 || body.length > 2000) {
      return res.status(400).json({ success: false, message: "Rating must be 1–5 and review text no longer than 2,000 characters." });
    }
    const review = await Review.create({ project: project._id, client: req.user._id, fundi: project.fundi, rating, body });
    const stats = await Review.aggregate([{ $match: { fundi: project.fundi } }, { $group: { _id: "$fundi", averageRating: { $avg: "$rating" }, reviewCount: { $sum: 1 } } }]);
    if (stats[0]) {
      const { FundiProfile } = await import("../models/Marketplace.js");
      await FundiProfile.updateOne({ user: project.fundi }, { $set: { averageRating: Math.round(stats[0].averageRating * 10) / 10, reviewCount: stats[0].reviewCount } });
    }
    await Notification.create({ user: project.fundi, type: "review_received", title: "You received a client review", body: "A client reviewed your completed work.", link: "/project/" + project._id });
    res.status(201).json({ success: true, review });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "This project already has a review." });
    next(error);
  }
});

// Private notifications for the signed-in account.
router.get("/notifications", async (req, res, next) => {
  try {
    const notifications = await Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(50);
    const unread = await Notification.countDocuments({ user: req.user._id, readAt: null });
    res.json({ success: true, notifications, unread });
  } catch (error) { next(error); }
});

router.patch("/notifications/:notificationId/read", async (req, res, next) => {
  try {
    if (!validId(req.params.notificationId)) return res.status(400).json({ success: false, message: "Invalid notification ID." });
    const notification = await Notification.findOneAndUpdate(
      { _id: req.params.notificationId, user: req.user._id, readAt: null },
      { $set: { readAt: new Date() } }, { new: true }
    );
    if (!notification) return res.status(404).json({ success: false, message: "Unread notification not found." });
    res.json({ success: true, notification });
  } catch (error) { next(error); }
});

export default router;
