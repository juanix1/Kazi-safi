import mongoose from "mongoose";

const { Schema } = mongoose;
const ref = (model) => ({ type: Schema.Types.ObjectId, ref: model, required: true });

const fundiProfileSchema = new Schema({
  user: { ...ref("User"), unique: true },
  bio: { type: String, maxlength: 2000, default: "" },
  skills: [{ type: String, trim: true, maxlength: 60 }],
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
  status: { type: String, enum: ["locked", "pending_payment", "in_progress", "submitted", "approved", "paid", "rejected"], default: "locked", index: true },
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

export const FundiProfile = mongoose.models.FundiProfile || mongoose.model("FundiProfile", fundiProfileSchema);
export const Project = mongoose.models.Project || mongoose.model("Project", projectSchema);
export const Quote = mongoose.models.Quote || mongoose.model("Quote", quoteSchema);
export const Milestone = mongoose.models.Milestone || mongoose.model("Milestone", milestoneSchema);
export const Message = mongoose.models.Message || mongoose.model("Message", messageSchema);
export const PaymentTransaction = mongoose.models.PaymentTransaction || mongoose.model("PaymentTransaction", paymentTransactionSchema);
