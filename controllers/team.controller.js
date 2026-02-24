const Team = require("../models/Team");

exports.createTeam = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can create teams" });
        }

        const { name, ageGroup, competitionCategory, league, season, isActive } = req.body;

        const missing = [];
        if (!name) missing.push("name");
        if (!ageGroup) missing.push("ageGroup");
        if (!competitionCategory) missing.push("competitionCategory");
        if (!league) missing.push("league");
        if (!season) missing.push("season");

        if (missing.length) {
            return res.status(400).json({
                message: "Missing required fields",
                missing
            });
        }

        const team = await Team.create({
            academyId: req.academyId,
            name,
            ageGroup,
            competitionCategory,
            league,
            season,
            isActive: typeof isActive === "boolean" ? isActive : true,
            createdByUserId: req.userId
        });

        return res.status(201).json({
            message: "Team created",
            team
        });
    } catch (err) {
        if (err?.code === 11000) {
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
        if (req.query.season) filters.season = req.query.season;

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

        const update = {};
        const fields = ["name", "ageGroup", "competitionCategory", "league", "season", "isActive", "archivedAt"];
        for (const field of fields) {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                update[field] = req.body[field];
            }
        }

        if (Object.keys(update).length === 0) {
            return res.status(400).json({ message: "No valid fields to update" });
        }

        const team = await Team.findOneAndUpdate(
            { _id: id, academyId: req.academyId },
            update,
            { new: true, runValidators: true }
        ).lean();

        if (!team) {
            return res.status(404).json({ message: "Team not found" });
        }

        return res.json({ message: "Team updated", team });
    } catch (err) {
        if (err?.code === 11000) {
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
