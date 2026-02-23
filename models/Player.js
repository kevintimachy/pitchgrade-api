const mongoose = require("mongoose");

const playerSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true, trim: true },
    normalizedName: { type: String, trim: true, lowercase: true },
    position: { type: String, trim: true },
    jerseyNumber: { type: Number, min: 0 },
    dateOfBirth: Date,
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

playerSchema.pre("validate", function setNormalizedName(next) {
    if (this.name) {
        this.normalizedName = this.name.trim().toLowerCase().replace(/\s+/g, " ");
    }
    next();
});

playerSchema.index({ academyId: 1, name: 1 });
playerSchema.index({ academyId: 1, normalizedName: 1 });
playerSchema.index({ userId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("Player", playerSchema);
