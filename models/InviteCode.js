const mongoose = require("mongoose");

const inviteCodeSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    role: { type: String, enum: ["coach", "staff"], required: true },
    invitedEmail: { type: String, required: true, trim: true, lowercase: true },
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    maxUses: { type: Number, min: 1, default: 1 },
    usedCount: { type: Number, min: 0, default: 0 },
    isActive: { type: Boolean, default: true },
    expiresAt: { type: Date, required: true }
}, { timestamps: true });

inviteCodeSchema.index(
    { code: 1, isActive: 1 },
    { unique: true, partialFilterExpression: { isActive: true } }
);
inviteCodeSchema.index({ academyId: 1, isActive: 1, expiresAt: 1 });
inviteCodeSchema.index({ academyId: 1, invitedEmail: 1, isActive: 1 });

module.exports = mongoose.model("InviteCode", inviteCodeSchema);
