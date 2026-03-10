const mongoose = require("mongoose");
const Player = require("../models/Player");

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseDateParam(rawValue) {
    if (rawValue === undefined || rawValue === null) return null;
    const value = String(rawValue).trim();
    if (!value) return null;

    if (DATE_ONLY_RE.test(value)) {
        const [year, month, day] = value.split("-").map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (Number.isNaN(date.getTime())) return null;
        return { date, dateOnly: true };
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return { date, dateOnly: false };
}

function startOfNextDayUTC(dateAtStartOfDayUtc) {
    return new Date(dateAtStartOfDayUtc.getTime() + 24 * 60 * 60 * 1000);
}

function parseIntParam(rawValue) {
    if (rawValue === undefined || rawValue === null) return null;
    const value = String(rawValue).trim();
    if (!value) return null;
    if (!/^\d+$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
}

exports.getPlayers = async (req, res, next) => {
    try {
        if (req.userRole !== "admin" && req.userRole !== "coach") {
            return res.status(403).json({ message: "Only admins and coaches can view players" });
        }

        const filters = { academyId: req.academyId };

        if (req.query.q) {
            const q = String(req.query.q).trim();
            if (q) {
                filters.name = { $regex: escapeRegex(q), $options: "i" };
            }
        }

        if (req.query.isActive === "true") filters.isActive = true;
        if (req.query.isActive === "false") filters.isActive = false;

        if (req.query.userId) {
            const userId = String(req.query.userId);
            if (!mongoose.Types.ObjectId.isValid(userId)) {
                return res.status(400).json({ message: "Invalid userId" });
            }
            filters.userId = userId;
        } else if (req.query.hasUser === "true") {
            filters.userId = { $exists: true, $ne: null };
        } else if (req.query.hasUser === "false") {
            filters.userId = { $exists: false };
        }

        const dobFrom = parseDateParam(req.query.dobFrom);
        const dobTo = parseDateParam(req.query.dobTo);

        if (req.query.dobFrom !== undefined && !dobFrom) {
            return res.status(400).json({ message: "Invalid dobFrom" });
        }
        if (req.query.dobTo !== undefined && !dobTo) {
            return res.status(400).json({ message: "Invalid dobTo" });
        }

        if (dobFrom || dobTo) {
            filters.dateOfBirth = {};
            if (dobFrom) {
                filters.dateOfBirth.$gte = dobFrom.date;
            }
            if (dobTo) {
                if (dobTo.dateOnly) {
                    filters.dateOfBirth.$lt = startOfNextDayUTC(dobTo.date);
                } else {
                    filters.dateOfBirth.$lte = dobTo.date;
                }
            }

            if (filters.dateOfBirth.$gte && filters.dateOfBirth.$lt && filters.dateOfBirth.$gte >= filters.dateOfBirth.$lt) {
                return res.status(400).json({ message: "dobFrom must be before dobTo" });
            }
            if (filters.dateOfBirth.$gte && filters.dateOfBirth.$lte && filters.dateOfBirth.$gte > filters.dateOfBirth.$lte) {
                return res.status(400).json({ message: "dobFrom must be before dobTo" });
            }
        }

        const limitParsed = parseIntParam(req.query.limit);
        const offsetParsed = parseIntParam(req.query.offset);

        const limit = limitParsed === null ? 50 : limitParsed;
        const offset = offsetParsed === null ? 0 : offsetParsed;

        if (!Number.isInteger(limit) || limit <= 0) {
            return res.status(400).json({ message: "limit must be a positive integer" });
        }
        if (!Number.isInteger(offset) || offset < 0) {
            return res.status(400).json({ message: "offset must be a non-negative integer" });
        }

        const cappedLimit = Math.min(limit, 200);

        const [total, players] = await Promise.all([
            Player.countDocuments(filters),
            Player.find(filters)
                .sort({ name: 1, _id: 1 })
                .skip(offset)
                .limit(cappedLimit)
                .lean()
        ]);

        return res.json({ total, count: players.length, players });
    } catch (err) {
        return next(err);
    }
};

exports.getPlayerById = async (req, res, next) => {
    try {
        if (req.userRole !== "admin" && req.userRole !== "coach") {
            return res.status(403).json({ message: "Only admins and coaches can view players" });
        }

        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "Player id is required" });
        }
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid player id" });
        }

        const player = await Player.findOne({ _id: id, academyId: req.academyId }).lean();
        if (!player) {
            return res.status(404).json({ message: "Player not found" });
        }

        return res.json(player);
    } catch (err) {
        return next(err);
    }
};
