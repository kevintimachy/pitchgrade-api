const mongoose = require("mongoose");
const Team = require("../models/Team");
const User = require("../models/User");

const resolveCoachId = async (coachId) => {
    if (coachId === undefined) return { coachId: undefined };
    if (coachId === null || coachId === "") return { coachId: null };

    if (!mongoose.Types.ObjectId.isValid(coachId)) {
        return {
            error: {
                status: 400,
                message: "Invalid coachId"
            }
        };
    }

    const coach = await User.findOne({ _id: coachId, role: "coach" })
        .select("_id")
        .lean();

    if (!coach) {
        return {
            error: {
                status: 400,
                message: "coachId must belong to a coach user"
            }
        };
    }

    return { coachId: coach._id };
};

exports.createTeam = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can create teams" });
        }

        const { name, ageGroup, competitionCategory, league, isActive, coachId } = req.body;

        const missing = [];
        if (!name) missing.push("name");
        if (!ageGroup) missing.push("ageGroup");
        if (!competitionCategory) missing.push("competitionCategory");
        if (!league) missing.push("league");

        if (missing.length) {
            return res.status(400).json({
                message: "Missing required fields",
                missing
            });
        }

        const { coachId: resolvedCoachId, error } = await resolveCoachId(coachId);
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
            const { coachId: resolvedCoachId, error } = await resolveCoachId(req.body.coachId);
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
            { returnDocument: "after", runValidators: true }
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
            { new: true }
        ).lean();

        if (!archived) {
            return res.status(404).json({ message: "Team not found or already archived" });
        }

        return res.json({ message: "Team archived", teamId: archived._id });
    } catch (err) {
        return next(err);
    }
};
