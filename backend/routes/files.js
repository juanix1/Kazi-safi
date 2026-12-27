import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { Readable } from "node:stream";
import { requireAuth } from "../middleware/auth.js";
import { Project, FieldAgentAssignment, FundiIdentityDocument, ProjectPhoto, ProgressPhoto, StagePhoto, FieldInspection } from "../models/Marketplace.js";

const router = Router();
async function optionalAuth(req, res, next) {
  const token = req.cookies?.kazi_session || (req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : null);
  if (!token) return next();
  return requireAuth(req, res, next);
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, done) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    done(allowed.includes(file.mimetype) ? null : new Error("Only JPG, PNG, WebP or PDF files are allowed."), allowed.includes(file.mimetype));
  }
});
const PUBLIC_BUCKETS = new Set(["avatars", "portfolio", "project-photos"]);
const PRIVATE_BUCKETS = new Set(["identity-documents", "progress", "field-inspections"]);

router.post("/", requireAuth, upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "Choose a file to upload." });
    const bucketName = String(req.body.bucket || "");
    const key = String(req.body.key || "");
    const userId = req.user._id.toString();
    let projectId = String(req.body.projectId || "");
    const assignmentId = String(req.body.assignmentId || "");
    if (![...PUBLIC_BUCKETS, ...PRIVATE_BUCKETS].includes(bucketName)) return res.status(400).json({ success: false, message: "Invalid file category." });
    if (!key || key.length > 500 || key.includes("..") || !key.startsWith(userId + "/")) return res.status(400).json({ success: false, message: "Invalid file key." });
    if (bucketName === "identity-documents" && req.file.size > 5 * 1024 * 1024) return res.status(400).json({ success: false, message: "Identity files must be 5 MB or smaller." });
    if (bucketName !== "identity-documents" && !["image/jpeg", "image/png", "image/webp"].includes(req.file.mimetype)) return res.status(400).json({ success: false, message: "This file category accepts images only." });
    if (bucketName === "progress") {
      if (!mongoose.isValidObjectId(projectId) || !await Project.exists({ _id: projectId, fundi: req.user._id })) return res.status(403).json({ success: false, message: "Only the assigned fundi can upload progress evidence." });
    }
    if (bucketName === "field-inspections") {
      const assignment = await FieldAgentAssignment.findOne({ _id: assignmentId, agent: req.user._id, status: "assigned" });
      if (!assignment) return res.status(403).json({ success: false, message: "Upload evidence only for your active inspection assignment." });
      projectId = assignment.project.toString();
    }
    const db = mongoose.connection.db;
    const files = await db.collection("fs.files").findOne({ "metadata.key": key });
    if (files) return res.status(409).json({ success: false, message: "This file key already exists." });
    const grid = new mongoose.mongo.GridFSBucket(db, { bucketName: "fs" });
    const stream = grid.openUploadStream(req.file.originalname.slice(0, 180), {
      contentType: req.file.mimetype,
      metadata: {
        key, ownerId: userId, bucket: bucketName, contentType: req.file.mimetype,
        visibility: PRIVATE_BUCKETS.has(bucketName) ? "private" : "public",
        ...(projectId ? { projectId } : {}),
        ...(assignmentId ? { assignmentId } : {}),
        uploadedAt: new Date()
      }
    });
    await new Promise((resolve, reject) => {
      stream.once("finish", resolve);
      stream.once("error", reject);
      Readable.from(req.file.buffer).pipe(stream);
    });
    res.status(201).json({ success: true, key, url: "/api/files?key=" + encodeURIComponent(key) });
  } catch (error) { next(error); }
});

router.get("/", optionalAuth, async (req, res, next) => {
  try {
    const key = String(req.query.key || "");
    if (!key || key.length > 500) return res.status(400).json({ success: false, message: "A valid file key is required." });
    const db = mongoose.connection.db;
    const file = await db.collection("fs.files").findOne({ "metadata.key": key });
    if (!file) return res.status(404).json({ success: false, message: "File not found." });
    const isOwner = file.metadata.ownerId === req.user?._id?.toString();
    const isAdmin = req.user?.role === "admin";
    let projectParticipant = false;
    if (file.metadata.projectId && req.user) {
      const project = await Project.findById(file.metadata.projectId).select("client fundi");
      projectParticipant = Boolean(project && [project.client?.toString(), project.fundi?.toString()].includes(req.user._id.toString()));
    }
    if (file.metadata.visibility !== "public" && !isOwner && !isAdmin && !projectParticipant) return res.status(404).json({ success: false, message: "File not found." });
    const grid = new mongoose.mongo.GridFSBucket(db, { bucketName: "fs" });
    res.setHeader("Content-Type", file.metadata?.contentType || "application/octet-stream");
    res.setHeader("Content-Length", Number(file.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", file.metadata.visibility === "public" ? "public, max-age=3600" : "private, no-store");
    grid.openDownloadStream(file._id).on("error", next).pipe(res);
  } catch (error) { next(error); }
});

router.delete("/", requireAuth, async (req, res, next) => {
  try {
    const key = String(req.query.key || "");
    const file = await mongoose.connection.db.collection("fs.files").findOne({ "metadata.key": key, "metadata.ownerId": req.user._id.toString() });
    if (!file) return res.status(404).json({ success: false, message: "File not found." });
    const [identityRef, projectRef, progressRef, stageRef, inspectionRef] = await Promise.all([
      FundiIdentityDocument.exists({ $or: [{ frontObjectKey: key }, { backObjectKey: key }] }),
      ProjectPhoto.exists({ url: key }), ProgressPhoto.exists({ url: key }), StagePhoto.exists({ url: key }),
      FieldInspection.exists({ evidence: key })
    ]);
    if (identityRef || projectRef || progressRef || stageRef || inspectionRef) return res.status(409).json({ success: false, message: "This file is attached to a verification or project record and cannot be deleted directly." });
    const grid = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "fs" });
    await grid.delete(file._id);
    res.json({ success: true });
  } catch (error) { next(error); }
});

export default router;
