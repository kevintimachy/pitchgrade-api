const mongoose = require("mongoose");

const playerSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: undefined },
    name: { type: String, required: true, trim: true },
    normalizedName: { type: String, trim: true, lowercase: true },
    dateOfBirth: { type: Date, required: true },
    isActive: { type: Boolean, default: true }
}, { timestamps: true });

playerSchema.pre("validate", async function () {
    if (this.name) {
        this.normalizedName = this.name.trim().toLowerCase().replace(/\s+/g, " ");
    }
});

playerSchema.index({ academyId: 1, name: 1 });
playerSchema.index({ academyId: 1, normalizedName: 1 });
playerSchema.index({ userId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("Player", playerSchema);
