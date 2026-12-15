const mongoose = require("mongoose");
const Match = require("../models/Match");
const Team = require("../models/Team");

exports.createMatch = async (req, res, next) => {
    try {
        const { teamId, opponent, matchDate, competition, isHome } = req.body;

        if (!mongoose.Types.ObjectId.isValid(teamId)) {
            return res.status(400).json({ message: "Invalid teamId" });
        }

        const missing = [];
        if (typeof opponent !== "string" || !opponent.trim()) missing.push("opponent");
        if (!matchDate) missing.push("matchDate");
        if (typeof isHome !== "boolean" && isHome !== undefined) missing.push("isHome (must be boolean)");

        if (missing.length) {
            return res.status(400).json({
                message: "Missing required fields",
                missing
            });
        }

        if (Number.isNaN(new Date(matchDate).getTime())) {
            return res.status(400).json({ message: "Invalid matchDate" });
        }

        const team = await Team.findById(teamId);
        if (!team) {
            return res.status(404).json({ message: "Team not found" });
        }
        if (String(req.academyId) !== String(team.academyId)) {
            return res.status(403).json({ message: "Team does not belong to your academy" });
        }

        const userIsAdmin = req.userRole === "admin";
        const userIsCoach = (team.coachId && String(team.coachId) === String(req.userId));

        if (!userIsAdmin && !userIsCoach) {
            return res.status(403).json({ message: "Must be admin or team coach to create a match" });
        }

        const matchExists = await Match.findOne({
            teamId,
            opponent: opponent.trim(),
            matchDate: new Date(matchDate)
        }).lean();

        if (matchExists) {
            return res.status(409).json({ message: "A match with the same team, opponent and date already exists" });
        }

        const match = await Match.create({
            academyId: team.academyId,
            teamId: team._id,
            opponent: opponent.trim(),
            matchDate: new Date(matchDate),
            competition: competition ? competition.trim() : undefined,
            isHome: typeof isHome === "boolean" ? isHome : true,
            createdByUserId: req.userId
        });

        return res.status(201).json({
            message: "Match created",
            match
        });
    } catch (err) {
        return next(err);
    }
};

exports.getMatches = async (req, res, next) => {
    try {
        const filters = { academyId: req.academyId };

        if (req.query.teamId) {
            if (!mongoose.Types.ObjectId.isValid(req.query.teamId)) {
                return res.status(400).json({ message: "Invalid teamId" });
            }
            filters.teamId = req.query.teamId;
        }
        if (req.query.opponent) {
            filters.opponent = {
                $regex: req.query.opponent.trim(),
                $options: "i"
            };
        }
        if (req.query.fromDate || req.query.toDate) {
            filters.matchDate = {};
            if (req.query.fromDate) {
                const from = new Date(req.query.fromDate);
                if (isNaN(from.getTime())) {
                    return res.status(400).json({ message: "Invalid fromDate" });
                }
                filters.matchDate.$gte = from;
            }
            if (req.query.toDate) {
                const to = new Date(req.query.toDate);
                if (isNaN(to.getTime())) {
                    return res.status(400).json({ message: "Invalid toDate" });
                }
                filters.matchDate.$lte = to;
            }
        }

        const matches = await Match.find(filters).sort({ matchDate: -1 }).lean();

        return res.json({
            count: matches.length,
            matches
        });
    } catch (err) {
        return next(err);
    }
};

exports.getMatchById = async (req, res, next) => {
    try {
        const { id: matchId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(matchId)) {
            return res.status(400).json({ message: "Invalid match id" });
        }
        const match = await Match.findById(matchId).lean();
        if (!match) {
            return res.status(404).json({ message: "Match not found" });
        }

        if (String(req.academyId) !== String(match.academyId)) {
            return res.status(403).json({ message: "Match does not belong to your academy" });
        }
        return res.json(match);
    } catch (err) {
        return next(err);
    }
};

exports.updateMatch = async (req, res, next) => {
    try {
        const { id: matchId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(matchId)) {
            return res.status(400).json({ message: "Invalid match id" });
        }
        const match = await Match.findById(matchId);
        if (!match) {
            return res.status(404).json({ message: "Match not found" });
        }

        if (String(req.academyId) !== String(match.academyId)) {
            return res.status(403).json({ message: "Match does not belong to your academy" });
        }

        const team = await Team.findById(match.teamId).lean();
        if (!team) {
            return res.status(404).json({ message: "Team not found for this match" });
        }
        const userIsAdmin = req.userRole === "admin";
        const userIsCoach = team.coachId && String(team.coachId) === String(req.userId);

        if (!userIsAdmin && !userIsCoach) {
            return res.status(403).json({ message: "Must be admin or team coach to update a match" });
        }

        const updatableFields = ["opponent", "matchDate", "competition", "isHome"];
        const updates = {};
        updatableFields.forEach(field => {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                updates[field] = req.body[field];
            }
        });

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ message: "No valid fields to update" });
        }

        const updatedMatch = await Match.findByIdAndUpdate(matchId, updates, {
            returnDocument: 'after',
            runValidators: true
        }).lean();

        return res.json({ message: "Match updated", match: updatedMatch });


    } catch (err) {
        next(err);
    }
};

// exports.deleteMatch = async (req, res, next) => { };
