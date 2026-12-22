import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth, requireRole } from "../middleware/auth.js";
import User from "../models/User.js";
import { FundiProfile, Review } from "../models/Marketplace.js";

const router = Router();

router.get("/", async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(30, Math.max(1, Number.parseInt(req.query.limit, 10) || 12));
    const filter = { verificationStatus: "verified" };
    if (req.query.area) filter.serviceAreas = new RegExp(String(req.query.area).slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    if (req.query.skill) filter.skills = new RegExp(String(req.query.skill).slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const [profiles, total] = await Promise.all([
      FundiProfile.find(filter).populate("user", "fullName avatarUrl status")
        .sort({ averageRating: -1, reviewCount: -1 }).skip((page - 1) * limit).limit(limit),
      FundiProfile.countDocuments(filter)
    ]);
    res.json({ success: true, fundis: profiles.filter(p => p.user?.status === "active").map(p => ({
      id: p.user._id.toString(), fullName: p.user.fullName, avatarUrl: p.user.avatarUrl || null,
      bio: p.bio, skills: p.skills, serviceAreas: p.serviceAreas, experienceYears: p.experienceYears,
      averageRating: p.averageRating, reviewCount: p.reviewCount, verificationStatus: p.verificationStatus, portfolio: p.portfolio
    })), page, limit, total });
  } catch (error) { next(error); }
});

router.get("/:userId/reviews", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ success: false, message: "Invalid fundi ID." });
    const profile = await FundiProfile.findOne({ user: req.params.userId, verificationStatus: "verified" });
    if (!profile) return res.status(404).json({ success: false, message: "Verified fundi not found." });
    const reviews = await Review.find({ fundi: req.params.userId }).populate("client", "fullName")
      .sort({ createdAt: -1 }).limit(50);
    res.json({ success: true, reviews: reviews.map(review => ({
      id: review._id.toString(), rating: review.rating, body: review.body,
      clientName: review.client?.fullName || "Verified client", createdAt: review.createdAt
    })) });
  } catch (error) { next(error); }
});

router.get("/me", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    const profile = await FundiProfile.findOne({ user: req.user._id });
    res.json({ success: true, profile: profile || null });
  } catch (error) { next(error); }
});

router.post("/me/portfolio", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    const key = String(req.body.key || "");
    const file = await mongoose.connection.db.collection("fs.files").findOne({
      "metadata.key": key, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "portfolio"
    });
    if (!file) return res.status(400).json({ success: false, message: "Upload a valid portfolio image first." });
    const profile = await FundiProfile.findOneAndUpdate(
      { user: req.user._id, "portfolio.url": { $ne: key } },
      { $push: { portfolio: { url: key, caption: "" } } },
      { new: true, upsert: true, runValidators: true }
    );
    if (profile.portfolio.length > 20) {
      profile.portfolio = profile.portfolio.slice(-20);
      await profile.save();
    }
    res.status(201).json({ success: true, portfolio: profile.portfolio });
  } catch (error) { next(error); }
});

router.delete("/me/portfolio", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    const key = String(req.query.key || "");
    const profile = await FundiProfile.findOneAndUpdate(
      { user: req.user._id }, { $pull: { portfolio: { url: key } } }, { new: true }
    );
    const file = await mongoose.connection.db.collection("fs.files").findOne({
      "metadata.key": key, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "portfolio"
    });
    if (file) await new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "fs" }).delete(file._id);
    res.json({ success: true, portfolio: profile?.portfolio || [] });
  } catch (error) { next(error); }
});

router.put("/me", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    const bio = String(req.body.bio || "").trim();
    const skills = Array.isArray(req.body.skills) ? req.body.skills.map(v => String(v).trim()).filter(Boolean).slice(0, 20) : [];
    const serviceAreas = Array.isArray(req.body.serviceAreas) ? req.body.serviceAreas.map(v => String(v).trim()).filter(Boolean).slice(0, 30) : [];
    const experienceYears = Number(req.body.experienceYears || 0);
    if (bio.length > 2000 || skills.some(v => v.length > 60) || serviceAreas.some(v => v.length > 100)) {
      return res.status(400).json({ success: false, message: "Profile fields exceed their allowed length." });
    }
    if (!Number.isInteger(experienceYears) || experienceYears < 0 || experienceYears > 80) {
      return res.status(400).json({ success: false, message: "Enter valid years of experience." });
    }
    const profile = await FundiProfile.findOneAndUpdate(
      { user: req.user._id },
      { $set: { bio, skills, serviceAreas, experienceYears }, $setOnInsert: { verificationStatus: "pending" } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json({ success: true, profile });
  } catch (error) { next(error); }
});

export default router;
