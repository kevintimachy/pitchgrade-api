const mongoose = require("mongoose");

const matchSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    opponent: { type: String, required: true, trim: true },
    matchDate: { type: Date, required: true },
    competition: { type: String, trim: true },
    venue: { type: String, trim: true },
    isHome: { type: Boolean, default: true },
    status: { type: String, enum: ["scheduled", "completed", "cancelled"], default: "completed" },
    uploadId: { type: mongoose.Schema.Types.ObjectId, ref: "Upload", default: null },
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
}, { timestamps: true });

matchSchema.index({ academyId: 1, teamId: 1, matchDate: -1 });
matchSchema.index({ academyId: 1, matchDate: -1 });
matchSchema.index({ academyId: 1, opponent: 1, matchDate: -1 });

module.exports = mongoose.model("Match", matchSchema);
