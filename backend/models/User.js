import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, trim: true, lowercase: true, unique: true, index: true },
  phone: { type: String, trim: true, maxlength: 20 },
  area: { type: String, trim: true, maxlength: 100, default: "" },
  mpesaPhone: { type: String, trim: true, maxlength: 20, default: "" },
  passwordHash: { type: String, required: true, select: false },
  passwordChangedAt: { type: Date, default: null, select: false },
  role: { type: String, enum: ["client", "fundi", "field_agent", "admin"], default: "client", index: true },
  status: { type: String, enum: ["active", "suspended", "pending"], default: "active", index: true },
  avatarUrl: { type: String, trim: true },
  passwordResetTokenHash: { type: String, select: false },
  passwordResetExpiresAt: { type: Date, select: false },
  emailVerifiedAt: { type: Date, default: null },
  lastLoginAt: { type: Date, default: null }
}, { timestamps: true, versionKey: false });

userSchema.methods.setPassword = async function setPassword(password) {
  this.passwordHash = await bcrypt.hash(password, 12);
};
userSchema.methods.verifyPassword = function verifyPassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};
userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    fullName: this.fullName,
    email: this.email,
    phone: this.phone || null,
    area: this.area || "",
    mpesaPhone: this.mpesaPhone || "",
    role: this.role,
    status: this.status,
    avatarUrl: this.avatarUrl || null,
    createdAt: this.createdAt
  };
};

export default mongoose.models.User || mongoose.model("User", userSchema);
