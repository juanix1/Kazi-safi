import { Router } from "express";
import mongoose from "mongoose";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  Project, ProjectStage, StageActivity, StagePhoto, ProjectActivity, VisitPass, VisitCheckin,
  Dispute, Review, Notification, SafetyReport,
  FieldAgent, FieldAgentAssignment, FieldInspection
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
router.post("/projects/:projectId/visit-passes", requireRole("client"), async (req, res, next) => {
  try {
    if (!validId(req.params.projectId)) return res.status(400).json({ success: false, message: "Invalid project ID." });
    const project = await Project.findOne({ _id: req.params.projectId, client: req.user._id }).select("client fundi title");
    if (!project || !project.fundi) return res.status(409).json({ success: false, message: "A visit pass can be issued after a fundi is assigned to the project." });
    await VisitPass.updateMany({ project: project._id, status: "issued" }, { $set: { status: "cancelled" } });
    const token = crypto.randomBytes(24).toString("hex");
    const pin = String(crypto.randomInt(100000, 1000000));
    const now = new Date();
    const pass = await VisitPass.create({
      project: project._id, client: req.user._id, fundi: project.fundi,
      qrTokenHash: crypto.createHash("sha256").update(token).digest("hex"),
      pinHash: await bcrypt.hash(pin, 10),
      status: "issued", expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      pinExpiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000)
    });
    await Notification.create({ user: project.fundi, type: "visit_pass_issued", title: "A project visit pass is ready", body: "Your client has issued a visit pass. Ask them to share the one-time code and PIN through the project chat.", link: "/projects" });
    res.status(201).json({ success: true, visitPass: { id: pass._id.toString(), token, pin, expiresAt: pass.expiresAt } });
  } catch (error) { next(error); }
});

router.get("/projects/:projectId/visit-passes", async (req, res, next) => {
  try {
    if (!validId(req.params.projectId)) return res.status(400).json({ success: false, message: "Invalid project ID." });
    const project = await Project.findById(req.params.projectId).select("client fundi");
    if (!project || ![project.client?.toString(), project.fundi?.toString()].includes(req.user._id.toString()) && req.user.role !== "admin") {
      return res.status(404).json({ success: false, message: "Project not found." });
    }
    const passes = await VisitPass.find({ project: project._id }).sort({ createdAt: -1 }).limit(20);
    res.json({ success: true, visitPasses: passes.map(pass => ({
      id: pass._id.toString(), status: pass.status, expiresAt: pass.expiresAt,
      verifiedAt: pass.verifiedAt || null, attempts: pass.attempts
    })) });
  } catch (error) { next(error); }
});

router.post("/visit-passes/check-in", requireRole("fundi"), async (req, res, next) => {
  try {
    const token = String(req.body.token || "").trim();
    const pin = String(req.body.pin || "").trim();
    if (token.length < 24 || !/^\d{6}$/.test(pin)) return res.status(400).json({ success: false, message: "Enter a valid visit code and six-digit PIN." });
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const pass = await VisitPass.findOne({ qrTokenHash: tokenHash }).select("+qrTokenHash +pinHash");
    if (!pass || pass.fundi.toString() !== req.user._id.toString()) return res.status(404).json({ success: false, message: "Visit pass not found or not assigned to this fundi." });
    if (pass.status !== "issued" || pass.expiresAt <= new Date() || (pass.pinExpiresAt && pass.pinExpiresAt <= new Date())) {
      if (pass.status === "issued" && pass.expiresAt <= new Date()) { pass.status = "expired"; await pass.save(); }
      return res.status(409).json({ success: false, message: "Visit pass is expired or no longer valid." });
    }
    if (pass.attempts >= 5) { pass.status = "locked"; await pass.save(); return res.status(423).json({ success: false, message: "Visit pass is locked. Ask the client to issue a new one." }); }
    const validPin = await bcrypt.compare(pin, pass.pinHash || "");
    if (!validPin) {
      pass.attempts += 1;
      if (pass.attempts >= 5) pass.status = "locked";
      await pass.save();
      return res.status(401).json({ success: false, message: "PIN did not match. Remaining attempts: " + Math.max(0, 5 - pass.attempts) });
    }
    pass.status = "verified"; pass.qrScannedAt = new Date(); pass.verifiedAt = new Date();
    await pass.save();
    const checkin = await VisitCheckin.create({ project: pass.project, client: pass.client, fundi: pass.fundi, visitPass: pass._id, checkedInAt: new Date() });
    await Notification.create({ user: pass.client, type: "visit_pass_verified", title: "Fundi checked in", body: "Your assigned fundi has verified the project visit pass.", link: "/projects" });
    res.json({ success: true, status: pass.status, checkedInAt: checkin.checkedInAt });
  } catch (error) { next(error); }
});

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
    const photos = stages.length ? await StagePhoto.find({ stage: { $in: stages.map(stage => stage._id) } }).sort({ createdAt: 1 }) : [];
    const byStage = new Map();
    for (const photo of photos) {
      const key = photo.stage.toString();
      if (!byStage.has(key)) byStage.set(key, []);
      byStage.get(key).push({ key: photo.url, caption: photo.caption || "", uploadedAt: photo.createdAt });
    }
    res.json({ success: true, stages: stages.map(stage => ({ ...stage.toObject(), photos: byStage.get(stage._id.toString()) || [] })) });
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

