const Performance = require("../models/Performance");

const STAT_FIELDS = [
    "minutesPlayed", "goals", "assists", "passesCompleted", "passesAttempted", "keyPasses",
    "tacklesWon", "tacklesAttempted", "interceptions", "recoveries", "duelsWon", "duelsTotal",
    "shotsOnTarget", "shotsTotal", "dribblesSuccessful", "foulsCommitted", "yellowCards", "redCards"
];

const PER90_FIELDS = [
    "goals", "assists", "keyPasses", "shotsTotal", "dribblesSuccessful",
    "tacklesWon", "interceptions", "recoveries"
];

const LEADERBOARD_SORTS = {
    averageRating: "averageRating",
    goals: "goals",
    assists: "assists",
    matchesPlayed: "matchesPlayed",
    minutesPlayed: "minutesPlayed"
};

// ---------- Shared aggregation stages ----------

// Joins the match onto each performance as `match` (full document).
const lookupMatchStages = (academyObjectId) => [
    { $lookup: { from: "matches", localField: "matchId", foreignField: "_id", as: "match" } },
    { $unwind: "$match" },
    { $match: { "match.academyId": academyObjectId } }
];

// Adds display info so a UI doesn't need extra requests:
// player { _id, name }, team { _id, name, ageGroup }, match { _id, opponent, matchDate, isHome, competition }.
// Expects `match` to already be joined (see lookupMatchStages).
const enrichStages = [
    { $lookup: { from: "players", localField: "playerId", foreignField: "_id", as: "player" } },
    { $unwind: { path: "$player", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "teams", localField: "teamId", foreignField: "_id", as: "team" } },
    { $unwind: { path: "$team", preserveNullAndEmptyArrays: true } },
    {
        $addFields: {
            player: { _id: "$player._id", name: "$player.name" },
            team: { _id: "$team._id", name: "$team.name", ageGroup: "$team.ageGroup" },
            match: {
                _id: "$match._id",
                opponent: "$match.opponent",
                matchDate: "$match.matchDate",
                isHome: "$match.isHome",
                competition: "$match.competition"
            }
        }
    }
];

async function findEnrichedPerformance(performanceId, academyObjectId) {
    const [doc] = await Performance.aggregate([
        { $match: { _id: performanceId, academyId: academyObjectId } },
        ...lookupMatchStages(academyObjectId),
        ...enrichStages
    ]);
    return doc || null;
}

// ---------- Helpers ----------

const round = (value, places = 2) =>
    value === null || value === undefined ? null : Number(value.toFixed(places));

const rate = (won, total) => (total > 0 ? round(won / total, 3) : null);

function sumStage() {
    const sums = {};
    for (const field of STAT_FIELDS) sums[field] = { $sum: `$${field}` };
    return sums;
}

// ---------- Player summary ----------

/**
 * Season/career summary for one player.
 * Options: teamId (ObjectId), dateFilter (range on match.matchDate), recentCount.
 */
