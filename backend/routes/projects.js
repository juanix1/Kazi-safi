import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { Project, Quote, Milestone, ProjectPhoto, ProgressPhoto } from "../models/Marketplace.js";

const router = Router();

function serializeProject(project) {
  return {
    id: project._id.toString(),
    title: project.title,
    description: project.description,
    category: project.category || null,
    location: project.location,
    budget: project.budget,
    currency: project.currency,
    status: project.status,
    deadline: project.deadline || null,
    trackingLevel: project.trackingLevel || "standard",
    client: project.client && typeof project.client === "object" ? {
      id: project.client._id?.toString(),
      fullName: project.client.fullName
    } : project.client?.toString(),
    fundi: project.fundi && typeof project.fundi === "object" ? {
      id: project.fundi._id?.toString(),
      fullName: project.fundi.fullName
    } : project.fundi?.toString(),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt
  };
}

router.get("/", async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
    const filter = { status: "open" };
    if (req.query.category) filter.category = String(req.query.category).slice(0, 100);
    if (req.query.location) filter.location = new RegExp(String(req.query.location).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const [projects, total] = await Promise.all([
      Project.find(filter).populate("client", "fullName").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      Project.countDocuments(filter)
    ]);
    const photoRows = projects.length ? await ProjectPhoto.find({ project: { $in: projects.map(p => p._id) } }).sort({ createdAt: 1 }) : [];
    const photosByProject = new Map();
    for (const photo of photoRows) {
      const key = photo.project.toString();
      if (!photosByProject.has(key)) photosByProject.set(key, []);
      photosByProject.get(key).push({ key: photo.url, caption: photo.caption || "" });
    }
    res.json({ success: true, projects: projects.map(p => ({ ...serializeProject(p), photos: photosByProject.get(p._id.toString()) || [] })), page, limit, total });
  } catch (error) { next(error); }
});

router.get("/quotes/mine", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    const quotes = await Quote.find({ fundi: req.user._id })
      .populate("project", "title category location budget status")
      .sort({ updatedAt: -1 }).limit(200);
    res.json({ success: true, quotes: quotes.map(q => ({
      id: q._id.toString(), projectId: q.project?._id?.toString(),
      project: q.project ? { title: q.project.title, category: q.project.category, location: q.project.location, budget: q.project.budget, status: q.project.status } : null,
      amount: q.amount, message: q.message, estimatedDays: q.estimatedDays, status: q.status
    })) });
  } catch (error) { next(error); }
});

router.post("/", requireAuth, requireRole("client"), async (req, res, next) => {
  try {
    const title = String(req.body.title || "").trim();
    const description = String(req.body.description || "").trim();
    const location = String(req.body.location || "").trim();
    const category = String(req.body.category || "").trim();
    const budget = Number(req.body.budget);
    const deadline = req.body.deadline ? new Date(req.body.deadline) : null;
    const trackingLevel = ["simple", "standard", "large"].includes(req.body.trackingLevel) ? req.body.trackingLevel : "standard";
    if (title.length < 4 || title.length > 160) return res.status(400).json({ success: false, message: "Project title must be 4–160 characters." });
    if (description.length < 20 || description.length > 5000) return res.status(400).json({ success: false, message: "Project description must be 20–5000 characters." });
    if (!location || location.length > 160) return res.status(400).json({ success: false, message: "Enter the project location." });
    if (!Number.isFinite(budget) || budget < 1 || budget > 100000000) return res.status(400).json({ success: false, message: "Enter a valid project budget in KES." });
    if (deadline && Number.isNaN(deadline.getTime())) return res.status(400).json({ success: false, message: "Enter a valid project deadline." });
    const project = await Project.create({ client: req.user._id, title, description, location, category, budget, deadline, trackingLevel });
    res.status(201).json({ success: true, project: serializeProject(project) });
  } catch (error) { next(error); }
});


router.get("/mine", requireAuth, async (req, res, next) => {
  try {
    if (!["client", "fundi", "admin"].includes(req.user.role)) {
      return res.status(403).json({ success: false, message: "This account cannot access marketplace projects." });
    }
    const filter = req.user.role === "admin"
      ? {}
      : req.user.role === "client" ? { client: req.user._id } : { fundi: req.user._id };
    const projects = await Project.find(filter)
      .populate("client", "fullName")
      .populate("fundi", "fullName")
      .sort({ updatedAt: -1 }).limit(100);
    res.json({ success: true, projects: projects.map(serializeProject) });
  } catch (error) { next(error); }
});

