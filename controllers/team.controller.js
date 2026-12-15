const mongoose = require("mongoose");
const Team = require("../models/Team");
const User = require("../models/User");
const { resolveCoachId } = require("../utils/validateCoach");
const { getTeamLeaderboard, LEADERBOARD_SORTS } = require("../services/statsService");
const { buildDateRange, parsePaging, parseIntParam } = require("../utils/queryParams");

exports.createTeam = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can create teams" });
        }

        const { name, ageGroup, competitionCategory, league, isActive, coachId } = req.body;



        const { coachId: resolvedCoachId, error } = await resolveCoachId(coachId, req.academyId);
        if (error) {
            return res.status(error.status).json({ message: error.message });
        }

        const team = await Team.create({
            academyId: req.academyId,
            name,
            ageGroup,
            competitionCategory,
            league,
            isActive: typeof isActive === "boolean" ? isActive : true,
            createdByUserId: req.userId,
            ...(resolvedCoachId !== undefined ? { coachId: resolvedCoachId } : {})
        });

        return res.status(201).json({
            message: "Team created",
            team
        });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(409).json({
                message: "A team with this name already exists in this academy"
            });
        }
        return next(err);
    }
};

exports.getTeams = async (req, res, next) => {
    try {
        const filters = { academyId: req.academyId, archivedAt: null };

        if (req.query.isActive === "true") filters.isActive = true;
        if (req.query.isActive === "false") filters.isActive = false;
        if (req.query.competitionCategory) filters.competitionCategory = req.query.competitionCategory;
        if (req.query.ageGroup) filters.ageGroup = req.query.ageGroup;

        const teams = await Team.find(filters).sort({ createdAt: -1 }).lean();

        return res.json({
            count: teams.length,
            teams
        });
    } catch (err) {
        return next(err);
    }
};

exports.getTeamById = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "Team id is required" });
        }
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid team id" });
        }

        const team = await Team.findOne({ _id: id, academyId: req.academyId }).lean();

        if (!team) {
            return res.status(404).json({ message: "Team not found" });
        }

        return res.json(team);
    } catch (err) {
        return next(err);
    }
};

exports.updateTeam = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can update teams" });
        }

        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "Team id is required" });
        }
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid team id" });
        }

        const update = {};
        const fields = ["name", "ageGroup", "competitionCategory", "league", "isActive", "archivedAt"];
        for (const field of fields) {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                update[field] = req.body[field];
            }
        }

        if (Object.prototype.hasOwnProperty.call(req.body, "coachId")) {
            const { coachId: resolvedCoachId, error } = await resolveCoachId(req.body.coachId, req.academyId);
            if (error) {
                return res.status(error.status).json({ message: error.message });
            }
            update.coachId = resolvedCoachId;
        }

        if (Object.keys(update).length === 0) {
            return res.status(400).json({ message: "No valid fields to update" });
        }

        const team = await Team.findOneAndUpdate(
            { _id: id, academyId: req.academyId },
            update,
            { returnDocument: 'after', runValidators: true }
        ).lean();

        if (!team) {
            return res.status(404).json({ message: "Team not found" });
        }

        return res.json({ message: "Team updated", team });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(409).json({
                message: "A team with this name already exists in this academy"
            });
        }
        return next(err);
    }
};

exports.deleteTeam = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can delete teams" });
        }

        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "Team id is required" });
        }

        const archived = await Team.findOneAndUpdate(
            { _id: id, academyId: req.academyId, archivedAt: null },
            { archivedAt: new Date(), isActive: false },
            { returnDocument: 'after' }
        ).lean();

        if (!archived) {
            return res.status(404).json({ message: "Team not found or already archived" });
        }

        return res.json({ message: "Team archived", teamId: archived._id });
    } catch (err) {
        return next(err);
    }
};


exports.getTeamLeaderboard = async (req, res, next) => {
    try {
        if (!["admin", "coach", "staff"].includes(req.userRole)) {
            return res.status(403).json({ message: "Only admins, coaches, and staff can view team stats" });
        }

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid team id" });
        }

        const sortBy = req.query.sortBy || "averageRating";
        if (!LEADERBOARD_SORTS[sortBy]) {
            return res.status(400).json({
                message: `sortBy must be one of ${Object.keys(LEADERBOARD_SORTS).join(", ")}`
            });
        }

        const minMatchesRaw = req.query.minMatches;
        const minMatches = minMatchesRaw === undefined ? 1 : parseIntParam(minMatchesRaw);
        if (minMatches === null || minMatches < 1) {
            return res.status(400).json({ message: "minMatches must be a positive integer" });
        }

        const paging = parsePaging({ limit: req.query.limit }, { defaultLimit: 10, maxLimit: 100 });
        if (paging.error) return res.status(400).json({ message: paging.error });

        const { filter: dateFilter, error: dateError } = buildDateRange(req.query.from, req.query.to);
        if (dateError) return res.status(400).json({ message: dateError });

        const team = await Team.findOne({ _id: id, academyId: req.academyId })
            .select("name ageGroup")
            .lean();
        if (!team) {
            return res.status(404).json({ message: "Team not found" });
        }

        const players = await getTeamLeaderboard({
            academyObjectId: new mongoose.Types.ObjectId(req.academyId),
            teamId: team._id,
            dateFilter,
            sortBy,
            minMatches,
            limit: paging.limit
        });

        return res.json({ team, sortBy, minMatches, count: players.length, players });
    } catch (err) {
        return next(err);
    }
};
