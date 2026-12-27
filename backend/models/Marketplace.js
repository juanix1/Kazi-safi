import mongoose from "mongoose";

const { Schema } = mongoose;
const ref = (model) => ({ type: Schema.Types.ObjectId, ref: model, required: true });

const fundiProfileSchema = new Schema({
  user: { ...ref("User"), unique: true },
  bio: { type: String, maxlength: 2000, default: "" },
  skills: [{ type: String, trim: true, maxlength: 60 }],
  specialities: [{ type: String, trim: true, maxlength: 100 }],
  serviceAreas: [{ type: String, trim: true, maxlength: 100 }],
  experienceYears: { type: Number, min: 0, max: 80, default: 0 },
  verificationStatus: { type: String, enum: ["pending", "verified", "rejected"], default: "pending", index: true },
  portfolio: [{ url: String, caption: { type: String, maxlength: 300 } }],
  averageRating: { type: Number, min: 0, max: 5, default: 0 },
  reviewCount: { type: Number, min: 0, default: 0 }
}, { timestamps: true });

const projectSchema = new Schema({
  client: ref("User"),
  fundi: { type: Schema.Types.ObjectId, ref: "User", default: null },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, maxlength: 5000 },
  category: { type: String, trim: true, maxlength: 100 },
  location: { type: String, required: true, trim: true, maxlength: 160 },
  budget: { type: Number, min: 0, required: true },
  currency: { type: String, default: "KES", enum: ["KES"] },
  status: { type: String, enum: ["draft", "open", "quoted", "hired", "in_progress", "completed", "cancelled", "disputed"], default: "open", index: true },
  deadline: { type: Date, default: null },
  trackingLevel: { type: String, enum: ["simple", "standard", "large"], default: "standard" },
  hiredAt: Date,
  completedAt: Date
}, { timestamps: true });

const quoteSchema = new Schema({
  project: ref("Project"),
  fundi: ref("User"),
  amount: { type: Number, min: 1, required: true },
  message: { type: String, maxlength: 3000, default: "" },
  estimatedDays: { type: Number, min: 1, max: 365 },
  status: { type: String, enum: ["pending", "accepted", "rejected", "withdrawn"], default: "pending", index: true }
}, { timestamps: true });
quoteSchema.index({ project: 1, fundi: 1 }, { unique: true });

const milestoneSchema = new Schema({
  project: ref("Project"),
  title: { type: String, required: true, maxlength: 160 },
  description: { type: String, maxlength: 2000, default: "" },
  sequence: { type: Number, min: 1, required: true },
  percentage: { type: Number, enum: [30, 40, 30], required: true },
  amount: { type: Number, min: 0, required: true },
  status: { type: String, enum: ["unpaid", "secured", "working", "delivered", "disputed", "released", "refunded"], default: "unpaid", index: true },
  submittedAt: Date,
  approvedAt: Date
}, { timestamps: true });
milestoneSchema.index({ project: 1, sequence: 1 }, { unique: true });

const messageSchema = new Schema({
  project: ref("Project"),
  sender: ref("User"),
  recipient: ref("User"),
  body: { type: String, required: true, trim: true, maxlength: 5000 },
  readAt: Date,
  attachments: [{ url: String, name: String, mimeType: String }]
}, { timestamps: true });
messageSchema.index({ project: 1, createdAt: -1 });

const paymentTransactionSchema = new Schema({
  project: ref("Project"),
  milestone: ref("Milestone"),
  client: ref("User"),
  fundi: ref("User"),
  provider: { type: String, enum: ["mpesa"], default: "mpesa", required: true },
  checkoutRequestId: { type: String, unique: true, sparse: true },
  merchantRequestId: String,
  mpesaPhoneNumber: String,
  amount: { type: Number, min: 1, required: true },
  status: { type: String, enum: ["initiated", "pending", "succeeded", "failed", "cancelled", "reversed"], default: "initiated", index: true },
  receiptNumber: { type: String, unique: true, sparse: true },
  resultCode: String,
  resultDescription: String,
  verifiedAt: Date,
  rawCallback: Schema.Types.Mixed
}, { timestamps: true });


const projectPhotoSchema = new Schema({
  project: ref("Project"), uploadedBy: ref("User"),
  url: { type: String, required: true }, caption: { type: String, maxlength: 300, default: "" }
}, { timestamps: true });

