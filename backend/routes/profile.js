import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import User from "../models/User.js";
import mongoose from "mongoose";
import { FundiProfile, FundiIdentityDocument, FieldAgent } from "../models/Marketplace.js";

const router = Router();
router.use(requireAuth);

router.get("/me", async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const fundiProfile = user.role === "fundi"
      ? await FundiProfile.findOne({ user: user._id })
      : null;
    const identityDocument = user.role === "fundi" ? await FundiIdentityDocument.findOne({ fundi: user._id }).select("status legalName submittedAt reviewedAt") : null;
    const fieldAgent = user.role === "field_agent" ? await FieldAgent.findOne({ user: user._id }) : null;
    res.json({
      success: true,
      profile: {
        ...user.toSafeJSON(),
        area: user.area || "",
        mpesaPhone: user.mpesaPhone || "",
        fundi: fundiProfile ? {
          bio: fundiProfile.bio,
          skills: fundiProfile.skills,
          serviceAreas: fundiProfile.serviceAreas,
          experienceYears: fundiProfile.experienceYears,
          verificationStatus: fundiProfile.verificationStatus,
          portfolio: fundiProfile.portfolio,
          averageRating: fundiProfile.averageRating,
          reviewCount: fundiProfile.reviewCount,
          identityStatus: identityDocument?.status || "not_submitted",
          identityLegalName: identityDocument?.legalName || ""
        } : null,
        agent: fieldAgent ? { active: fieldAgent.active, serviceAreas: fieldAgent.serviceAreas } : null
      }
    });
  } catch (error) { next(error); }
});

router.patch("/avatar", async (req, res, next) => {
  try {
    const key = String(req.body.key || "");
    const file = await mongoose.connection.db.collection("fs.files").findOne({
      "metadata.key": key, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "avatars"
    });
    if (!file) return res.status(400).json({ success: false, message: "Upload a valid profile photo first." });
    req.user.avatarUrl = key;
    await req.user.save();
    res.json({ success: true, avatarUrl: key });
  } catch (error) { next(error); }
});

router.put("/me", async (req, res, next) => {
  try {
    const fullName = req.body.fullName === undefined ? req.user.fullName : String(req.body.fullName).trim();
    const phone = req.body.phone === undefined ? req.user.phone : String(req.body.phone).trim();
    const area = req.body.area === undefined ? req.user.area : String(req.body.area).trim();
    const mpesaPhone = req.body.mpesaPhone === undefined ? req.user.mpesaPhone : String(req.body.mpesaPhone).trim();
    if (fullName.length < 2 || fullName.length > 100) return res.status(400).json({ success: false, message: "Enter a valid full name." });
    if (phone && phone.length > 20) return res.status(400).json({ success: false, message: "Phone number is too long." });
    if (area && area.length > 100) return res.status(400).json({ success: false, message: "Service area is too long." });
    if (mpesaPhone && mpesaPhone.length > 20) return res.status(400).json({ success: false, message: "M-Pesa phone number is too long." });
    req.user.fullName = fullName;
    req.user.phone = phone;
    req.user.area = area;
    req.user.mpesaPhone = mpesaPhone;
    await req.user.save();

    let fundi = null;
    if (req.user.role === "fundi" && req.body.fundi && typeof req.body.fundi === "object") {
      const input = req.body.fundi;
      const skills = Array.isArray(input.skills) ? [...new Set(input.skills.map(x => String(x).trim()).filter(Boolean))].slice(0, 40) : undefined;
      const serviceAreas = Array.isArray(input.serviceAreas) ? [...new Set(input.serviceAreas.map(x => String(x).trim()).filter(Boolean))].slice(0, 30) : undefined;
      const update = {
        ...(input.bio !== undefined ? { bio: String(input.bio).trim().slice(0, 2000) } : {}),
        ...(skills ? { skills } : {}),
        ...(serviceAreas ? { serviceAreas } : {}),
        ...(input.experienceYears !== undefined ? { experienceYears: Math.max(0, Math.min(80, Number(input.experienceYears) || 0)) } : {})
      };
      fundi = await FundiProfile.findOneAndUpdate(
        { user: req.user._id }, { $set: update }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );
    }
    res.json({ success: true, profile: req.user.toSafeJSON(), fundi: fundi ? {
      bio: fundi.bio, skills: fundi.skills, serviceAreas: fundi.serviceAreas,
      experienceYears: fundi.experienceYears, verificationStatus: fundi.verificationStatus
    } : null });
  } catch (error) { next(error); }
});

export default router;
