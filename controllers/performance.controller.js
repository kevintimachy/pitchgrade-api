const mongoose = require("mongoose");
const Performance = require("../models/Performance");

exports.getPerformance = async (req, res, next) => {
    try {
        const filters = { academyId: req.academyId };

        if (req.query.playerId) {
            if (!mongoose.Types.ObjectId.isValid(req.query.playerId)) {
                return res.status(400).json({ message: "Invalid playerId" });
            }
            filters.playerId = req.query.playerId;
        }

        if (req.query.teamId) {
            if (!mongoose.Types.ObjectId.isValid(req.query.teamId)) {
                return res.status(400).json({ message: "Invalid teamId" });
            }
            filters.teamId = req.query.teamId;
        }

        if (req.query.matchId) {
            if (!mongoose.Types.ObjectId.isValid(req.query.matchId)) {
                return res.status(400).json({ message: "Invalid matchId" });
            }
            filters.matchId = req.query.matchId;
        }

        if (req.query.from || req.query.to) {
            filters.matchDate = {};
            if (req.query.from) filters.matchDate.$gte = new Date(req.query.from);
            if (req.query.to) filters.matchDate.$lte = new Date(req.query.to);
        }

        const performances = await Performance.find(filters).sort({ matchDate: -1 }).lean();

        return res.json({ count: performances.length, performances });
    } catch (err) {
        return next(err);
    }
};
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Academy = require("../models/Academy");
const User = require("../models/User");