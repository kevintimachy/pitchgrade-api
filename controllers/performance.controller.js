const mongoose = require("mongoose");
const Performance = require("../models/Performance");
const Team = require("../models/Team");
const { calculateRating, calculateRatingBreakdown } = require("../services/ratingService");
const {
    lookupMatchStages,
    enrichStages,
    findEnrichedPerformance
} = require("../services/statsService");
const { buildDateRange, parsePaging, parseObjectIdParam } = require("../utils/queryParams");

const READ_ROLES = ["admin", "coach", "staff"];

function toNonNegativeNumber(value) {
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) return null;
    if (n < 0) return null;
    return n;
}

exports.getPerformance = async (req, res, next) => {
    try {
        if (!READ_ROLES.includes(req.userRole)) {
            return res.status(403).json({ message: "Only admins, coaches, and staff can view performance" });
        }

        if (!mongoose.Types.ObjectId.isValid(req.academyId)) {
            return res.status(400).json({ message: "Invalid academyId" });
        }
        const academyObjectId = new mongoose.Types.ObjectId(req.academyId);

        const perfMatch = { academyId: academyObjectId };
        for (const key of ["playerId", "teamId", "matchId"]) {
            const { id, error } = parseObjectIdParam(req.query[key], key);
            if (error) return res.status(400).json({ message: error });
            if (id) perfMatch[key] = id;
        }

        const { filter: dateFilter, error: dateError } = buildDateRange(req.query.from, req.query.to);
        if (dateError) return res.status(400).json({ message: dateError });

        // Paging is opt-in: without limit/offset every match is returned.
        const pagingEnabled = req.query.limit !== undefined || req.query.offset !== undefined;
        let paging = null;
        if (pagingEnabled) {
            paging = parsePaging(req.query);
            if (paging.error) return res.status(400).json({ message: paging.error });
        }

        const pipeline = [
            { $match: perfMatch },
            ...lookupMatchStages(academyObjectId)
        ];
        if (dateFilter) pipeline.push({ $match: { "match.matchDate": dateFilter } });
        pipeline.push({ $sort: { "match.matchDate": -1, _id: -1 } });

        const pageStages = paging ? [{ $skip: paging.offset }, { $limit: paging.limit }] : [];

        const [out] = await Performance.aggregate([
            ...pipeline,
            {
                $facet: {
                    performances: [...pageStages, ...enrichStages],
                    total: [{ $count: "value" }]
                }
            }
        ]);

        const total = out.total[0] ? out.total[0].value : 0;
        const performances = out.performances;

        return res.json({ total, count: performances.length, performances });
    } catch (err) {
        return next(err);
    }
};

exports.getPerformanceById = async (req, res, next) => {
    try {
        if (!READ_ROLES.includes(req.userRole)) {
            return res.status(403).json({ message: "Only admins, coaches, and staff can view performance" });
        }

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid performance id" });
        }

        const performance = await findEnrichedPerformance(
            new mongoose.Types.ObjectId(id),
            new mongoose.Types.ObjectId(req.academyId)
        );
        if (!performance) {
            return res.status(404).json({ message: "Performance not found" });
        }

        return res.json({ ...performance, ratingBreakdown: calculateRatingBreakdown(performance) });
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

        await Performance.updateOne({ _id: updated._id }, { $set: { rating: newRating } });

        const performanceOut = await findEnrichedPerformance(
            updated._id,
            new mongoose.Types.ObjectId(req.academyId)
        );

        return res.json({
            message: "Performance updated",
            performance: { ...performanceOut, ratingBreakdown: calculateRatingBreakdown(performanceOut) }
        });
    } catch (err) {
        return next(err);
    }
};
