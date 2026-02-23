const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    passwordHash: { type: String },
    firstName: { type: String, trim: true },
    lastName: { type: String, trim: true },
    role: { type: String, enum: ["admin", "coach", "staff", "player"], required: true },
    status: { type: String, enum: ["active", "invited", "disabled"], default: "active" },
    playerId: { type: mongoose.Schema.Types.ObjectId, ref: "Player", default: null },
    canUploadCsv: { type: Boolean, default: false },
    invitedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    invitedAt: Date,
    inviteAcceptedAt: Date,
    lastLoginAt: Date
}, { timestamps: true });

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ academyId: 1, role: 1 });
userSchema.index({ academyId: 1, status: 1 });
userSchema.index({ academyId: 1, canUploadCsv: 1, role: 1 });
userSchema.index({ playerId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("User", userSchema);
