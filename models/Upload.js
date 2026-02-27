const mongoose = require("mongoose");
const { required } = require("zod/mini");

const uploadErrorSchema = new mongoose.Schema({
    rowNumber: Number,
    message: { type: String, required: true },
    code: String
}, { _id: false });

const uploadSchema = new mongoose.Schema({
    academyId: { type: mongoose.Schema.Types.ObjectId, ref: "Academy", required: true },
    uploadedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    teamId: { type: mongoose.Schema.Types.ObjectId, ref: "Team", required: true },
    matchId: { type: mongoose.Schema.Types.ObjectId, ref: "Match", required: true },
    fileName: { type: String, required: true, trim: true },
    originalName: { type: String, required: true, trim: true },
    mimeType: { type: String, trim: true },
    sizeBytes: { type: Number, min: 0 },
    storagePath: { type: String, required: true, trim: true },
    status: { type: String, enum: ["received", "processing", "processed", "failed"], default: "processing" },
    startedAt: Date,
    completedAt: Date,
    totalRows: { type: Number, min: 0, default: 0 },
    successRows: { type: Number, min: 0, default: 0 },
    failedRows: { type: Number, min: 0, default: 0 },
    processingErrors: [uploadErrorSchema],
    errorSummary: { type: String, trim: true }
}, { timestamps: true });

uploadSchema.index({ academyId: 1, createdAt: -1 });
uploadSchema.index({ academyId: 1, status: 1, createdAt: -1 });
uploadSchema.index({ academyId: 1, uploadedByUserId: 1, createdAt: -1 });

module.exports = mongoose.model("Upload", uploadSchema);