const progressPhotoSchema = new Schema({
  project: ref("Project"), milestone: ref("Milestone"), uploadedBy: ref("User"),
  url: { type: String, required: true }, caption: { type: String, maxlength: 300, default: "" }
}, { timestamps: true });

const disputeSchema = new Schema({
  project: ref("Project"), milestone: ref("Milestone"), raisedBy: ref("User"),
  reason: { type: String, maxlength: 3000, default: "" },
  status: { type: String, enum: ["open", "resolved"], default: "open", index: true },
  decision: { type: String, enum: ["release", "refund"], default: null },
  resolvedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  resolvedAt: Date
}, { timestamps: true });

const reviewSchema = new Schema({
  project: { ...ref("Project"), unique: true },
  client: ref("User"), fundi: ref("User"),
  rating: { type: Number, min: 1, max: 5, required: true },
  body: { type: String, maxlength: 2000, default: "" }
}, { timestamps: true });

const ledgerSchema = new Schema({
  milestone: ref("Milestone"), project: ref("Project"), fundi: { type: Schema.Types.ObjectId, ref: "User", default: null },
  type: { type: String, enum: ["secured_in", "release_out", "refund_out"], required: true },
  gross: { type: Number, min: 0, required: true },
  fee: { type: Number, min: 0, default: 0 },
  net: { type: Number, min: 0, required: true },
  payoutStatus: { type: String, enum: ["pending", "paid", "n/a"], default: "pending" },
  externalReference: { type: String, default: null }
}, { timestamps: true });

const visitPassSchema = new Schema({
  project: ref("Project"), client: ref("User"), fundi: ref("User"),
  qrTokenHash: { type: String, required: true, unique: true, select: false },
  pinHash: { type: String, select: false },
  status: { type: String, enum: ["issued", "scanned", "verified", "expired", "locked", "cancelled"], default: "issued" },
  expiresAt: { type: Date, required: true }, pinExpiresAt: Date,
  attempts: { type: Number, min: 0, max: 5, default: 0 },
  qrScannedAt: Date, verifiedAt: Date
}, { timestamps: true });

const visitCheckinSchema = new Schema({
  project: ref("Project"), client: ref("User"), fundi: ref("User"),
  visitPass: { ...ref("VisitPass"), unique: true },
  checkedInAt: { type: Date, default: Date.now },
  usedForMilestone: { type: Schema.Types.ObjectId, ref: "Milestone", default: null },
  usedAt: Date
}, { timestamps: true });

const projectStageSchema = new Schema({
  project: ref("Project"), sequence: { type: Number, min: 0, required: true },
  title: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  description: { type: String, maxlength: 2000, default: "" },
  status: { type: String, enum: ["proposed", "approved", "in_progress", "completed", "rejected"], default: "proposed", index: true },
  startedAt: Date, completedAt: Date
}, { timestamps: true });
projectStageSchema.index({ project: 1, sequence: 1 }, { unique: true });

const stagePhotoSchema = new Schema({
  project: ref("Project"), stage: ref("ProjectStage"), uploadedBy: ref("User"),
  url: { type: String, required: true }, caption: { type: String, maxlength: 300, default: "" }
}, { timestamps: true });

const stageActivitySchema = new Schema({
  project: ref("Project"), stage: ref("ProjectStage"), actor: ref("User"),
  action: { type: String, enum: ["proposed", "approved", "rejected", "started", "completed", "note"], required: true },
  note: { type: String, maxlength: 2000, default: "" }
}, { timestamps: true });

const notificationSchema = new Schema({
  user: ref("User"), type: { type: String, required: true, maxlength: 80 },
  title: { type: String, required: true, maxlength: 180 },
  body: { type: String, maxlength: 1000, default: "" },
  readAt: Date, link: { type: String, maxlength: 300, default: "" }
}, { timestamps: true });
notificationSchema.index({ user: 1, createdAt: -1 });

const safetyReportSchema = new Schema({
  project: ref("Project"), reporter: ref("User"),
  category: { type: String, required: true, maxlength: 100 },
  description: { type: String, required: true, maxlength: 5000 },
  status: { type: String, enum: ["open", "reviewing", "resolved", "dismissed"], default: "open", index: true },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  resolution: { type: String, maxlength: 3000, default: "" }
}, { timestamps: true });

