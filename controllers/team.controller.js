const Team = require("../models/Team");

exports.createTeam = async (req, res, next) => {
    try {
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
