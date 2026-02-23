const mongoose = require("mongoose");

const performanceSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    playerId: { type: mongoose.Schema.Types.ObjectId, ref: "Player", required: true },
    matchId: { type: mongoose.Schema.Types.ObjectId, ref: "Match", required: true },
    uploadId: { type: mongoose.Schema.Types.ObjectId, ref: "Upload", default: null },
    matchDate: Date,
    minutesPlayed: { type: Number, min: 0, default: 0 },
    goals: { type: Number, min: 0, default: 0 },
    assists: { type: Number, min: 0, default: 0 },
    passesCompleted: { type: Number, min: 0, default: 0 },
    tacklesWon: { type: Number, min: 0, default: 0 },
    rating: { type: Number, min: 0, max: 10 }
}, { timestamps: true });

performanceSchema.index({ academyId: 1, playerId: 1, matchId: 1 }, { unique: true });
performanceSchema.index({ academyId: 1, teamId: 1, matchDate: -1 });
performanceSchema.index({ academyId: 1, playerId: 1, matchDate: -1 });
performanceSchema.index({ academyId: 1, rating: -1 });

module.exports = mongoose.model("Performance", performanceSchema);