async function getPlayerSummary({ academyObjectId, playerId, teamId, dateFilter, recentCount = 5 }) {
    // Appearances with 0 minutes are unrated and excluded from stats.
    const match = { academyId: academyObjectId, playerId, minutesPlayed: { $gt: 0 } };
    if (teamId) match.teamId = teamId;

    const pipeline = [
        { $match: match },
        ...lookupMatchStages(academyObjectId)
    ];
    if (dateFilter) pipeline.push({ $match: { "match.matchDate": dateFilter } });
    pipeline.push({ $sort: { "match.matchDate": -1, _id: -1 } });
    pipeline.push({
        $facet: {
            totals: [{
                $group: {
                    _id: null,
                    matchesPlayed: { $sum: 1 },
                    averageRating: { $avg: "$rating" },
                    bestRating: { $max: "$rating" },
                    worstRating: { $min: "$rating" },
                    ...sumStage()
                }
            }],
            positions: [
                { $group: { _id: "$position", count: { $sum: 1 } } },
                { $sort: { count: -1, _id: 1 } }
            ],
            recentForm: [
                { $limit: recentCount },
                {
                    $project: {
                        _id: 1,
                        matchId: 1,
                        teamId: 1,
                        position: 1,
                        rating: 1,
                        minutesPlayed: 1,
                        goals: 1,
                        assists: 1,
                        match: {
                            opponent: "$match.opponent",
                            matchDate: "$match.matchDate",
                            isHome: "$match.isHome"
                        }
                    }
                }
            ]
        }
    });

    const [result] = await Performance.aggregate(pipeline);
    const totalsRow = result.totals[0];

    if (!totalsRow) {
        return {
            matchesPlayed: 0,
            minutesPlayed: 0,
            rating: { average: null, best: null, worst: null },
            totals: {},
            per90: {},
            rates: { passAccuracy: null, tackleSuccess: null, duelSuccess: null, shotAccuracy: null },
            positions: [],
            recentForm: []
        };
    }

    const { _id, matchesPlayed, averageRating, bestRating, worstRating, minutesPlayed, ...totals } = totalsRow;

    const per90 = {};
    for (const field of PER90_FIELDS) {
        per90[field] = minutesPlayed > 0 ? round((totals[field] / minutesPlayed) * 90) : null;
    }

    return {
        matchesPlayed,
        minutesPlayed,
        rating: {
            average: round(averageRating),
            best: bestRating,
            worst: worstRating
        },
        totals,
        per90,
        rates: {
            passAccuracy: rate(totals.passesCompleted, totals.passesAttempted),
            tackleSuccess: rate(totals.tacklesWon, totals.tacklesAttempted),
            duelSuccess: rate(totals.duelsWon, totals.duelsTotal),
            shotAccuracy: rate(totals.shotsOnTarget, totals.shotsTotal)
        },
        positions: result.positions.map(p => ({ position: p._id, count: p.count })),
        recentForm: result.recentForm
    };
}

// ---------- Team leaderboard ----------

/**
 * Per-player aggregates for one team, sorted by the chosen stat.
 */
async function getTeamLeaderboard({ academyObjectId, teamId, dateFilter, sortBy, minMatches, limit }) {
    const pipeline = [{ $match: { academyId: academyObjectId, teamId, minutesPlayed: { $gt: 0 } } }];

    if (dateFilter) {
        pipeline.push(...lookupMatchStages(academyObjectId));
        pipeline.push({ $match: { "match.matchDate": dateFilter } });
    }

    const sortField = LEADERBOARD_SORTS[sortBy];

    pipeline.push(
        {
            $group: {
                _id: "$playerId",
                matchesPlayed: { $sum: 1 },
                minutesPlayed: { $sum: "$minutesPlayed" },
                averageRating: { $avg: "$rating" },
                bestRating: { $max: "$rating" },
                goals: { $sum: "$goals" },
                assists: { $sum: "$assists" },
                keyPasses: { $sum: "$keyPasses" },
                tacklesWon: { $sum: "$tacklesWon" },
                interceptions: { $sum: "$interceptions" },
                yellowCards: { $sum: "$yellowCards" },
                redCards: { $sum: "$redCards" }
            }
        },
        { $match: { matchesPlayed: { $gte: minMatches } } },
        { $sort: { [sortField]: -1, averageRating: -1, _id: 1 } },
        { $limit: limit },
        { $lookup: { from: "players", localField: "_id", foreignField: "_id", as: "player" } },
        { $unwind: { path: "$player", preserveNullAndEmptyArrays: true } }
    );

    const rows = await Performance.aggregate(pipeline);

    return rows.map((row, index) => ({
        rank: index + 1,
        playerId: row._id,
        name: row.player ? row.player.name : null,
        matchesPlayed: row.matchesPlayed,
        minutesPlayed: row.minutesPlayed,
        averageRating: round(row.averageRating),
        bestRating: row.bestRating,
        goals: row.goals,
        assists: row.assists,
        keyPasses: row.keyPasses,
        tacklesWon: row.tacklesWon,
        interceptions: row.interceptions,
        yellowCards: row.yellowCards,
        redCards: row.redCards
    }));
}

module.exports = {
    STAT_FIELDS,
    LEADERBOARD_SORTS,
    lookupMatchStages,
    enrichStages,
    findEnrichedPerformance,
    getPlayerSummary,
    getTeamLeaderboard
};
