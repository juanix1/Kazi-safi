import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { FundiIdentityDocument } from "../models/Marketplace.js";
import { encryptSensitiveValue } from "../utils/encryption.js";

const router = Router();
router.post("/identity", requireAuth, requireRole("fundi"), async (req, res, next) => {
  try {
    const legalName = String(req.body.legalName || "").trim();
    const idNumber = String(req.body.idNumber || "").trim();
    const frontKey = String(req.body.frontKey || "");
    const backKey = String(req.body.backKey || "");
    if (req.body.consent !== true) return res.status(400).json({ success: false, message: "Identity processing consent is required." });
    if (legalName.length < 3 || legalName.length > 120) return res.status(400).json({ success: false, message: "Enter the legal name shown on your ID." });
    if (idNumber.length < 5 || idNumber.length > 30) return res.status(400).json({ success: false, message: "Enter a valid ID number." });
    if (!frontKey || !backKey || frontKey === backKey) return res.status(400).json({ success: false, message: "Upload both sides of your ID." });
    const files = mongoose.connection.db.collection("fs.files");
    const [front, back] = await Promise.all([
      files.findOne({ "metadata.key": frontKey, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "identity-documents", "metadata.visibility": "private" }),
      files.findOne({ "metadata.key": backKey, "metadata.ownerId": req.user._id.toString(), "metadata.bucket": "identity-documents", "metadata.visibility": "private" })
    ]);
    if (!front || !back) return res.status(400).json({ success: false, message: "Both identity files must be uploaded privately to your account first." });
    const idNumberEncrypted = encryptSensitiveValue(idNumber);
    const document = await FundiIdentityDocument.findOneAndUpdate(
      { fundi: req.user._id },
      { $set: { legalName, idNumberEncrypted, frontObjectKey: frontKey, backObjectKey: backKey, consentAt: new Date(), status: "pending", reviewedBy: null, reviewedAt: null } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.status(201).json({ success: true, status: document.status, message: "Identity documents submitted for restricted administrator review." });
  } catch (error) { next(error); }
});
export default router;