router.post("/:projectId/photos", requireAuth, requireRole("client"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.projectId)) return res.status(400).json({ success: false, message: "Invalid project ID." });
    const project = await Project.findOne({ _id: req.params.projectId, client: req.user._id });
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const key = String(req.body.key || "");
    const file = await mongoose.connection.db.collection("fs.files").findOne({
      "metadata.key": key, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "project-photos"
    });
    if (!file) return res.status(400).json({ success: false, message: "Upload a valid project photo first." });
    const photo = await ProjectPhoto.create({ project: project._id, uploadedBy: req.user._id, url: key, caption: String(req.body.caption || "").slice(0, 300) });
    res.status(201).json({ success: true, photo: { key: photo.url, caption: photo.caption } });
  } catch (error) { next(error); }
});

router.post("/:projectId/milestones/:milestoneId/photos", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    if (![req.params.projectId, req.params.milestoneId].every(mongoose.isValidObjectId)) return res.status(400).json({ success: false, message: "Invalid project or milestone ID." });
    const [project, milestone] = await Promise.all([
      Project.findOne({ _id: req.params.projectId, fundi: req.user._id }),
      Milestone.findOne({ _id: req.params.milestoneId, project: req.params.projectId, status: "working" })
    ]);
    if (!project || !milestone) return res.status(404).json({ success: false, message: "Active project milestone not found." });
    const key = String(req.body.key || "");
    const file = await mongoose.connection.db.collection("fs.files").findOne({
      "metadata.key": key, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "progress"
    });
    if (!file) return res.status(400).json({ success: false, message: "Upload a valid progress photo first." });
    const photo = await ProgressPhoto.create({ project: project._id, milestone: milestone._id, uploadedBy: req.user._id, url: key, caption: String(req.body.caption || "").slice(0, 300) });
    res.status(201).json({ success: true, photo: { key: photo.url, caption: photo.caption } });
  } catch (error) { next(error); }
});

router.patch("/:projectId/cancel", requireAuth, requireRole("client"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.projectId)) return res.status(400).json({ success: false, message: "Invalid project ID." });
    const project = await Project.findOne({ _id: req.params.projectId, client: req.user._id, status: "open" });
    if (!project) return res.status(409).json({ success: false, message: "Only an open project with no accepted quote can be cancelled here." });
    project.status = "cancelled";
    await project.save();
    res.json({ success: true, project: serializeProject(project) });
  } catch (error) { next(error); }
});

router.get("/:projectId", requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.projectId)) return res.status(400).json({ success: false, message: "Invalid project ID." });
    const project = await Project.findById(req.params.projectId).populate("client", "fullName").populate("fundi", "fullName");
    if (!project) return res.status(404).json({ success: false, message: "Project not found." });
    const userId = req.user._id.toString();
    const isOwner = project.client?._id?.toString() === userId;
    const isAssignedFundi = project.fundi?._id?.toString() === userId;
    const isAdmin = req.user.role === "admin";
    if (!isOwner && !isAssignedFundi && !isAdmin) return res.status(403).json({ success: false, message: "You cannot view this project." });
    const [quotes, milestones, projectPhotos, progressPhotos] = await Promise.all([
      isOwner || isAdmin ? Quote.find({ project: project._id }).populate("fundi", "fullName").sort({ createdAt: -1 }) : [],
      Milestone.find({ project: project._id }).sort({ sequence: 1 }),
      ProjectPhoto.find({ project: project._id }).sort({ createdAt: 1 }),
      ProgressPhoto.find({ project: project._id }).sort({ createdAt: 1 })
    ]);
    res.json({
      success: true,
      project: serializeProject(project),
      quotes: quotes.map(q => ({ id: q._id.toString(), fundi: q.fundi?.fullName, fundiId: q.fundi?._id?.toString(), amount: q.amount, message: q.message, estimatedDays: q.estimatedDays, status: q.status })),
      milestones: milestones.map(m => ({ id: m._id.toString(), title: m.title, description: m.description, sequence: m.sequence, percentage: m.percentage, amount: m.amount, status: m.status, approvedAt: m.approvedAt || null })),
      photos: projectPhotos.map(photo => ({ key: photo.url, caption: photo.caption || "" })),
      progressPhotos: progressPhotos.map(photo => ({ key: photo.url, milestoneId: photo.milestone.toString(), caption: photo.caption || "", uploadedAt: photo.createdAt }))
    });
  } catch (error) { next(error); }
});

