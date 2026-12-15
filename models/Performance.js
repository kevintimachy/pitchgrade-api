const mongoose = require("mongoose");

const performanceSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    playerId: { type: mongoose.Schema.Types.ObjectId, ref: "Player", required: true },
    matchId: { type: mongoose.Schema.Types.ObjectId, ref: "Match", required: true },
    uploadId: { type: mongoose.Schema.Types.ObjectId, ref: "Upload", required: true },
    position: {
        type: String, required: true, trim: true, enum: ["GK", "DEF", "MID", "FWD"]
    },
    // Core Stats
    minutesPlayed: { type: Number, min: 0, default: 0 },
    goals: { type: Number, min: 0, default: 0 },
    assists: { type: Number, min: 0, default: 0 },

    // Passing (Calculation: passesCompleted / passesAttempted)
    passesCompleted: { type: Number, min: 0, default: 0 },
    passesAttempted: { type: Number, min: 0, default: 0 },
    keyPasses: { type: Number, min: 0, default: 0 }, // Passes leading to a shot

    // Defensive (Calculation: tacklesWon / tacklesAttempted)
    tacklesWon: { type: Number, min: 0, default: 0 },
    tacklesAttempted: { type: Number, min: 0, default: 0 },
    interceptions: { type: Number, min: 0, default: 0 },
    recoveries: { type: Number, min: 0, default: 0 }, // Winning back loose balls

    // Physicality (Calculation: duelsWon / duelsTotal)
    duelsWon: { type: Number, min: 0, default: 0 },
    duelsTotal: { type: Number, min: 0, default: 0 },

    // Attack
    shotsOnTarget: { type: Number, min: 0, default: 0 },
    shotsTotal: { type: Number, min: 0, default: 0 },
    dribblesSuccessful: { type: Number, min: 0, default: 0 },

    // Discipline
    foulsCommitted: { type: Number, min: 0, default: 0 },
    yellowCards: { type: Number, min: 0, default: 0 },
    redCards: { type: Number, min: 0, default: 0 },

    // Final Output
    // null = did not play (0 minutes); see services/ratingService.js
    rating: { type: Number, min: 0, max: 10, default: null }
}, { timestamps: true });

performanceSchema.index({ academyId: 1, playerId: 1, matchId: 1 }, { unique: true });
performanceSchema.index({ academyId: 1, teamId: 1, matchId: 1 });
performanceSchema.index({ academyId: 1, matchId: 1 });
performanceSchema.index({ academyId: 1, rating: -1 });

module.exports = mongoose.model("Performance", performanceSchema);