router.post("/projects/:projectId/stages/:stageId/photos", requireRole("fundi"), async (req, res, next) => {
  try {
    if (![req.params.projectId, req.params.stageId].every(validId)) return res.status(400).json({ success: false, message: "Invalid project or stage ID." });
    const [project, stage] = await Promise.all([
      Project.findOne({ _id: req.params.projectId, fundi: req.user._id }),
      ProjectStage.findOne({ _id: req.params.stageId, project: req.params.projectId, status: "in_progress" })
    ]);
    if (!project || !stage) return res.status(404).json({ success: false, message: "Active project stage not found." });
    const key = String(req.body.key || "");
    const file = await mongoose.connection.db.collection("fs.files").findOne({
      "metadata.key": key, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "progress"
    });
    if (!file) return res.status(400).json({ success: false, message: "Upload a valid stage progress photo first." });
    const photo = await StagePhoto.create({ project: project._id, stage: stage._id, uploadedBy: req.user._id, url: key, caption: String(req.body.caption || "").slice(0, 300) });
    res.status(201).json({ success: true, photo: { key: photo.url, caption: photo.caption } });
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

router.get("/admin/disputes", requireRole("admin"), async (req, res, next) => {
  try {
    const disputes = await Dispute.find({ status: { $in: ["open", "reviewing"] } })
      .populate("project", "title location status").populate("raisedBy", "fullName")
      .sort({ createdAt: -1 }).limit(200);
    res.json({ success: true, disputes: disputes.map(d => ({
      id: d._id.toString(), projectId: d.project?._id?.toString(), projectTitle: d.project?.title || "Project",
      raisedBy: d.raisedBy?.fullName || "User", reason: d.reason, status: d.status, createdAt: d.createdAt
    })) });
  } catch (error) { next(error); }
});

router.get("/admin/field-inspections", requireRole("admin"), async (req, res, next) => {
  try {
    const inspections = await FieldInspection.find({ status: "pending" })
      .populate("project", "title location status").populate("agent", "fullName email")
      .sort({ createdAt: -1 }).limit(200);
    res.json({ success: true, inspections: inspections.map(i => ({
      id: i._id.toString(), projectId: i.project?._id?.toString(), projectTitle: i.project?.title || "Project",
      agentName: i.agent?.fullName || "Field agent", progress: i.progress,
      recommendation: i.recommendation, findings: i.findings, evidence: i.evidence, checklist: i.checklist,
      createdAt: i.createdAt
    })) });
  } catch (error) { next(error); }
});

router.patch("/disputes/:disputeId/resolve", requireRole("admin"), async (req, res, next) => {
  try {
    if (!validId(req.params.disputeId)) return res.status(400).json({ success: false, message: "Invalid dispute ID." });
    const decision = String(req.body.decision || "");
    if (!["release", "refund"].includes(decision)) return res.status(400).json({ success: false, message: "Decision must be release or refund." });
    const dispute = await Dispute.findOneAndUpdate(
      { _id: req.params.disputeId, status: { $in: ["open", "reviewing"] } },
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


// Trust and safety reports
router.post("/projects/:projectId/safety-reports", async (req, res, next) => {
  try {
    const project = await participantProject(req.params.projectId, req.user);
    if (!project || req.user.role === "admin") return res.status(404).json({ success: false, message: "Project not found." });
    const category = String(req.body.category || "").trim();
    const description = String(req.body.description || "").trim();
    if (!category || category.length > 100 || description.length < 10 || description.length > 5000) {
      return res.status(400).json({ success: false, message: "Provide a category and a description between 10 and 5,000 characters." });
    }
    const report = await SafetyReport.create({ project: project._id, reporter: req.user._id, category, description });
    await logProject(project, req.user, "safety_report_submitted", { reportId: report._id.toString() });
    res.status(201).json({ success: true, report });
  } catch (error) { next(error); }
});

router.get("/admin/safety-reports", requireRole("admin"), async (req, res, next) => {
  try {
    const reports = await SafetyReport.find().populate("reporter", "fullName email").populate("project", "title status").sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, reports });
  } catch (error) { next(error); }
});

router.patch("/admin/safety-reports/:reportId", requireRole("admin"), async (req, res, next) => {
  try {
    if (!validId(req.params.reportId)) return res.status(400).json({ success: false, message: "Invalid report ID." });
    const status = String(req.body.status || "");
    const resolution = String(req.body.resolution || "").trim();
    if (!["reviewing", "resolved", "dismissed"].includes(status) || resolution.length > 3000) {
      return res.status(400).json({ success: false, message: "Choose a valid status and provide resolution text up to 3,000 characters." });
    }
    const report = await SafetyReport.findByIdAndUpdate(req.params.reportId, {
      $set: { status, resolution, reviewedBy: req.user._id }
    }, { new: true, runValidators: true });
    if (!report) return res.status(404).json({ success: false, message: "Safety report not found." });
    await Notification.create({ user: report.reporter, type: "safety_report_updated", title: "Your safety report was updated", body: status, link: "/project/" + report.project });
    res.json({ success: true, report });
  } catch (error) { next(error); }
});

// Field-agent operations: assignments are admin-created; only the assigned active agent can inspect.
router.post("/admin/projects/:projectId/field-agent-assignments", requireRole("admin"), async (req, res, next) => {
  try {
    if (!validId(req.params.projectId) || !validId(req.body.agentId)) return res.status(400).json({ success: false, message: "Invalid project or agent ID." });
    const [project, agent] = await Promise.all([
      Project.findById(req.params.projectId),
      FieldAgent.findOne({ user: req.body.agentId, active: true })
    ]);
    if (!project || !agent) return res.status(404).json({ success: false, message: "Project or active field agent not found." });
    const assignment = await FieldAgentAssignment.create({
      project: project._id, agent: agent.user, assignedBy: req.user._id,
      note: String(req.body.note || "").trim().slice(0, 2000)
    });
    await Notification.create({ user: agent.user, type: "field_assignment", title: "A project inspection was assigned", body: project.title, link: "/field-agent" });
    res.status(201).json({ success: true, assignment });
  } catch (error) { next(error); }
});

router.get("/field-agent/assignments", requireRole("field_agent"), async (req, res, next) => {
  try {
    const agent = await FieldAgent.findOne({ user: req.user._id, active: true });
    if (!agent) return res.status(403).json({ success: false, message: "Your field-agent access is not active." });
    const assignments = await FieldAgentAssignment.find({ agent: req.user._id, status: "assigned" })
      .populate("project", "title location status deadline").sort({ createdAt: -1 });
    res.json({ success: true, assignments });
  } catch (error) { next(error); }
});

router.post("/field-agent/assignments/:assignmentId/inspections", requireRole("field_agent"), async (req, res, next) => {
  try {
    if (!validId(req.params.assignmentId)) return res.status(400).json({ success: false, message: "Invalid assignment ID." });
    const [agent, assignment] = await Promise.all([
      FieldAgent.findOne({ user: req.user._id, active: true }),
      FieldAgentAssignment.findOne({ _id: req.params.assignmentId, agent: req.user._id, status: "assigned" })
    ]);
    if (!agent || !assignment) return res.status(404).json({ success: false, message: "Active assignment not found." });
    const progress = Number(req.body.progress);
    const recommendation = String(req.body.recommendation || "");
    const findings = String(req.body.findings || "").trim();
    const checklist = req.body.checklist && typeof req.body.checklist === "object" ? req.body.checklist : {};
    const requiredChecks = ["identityMatched", "scopeMatches", "materialsMatch", "workmanshipChecked", "siteSafetyChecked"];
    const evidence = Array.isArray(req.body.evidence) ? req.body.evidence.filter(v => typeof v === "string").slice(0, 8) : [];
    if (!Number.isInteger(progress) || progress < 0 || progress > 100 ||
        !["approve", "follow_up", "reject"].includes(recommendation) || findings.length < 10 || findings.length > 5000 ||
        !requiredChecks.every(key => checklist[key] === true) || evidence.length < 1) {
      return res.status(400).json({ success: false, message: "Complete all five inspection checks, add at least one photo, and provide valid progress, recommendation and findings." });
    }
    const files = mongoose.connection.db.collection("fs.files");
    for (const key of evidence) {
      const file = await files.findOne({ "metadata.key": key, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "field-inspections" });
      if (!file) return res.status(400).json({ success: false, message: "Inspection evidence must be uploaded by this field agent." });
    }
    const inspection = await FieldInspection.create({
      project: assignment.project, assignment: assignment._id, agent: req.user._id,
      progress, recommendation, findings, checklist, evidence
    });
    await Notification.create({ user: assignment.assignedBy, type: "field_inspection_submitted", title: "A field inspection was submitted", body: findings.slice(0, 180), link: "/admin" });
    res.status(201).json({ success: true, inspection });
  } catch (error) { next(error); }
});

router.patch("/admin/field-inspections/:inspectionId/review", requireRole("admin"), async (req, res, next) => {
  try {
    if (!validId(req.params.inspectionId)) return res.status(400).json({ success: false, message: "Invalid inspection ID." });
    const status = String(req.body.status || "");
    if (!["approved", "rejected"].includes(status)) return res.status(400).json({ success: false, message: "Inspection status must be approved or rejected." });
    const inspection = await FieldInspection.findOneAndUpdate(
      { _id: req.params.inspectionId, status: "pending" },
      { $set: { status, reviewedBy: req.user._id, reviewedAt: new Date(), reviewNote: String(req.body.reviewNote || "").trim().slice(0, 2000) } },
      { new: true, runValidators: true }
    );
    if (!inspection) return res.status(404).json({ success: false, message: "Pending inspection not found." });
    await Notification.create({ user: inspection.agent, type: "inspection_reviewed", title: "Your inspection was reviewed", body: status, link: "/field-agent" });
    res.json({ success: true, inspection });
  } catch (error) { next(error); }
});

export default router;