router.patch("/:projectId/milestones/:milestoneId", requireAuth, async (req, res, next) => {
  try {
    if (![req.params.projectId, req.params.milestoneId].every(mongoose.isValidObjectId)) {
      return res.status(400).json({ success: false, message: "Invalid project or milestone ID." });
    }
    const project = await Project.findById(req.params.projectId);
    const milestone = await Milestone.findOne({ _id: req.params.milestoneId, project: req.params.projectId });
    if (!project || !milestone) return res.status(404).json({ success: false, message: "Project milestone not found." });
    const id = req.user._id.toString();
    const isClient = project.client.toString() === id;
    const isFundi = project.fundi?.toString() === id;
    const action = String(req.body.action || "");
    if (action === "start") {
      if (!isFundi || milestone.status !== "secured") return res.status(409).json({ success: false, message: "Only the assigned fundi can start a milestone after safeguarded payment is confirmed." });
      milestone.status = "working";
      project.status = "in_progress";
      await project.save();
    } else if (action === "deliver") {
      if (!isFundi || milestone.status !== "working") return res.status(409).json({ success: false, message: "Only the assigned fundi can deliver a milestone that is in progress." });
      milestone.status = "delivered";
      milestone.submittedAt = new Date();
    } else if (action === "accept") {
      if (!isClient || milestone.status !== "delivered") return res.status(409).json({ success: false, message: "Only the client can accept a delivered milestone." });
      milestone.approvedAt = new Date();
      const all = await Milestone.find({ project: project._id });
      if (all.length && all.every(item => item._id.toString() === milestone._id.toString() ? true : Boolean(item.approvedAt))) {
        project.status = "completed";
        project.completedAt = new Date();
        await project.save();
      }
    } else {
      return res.status(400).json({ success: false, message: "Action must be start, deliver or accept." });
    }
    await milestone.save();
    res.json({ success: true, milestone: { id: milestone._id.toString(), status: milestone.status, approvedAt: milestone.approvedAt || null }, moneyMoved: false });
  } catch (error) { next(error); }
});

router.post("/:projectId/quotes", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.projectId)) return res.status(400).json({ success: false, message: "Invalid project ID." });
    const project = await Project.findOne({ _id: req.params.projectId, status: "open" });
    if (!project) return res.status(404).json({ success: false, message: "This project is not accepting quotes." });
    if (project.client.toString() === req.user._id.toString()) return res.status(403).json({ success: false, message: "You cannot quote on your own project." });
    const amount = Number(req.body.amount);
    const estimatedDays = Number(req.body.estimatedDays);
    const message = String(req.body.message || "").trim();
    if (!Number.isFinite(amount) || amount < 1 || amount > 100000000) return res.status(400).json({ success: false, message: "Enter a valid quote amount in KES." });
    if (!Number.isInteger(estimatedDays) || estimatedDays < 1 || estimatedDays > 365) return res.status(400).json({ success: false, message: "Estimated days must be between 1 and 365." });
    const quote = await Quote.findOneAndUpdate(
      { project: project._id, fundi: req.user._id, status: { $in: ["pending", "withdrawn"] } },
      { $set: { amount, estimatedDays, message, status: "pending" } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ success: true, quote: { id: quote._id.toString(), amount: quote.amount, estimatedDays: quote.estimatedDays, message: quote.message, status: quote.status } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "You have already submitted a quote for this project." });
    next(error);
  }
});

router.post("/:projectId/accept-quote/:quoteId", requireAuth, requireRole("client"), async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    if (![req.params.projectId, req.params.quoteId].every(mongoose.isValidObjectId)) return res.status(400).json({ success: false, message: "Invalid project or quote ID." });
    let response;
    await session.withTransaction(async () => {
      const project = await Project.findOne({ _id: req.params.projectId, client: req.user._id, status: "open" }).session(session);
      if (!project) throw Object.assign(new Error("Project not found or no longer open."), { status: 404 });
      const quote = await Quote.findOne({ _id: req.params.quoteId, project: project._id, status: "pending" }).session(session);
      if (!quote) throw Object.assign(new Error("Quote not found or no longer available."), { status: 404 });
      project.fundi = quote.fundi;
      project.status = "hired";
      project.hiredAt = new Date();
      await project.save({ session });
      quote.status = "accepted";
      await quote.save({ session });
      await Quote.updateMany({ project: project._id, _id: { $ne: quote._id }, status: "pending" }, { $set: { status: "rejected" } }, { session });
      const total = quote.amount;
      const amounts = [Math.round(total * 0.30), Math.round(total * 0.40), total - Math.round(total * 0.30) - Math.round(total * 0.40)];
      const names = ["Initial payment", "Work progress", "Final handover"];
      await Milestone.insertMany(amounts.map((amount, index) => ({
        project: project._id, title: names[index], sequence: index + 1,
        percentage: [30, 40, 30][index], amount,
        status: "unpaid"
      })), { session });
      response = { projectId: project._id.toString(), quoteId: quote._id.toString(), total, milestoneAmounts: amounts };
    });
    res.json({ success: true, hiring: response });
  } catch (error) {
    next(error);
  } finally { await session.endSession(); }
});

export default router;
