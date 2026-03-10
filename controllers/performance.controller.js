const mongoose = require("mongoose");
const Performance = require("../models/Performance");
const Team = require("../models/Team");
const { calculateRating } = require("../services/ratingService");

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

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

function toNonNegativeNumber(value) {
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) return null;
    if (n < 0) return null;
    return n;
}

exports.getPerformance = async (req, res, next) => {
    try {
        if (req.userRole !== "admin" && req.userRole !== "coach" && req.userRole !== "staff") {
            return res.status(403).json({ message: "Only admins, coaches, and staff can view performance" });
        }

        if (!mongoose.Types.ObjectId.isValid(req.academyId)) {
            return res.status(400).json({ message: "Invalid academyId" });
        }
        const academyObjectId = new mongoose.Types.ObjectId(req.academyId);

        const perfMatch = { academyId: academyObjectId };

        if (req.query.playerId) {
            const playerId = String(req.query.playerId);
            if (!mongoose.Types.ObjectId.isValid(playerId)) {
                return res.status(400).json({ message: "Invalid playerId" });
            }
            perfMatch.playerId = new mongoose.Types.ObjectId(playerId);
        }

        if (req.query.teamId) {
            const teamId = String(req.query.teamId);
            if (!mongoose.Types.ObjectId.isValid(teamId)) {
                return res.status(400).json({ message: "Invalid teamId" });
            }
            perfMatch.teamId = new mongoose.Types.ObjectId(teamId);
        }

        if (req.query.matchId) {
            const matchId = String(req.query.matchId);
            if (!mongoose.Types.ObjectId.isValid(matchId)) {
                return res.status(400).json({ message: "Invalid matchId" });
            }
            perfMatch.matchId = new mongoose.Types.ObjectId(matchId);
        }

        const from = parseDateParam(req.query.from);
        const to = parseDateParam(req.query.to);

        if (req.query.from !== undefined && !from) {
            return res.status(400).json({ message: "Invalid from" });
        }
        if (req.query.to !== undefined && !to) {
            return res.status(400).json({ message: "Invalid to" });
        }

        const pipeline = [
            { $match: perfMatch },
            {
                $lookup: {
                    from: "matches",
                    localField: "matchId",
                    foreignField: "_id",
                    as: "match"
                }
            },
            { $unwind: "$match" },
            { $match: { "match.academyId": academyObjectId } }
        ];

        if (from || to) {
            const matchDateFilter = {};
            if (from) {
                matchDateFilter.$gte = from.dateOnly ? from.date : from.date;
            }
            if (to) {
                if (to.dateOnly) {
                    matchDateFilter.$lt = startOfNextDayUTC(to.date);
                } else {
                    matchDateFilter.$lte = to.date;
                }
            }

            if (matchDateFilter.$gte && matchDateFilter.$lt && matchDateFilter.$gte >= matchDateFilter.$lt) {
                return res.status(400).json({ message: "from date must be before to date" });
            }
            if (matchDateFilter.$gte && matchDateFilter.$lte && matchDateFilter.$gte > matchDateFilter.$lte) {
                return res.status(400).json({ message: "from date must be before to date" });
            }

            pipeline.push({ $match: { "match.matchDate": matchDateFilter } });
        }

        pipeline.push({ $sort: { "match.matchDate": -1, _id: -1 } });
        pipeline.push({ $project: { match: 0 } });

        const pagingEnabled = req.query.limit !== undefined || req.query.offset !== undefined;

        let offset = 0;
        let limit = 50;
        if (pagingEnabled) {
            const offsetParsed = parseIntParam(req.query.offset);
            const limitParsed = parseIntParam(req.query.limit);

            if (req.query.offset !== undefined && offsetParsed === null) {
                return res.status(400).json({ message: "offset must be a non-negative integer" });
            }
            if (req.query.limit !== undefined && limitParsed === null) {
                return res.status(400).json({ message: "limit must be a positive integer" });
            }

            offset = offsetParsed === null ? 0 : offsetParsed;
            limit = limitParsed === null ? 50 : limitParsed;

            if (!Number.isInteger(offset) || offset < 0) {
                return res.status(400).json({ message: "offset must be a non-negative integer" });
            }
            if (!Number.isInteger(limit) || limit <= 0) {
                return res.status(400).json({ message: "limit must be a positive integer" });
            }
            limit = Math.min(limit, 200);
        }

        const facet = {
            performances: [],
            total: [{ $count: "value" }]
        };

        if (pagingEnabled) {
            facet.performances.push({ $skip: offset });
            facet.performances.push({ $limit: limit });
        }

        const agg = await Performance.aggregate([...pipeline, { $facet: facet }]);
        const out = agg && agg[0] ? agg[0] : { performances: [], total: [] };
        const total = out.total && out.total[0] ? out.total[0].value : 0;
        const performances = out.performances || [];

        return res.json({ total, count: performances.length, performances });
    } catch (err) {
        return next(err);
    }
};

