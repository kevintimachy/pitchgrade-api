const mongoose = require("mongoose");
const Player = require("../models/Player");
const { getPlayerSummary } = require("../services/statsService");
const { buildDateRange, parsePaging, parseObjectIdParam } = require("../utils/queryParams");

function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

        const { filter: dobFilter, error: dobError } = buildDateRange(
            req.query.dobFrom,
            req.query.dobTo,
            { fromName: "dobFrom", toName: "dobTo" }
        );
        if (dobError) return res.status(400).json({ message: dobError });
        if (dobFilter) filters.dateOfBirth = dobFilter;

        const paging = parsePaging(req.query);
        if (paging.error) return res.status(400).json({ message: paging.error });

        const [total, players] = await Promise.all([
            Player.countDocuments(filters),
            Player.find(filters)
                .sort({ name: 1, _id: 1 })
                .skip(paging.offset)
                .limit(paging.limit)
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

exports.getPlayerSummary = async (req, res, next) => {
    try {
        if (!["admin", "coach", "staff"].includes(req.userRole)) {
            return res.status(403).json({ message: "Only admins, coaches, and staff can view player stats" });
        }

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid player id" });
        }

        const { id: teamId, error: teamError } = parseObjectIdParam(req.query.teamId, "teamId");
        if (teamError) return res.status(400).json({ message: teamError });

        const { filter: dateFilter, error: dateError } = buildDateRange(req.query.from, req.query.to);
        if (dateError) return res.status(400).json({ message: dateError });

        const recent = parsePaging({ limit: req.query.recent }, { defaultLimit: 5, maxLimit: 20 });
        if (recent.error) return res.status(400).json({ message: "recent must be a positive integer" });

        const player = await Player.findOne({ _id: id, academyId: req.academyId })
            .select("name dateOfBirth isActive")
            .lean();
        if (!player) {
            return res.status(404).json({ message: "Player not found" });
        }

        const summary = await getPlayerSummary({
            academyObjectId: new mongoose.Types.ObjectId(req.academyId),
            playerId: player._id,
            teamId,
            dateFilter,
            recentCount: recent.limit
        });

        return res.json({ player, ...summary });
    } catch (err) {
        return next(err);
    }
};
