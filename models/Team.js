const mongoose = require("mongoose");

const teamSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    coachId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    name: { type: String, required: true, trim: true },
    ageGroup: { type: String, required: true, trim: true },
    competitionCategory: { type: String, required: true, enum: ["male", "female"] },
    league: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    archivedAt: { type: Date, default: null }
}, { timestamps: true });

teamSchema.index({ academyId: 1, name: 1 }, { unique: true });
teamSchema.index({ academyId: 1, isActive: 1 });
teamSchema.index({ academyId: 1, createdAt: -1 });

module.exports = mongoose.model("Team", teamSchema);