exports.getPerformanceById = async (req, res, next) => {
    try {
        if (req.userRole !== "admin" && req.userRole !== "coach" && req.userRole !== "staff") {
            return res.status(403).json({ message: "Only admins, coaches, and staff can view performance" });
        }

        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "Performance id is required" });
        }
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid performance id" });
        }

        const performance = await Performance.findOne({ _id: id, academyId: req.academyId }).lean();
        if (!performance) {
            return res.status(404).json({ message: "Performance not found" });
        }

        return res.json(performance);
    } catch (err) {
        return next(err);
    }
};

exports.updatePerformance = async (req, res, next) => {
    try {
        const isAdmin = req.userRole === "admin";
        const isCoach = req.userRole === "coach";

        if (!isAdmin && !isCoach) {
            return res.status(403).json({ message: "Only admins and coaches can update performance" });
        }

        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "Performance id is required" });
        }
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid performance id" });
        }

        const performance = await Performance.findById(id).lean();
        if (!performance) {
            return res.status(404).json({ message: "Performance not found" });
        }

        if (String(performance.academyId) !== String(req.academyId)) {
            return res.status(403).json({ message: "Performance does not belong to your academy" });
        }

        if (isCoach) {
            const team = await Team.findById(performance.teamId).select("coachId academyId").lean();
            if (!team) {
                return res.status(404).json({ message: "Team not found" });
            }
            if (String(team.academyId) !== String(req.academyId)) {
                return res.status(403).json({ message: "Team does not belong to your academy" });
            }
            if (!team.coachId || String(team.coachId) !== String(req.userId)) {
                return res.status(403).json({ message: "Coach can only update performance for their own teams" });
            }
        }

        const allowedNumericFields = [
            "minutesPlayed",
            "goals",
            "assists",
            "passesCompleted",
            "passesAttempted",
            "keyPasses",
            "tacklesWon",
            "tacklesAttempted",
            "interceptions",
            "recoveries",
            "duelsWon",
            "duelsTotal",
            "shotsOnTarget",
            "shotsTotal",
            "dribblesSuccessful",
            "foulsCommitted",
            "yellowCards",
            "redCards"
        ];

        const update = {};

        if (Object.prototype.hasOwnProperty.call(req.body, "position")) {
            const position = String(req.body.position || "").trim().toUpperCase();
            const allowedPositions = ["GK", "DEF", "MID", "FWD"];
            if (!allowedPositions.includes(position)) {
                return res.status(400).json({ message: "position must be one of GK, DEF, MID, FWD" });
            }
            update.position = position;
        }

        for (const field of allowedNumericFields) {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                const value = toNonNegativeNumber(req.body[field]);
                if (value === null) {
                    return res.status(400).json({ message: `${field} must be a non-negative number` });
                }
                update[field] = value;
            }
        }

        if (Object.keys(update).length === 0) {
            return res.status(400).json({ message: "No valid fields to update" });
        }

        const updated = await Performance.findOneAndUpdate(
            { _id: id, academyId: req.academyId },
            update,
            { returnDocument: "after", runValidators: true }
        ).lean();

        if (!updated) {
            return res.status(404).json({ message: "Performance not found" });
        }

        const newRating = calculateRating(updated);

        const updatedWithRating = await Performance.findByIdAndUpdate(
            updated._id,
            { $set: { rating: newRating } },
            { returnDocument: "after", runValidators: true }
        ).lean();

        return res.json({ message: "Performance updated", performance: updatedWithRating });
    } catch (err) {
        return next(err);
    }
};
