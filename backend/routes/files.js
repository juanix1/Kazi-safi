import { Router } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { Readable } from "node:stream";
import { requireAuth } from "../middleware/auth.js";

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
const PUBLIC_BUCKETS = new Set(["avatars", "portfolio", "project-photos", "progress", "field-inspections"]);
const PRIVATE_BUCKETS = new Set(["identity-documents"]);

router.post("/", requireAuth, upload.single("file"), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "Choose a file to upload." });
    const bucketName = String(req.body.bucket || "");
    const key = String(req.body.key || "");
    const userId = req.user._id.toString();
    if (![...PUBLIC_BUCKETS, ...PRIVATE_BUCKETS].includes(bucketName)) return res.status(400).json({ success: false, message: "Invalid file category." });
    if (!key || key.length > 500 || key.includes("..") || !key.startsWith(userId + "/")) return res.status(400).json({ success: false, message: "Invalid file key." });
    if (bucketName === "identity-documents" && req.file.size > 5 * 1024 * 1024) return res.status(400).json({ success: false, message: "Identity files must be 5 MB or smaller." });
    const db = mongoose.connection.db;
    const files = await db.collection("fs.files").findOne({ "metadata.key": key });
    if (files) return res.status(409).json({ success: false, message: "This file key already exists." });
    const grid = new mongoose.mongo.GridFSBucket(db, { bucketName: "fs" });
    const stream = grid.openUploadStream(req.file.originalname.slice(0, 180), {
      contentType: req.file.mimetype,
      metadata: {
        key, ownerId: userId, bucket: bucketName,
        visibility: PRIVATE_BUCKETS.has(bucketName) ? "private" : "public",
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
    if (file.metadata.visibility !== "public" && !isOwner && !isAdmin) return res.status(404).json({ success: false, message: "File not found." });
    if (file.metadata.visibility === "private" && !isOwner && !isAdmin) return res.status(404).json({ success: false, message: "File not found." });
    const grid = new mongoose.mongo.GridFSBucket(db, { bucketName: "fs" });
    res.setHeader("Content-Type", file.contentType || "application/octet-stream");
    res.setHeader("Content-Length", file.length);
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
    const grid = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "fs" });
    await grid.delete(file._id);
    res.json({ success: true });
  } catch (error) { next(error); }
});

export default router;