const fundiIdentityDocumentSchema = new Schema({
  fundi: ref("User"), legalName: { type: String, required: true, maxlength: 120 },
  idNumberEncrypted: { type: String, required: true, select: false },
  frontObjectKey: { type: String, required: true, select: false },
  backObjectKey: { type: String, required: true, select: false },
  consentAt: { type: Date, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  reviewedAt: Date,
  reviewNote: { type: String, maxlength: 2000, default: "" },
  reviewNote: { type: String, maxlength: 2000, default: "" }
}, { timestamps: true });

const fieldAgentSchema = new Schema({
  user: { ...ref("User"), unique: true }, active: { type: Boolean, default: false },
  serviceAreas: [{ type: String, maxlength: 100 }]
}, { timestamps: true });

const fieldAgentAssignmentSchema = new Schema({
  project: ref("Project"), agent: ref("User"), assignedBy: ref("User"),
  status: { type: String, enum: ["assigned", "completed", "cancelled"], default: "assigned" },
  note: { type: String, maxlength: 2000, default: "" }
}, { timestamps: true });

const fieldInspectionSchema = new Schema({
  project: ref("Project"), assignment: ref("FieldAgentAssignment"), agent: ref("User"),
  milestone: { type: Schema.Types.ObjectId, ref: "Milestone", default: null },
  progress: { type: Number, min: 0, max: 100, required: true },
  checklist: { type: Schema.Types.Mixed, default: {} },
  findings: { type: String, maxlength: 5000, default: "" },
  recommendation: { type: String, enum: ["approve", "follow_up", "reject"], required: true },
  evidence: [{ type: String }],
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  reviewedAt: Date
}, { timestamps: true });

const projectActivitySchema = new Schema({
  project: ref("Project"), actor: { type: Schema.Types.ObjectId, ref: "User", default: null },
  action: { type: String, required: true, maxlength: 100 },
  details: { type: Schema.Types.Mixed, default: {} }
}, { timestamps: true });

export const FundiProfile = mongoose.models.FundiProfile || mongoose.model("FundiProfile", fundiProfileSchema);
export const Project = mongoose.models.Project || mongoose.model("Project", projectSchema);
export const Quote = mongoose.models.Quote || mongoose.model("Quote", quoteSchema);
export const Milestone = mongoose.models.Milestone || mongoose.model("Milestone", milestoneSchema);
export const Message = mongoose.models.Message || mongoose.model("Message", messageSchema);
export const PaymentTransaction = mongoose.models.PaymentTransaction || mongoose.model("PaymentTransaction", paymentTransactionSchema);

export const ProjectPhoto = mongoose.models.ProjectPhoto || mongoose.model("ProjectPhoto", projectPhotoSchema);
export const ProgressPhoto = mongoose.models.ProgressPhoto || mongoose.model("ProgressPhoto", progressPhotoSchema);
export const Dispute = mongoose.models.Dispute || mongoose.model("Dispute", disputeSchema);
export const Review = mongoose.models.Review || mongoose.model("Review", reviewSchema);
export const LedgerEntry = mongoose.models.LedgerEntry || mongoose.model("LedgerEntry", ledgerSchema);
export const VisitPass = mongoose.models.VisitPass || mongoose.model("VisitPass", visitPassSchema);
export const VisitCheckin = mongoose.models.VisitCheckin || mongoose.model("VisitCheckin", visitCheckinSchema);
export const ProjectStage = mongoose.models.ProjectStage || mongoose.model("ProjectStage", projectStageSchema);
export const StagePhoto = mongoose.models.StagePhoto || mongoose.model("StagePhoto", stagePhotoSchema);
export const StageActivity = mongoose.models.StageActivity || mongoose.model("StageActivity", stageActivitySchema);
export const Notification = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
export const SafetyReport = mongoose.models.SafetyReport || mongoose.model("SafetyReport", safetyReportSchema);
export const FundiIdentityDocument = mongoose.models.FundiIdentityDocument || mongoose.model("FundiIdentityDocument", fundiIdentityDocumentSchema);
export const FieldAgent = mongoose.models.FieldAgent || mongoose.model("FieldAgent", fieldAgentSchema);
export const FieldAgentAssignment = mongoose.models.FieldAgentAssignment || mongoose.model("FieldAgentAssignment", fieldAgentAssignmentSchema);
export const FieldInspection = mongoose.models.FieldInspection || mongoose.model("FieldInspection", fieldInspectionSchema);
export const ProjectActivity = mongoose.models.ProjectActivity || mongoose.model("ProjectActivity", projectActivitySchema);
