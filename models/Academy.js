const mongoose = require("mongoose");

const academySchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    deletedAt: { type: Date, default: null }
}, { timestamps: true });

academySchema.index({ slug: 1 }, { unique: true });
academySchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("Academy", academySchema);
