const Performance = require("../models/Performance");

/*
 * PitchGrade match rating
 * =======================
 * Fairness principles
 *   1. Same action, same value: a goal adds +1.0 whether a striker or a centre-back scores it.
 *   2. Judged against the role: each position has an "expected" output for its minutes.
 *      Beating it raises the rating; falling short lowers it. An average game for ANY
 *      position lands on the 6.5 baseline, so no position is structurally favoured.
 *   3. Minutes-fair: expectations scale with minutes played, so a substitute isn't punished
 *      for low volume and isn't inflated by per-90 extrapolation. A goal is +1.0 regardless.
 *   4. Volume-aware rates: pass/tackle/duel success only counts in proportion to how many
 *      were attempted, so 2/2 passes is not treated like 50/55.
 *   5. Evidence-weighted cameos: under 45 minutes, the performance part of the rating (good
 *      or bad) is pulled partway toward the baseline, never below 50% weight, because a short
 *      spell says less about how well someone played. A 10-minute scorer and a 90-minute
 *      scorer end up level instead of the sub coming out ahead.
 *   6. Discipline is never scaled away: a card costs the same for a starter or a sub.
 *   7. Players with 0 minutes are not rated (null), so unused subs don't distort averages.
 */

const BASELINE = 6.5;
const MIN_RATING = 1.0;
const MAX_RATING = 10.0;
const SOFT_CAP_START = 9.0; // above this, gains are compressed so a 10 stays rare
const FULL_EVIDENCE_MINUTES = 45; // appearances shorter than this are weighted cautiously
const MIN_EVIDENCE_WEIGHT = 0.5;

// Value of ONE action, identical for every position.
const ACTION_VALUES = {
    goals: 1.0,
    assists: 0.7,
    keyPasses: 0.25,
    shotsOnTarget: 0.15,
    dribblesSuccessful: 0.1,
    tacklesWon: 0.15,
    interceptions: 0.15,
    recoveries: 0.05
};

// Success-rate components: (rate - positional benchmark) * weight * volume,
// where volume = min(1, attempts / fullVolume).
const RATE_RULES = {
    passing: { won: "passesCompleted", total: "passesAttempted", weight: 4.0, fullVolume: 40 },
    tackling: { won: "tacklesWon", total: "tacklesAttempted", weight: 1.5, fullVolume: 6 },
    duels: { won: "duelsWon", total: "duelsTotal", weight: 2.0, fullVolume: 10 }
};

const DISCIPLINE = {
    yellowCards: -0.5,
    redCards: -2.0,
    foulsCommitted: -0.1
};

// What a typical (youth-level) player in each role produces per 90 minutes,
// and the success rates expected of that role.
const POSITION_PROFILES = {
    GK: {
        expectedPer90: { goals: 0, assists: 0, keyPasses: 0.05, shotsOnTarget: 0, dribblesSuccessful: 0, tacklesWon: 0.1, interceptions: 0.5, recoveries: 4.0 },
        benchmarks: { passing: 0.70, tackling: 0.50, duels: 0.60 }
    },
    DEF: {
        expectedPer90: { goals: 0.05, assists: 0.05, keyPasses: 0.3, shotsOnTarget: 0.1, dribblesSuccessful: 0.3, tacklesWon: 2.0, interceptions: 2.0, recoveries: 6.0 },
        benchmarks: { passing: 0.82, tackling: 0.65, duels: 0.58 }
    },
    MID: {
        expectedPer90: { goals: 0.15, assists: 0.2, keyPasses: 1.2, shotsOnTarget: 0.5, dribblesSuccessful: 1.0, tacklesWon: 1.5, interceptions: 1.0, recoveries: 5.0 },
        benchmarks: { passing: 0.80, tackling: 0.60, duels: 0.50 }
    },
    FWD: {
        expectedPer90: { goals: 0.45, assists: 0.2, keyPasses: 1.0, shotsOnTarget: 1.2, dribblesSuccessful: 1.5, tacklesWon: 0.5, interceptions: 0.3, recoveries: 2.5 },
        benchmarks: { passing: 0.70, tackling: 0.55, duels: 0.45 }
    }
};

// Which breakdown bucket each input feeds.
const CATEGORY_OF = {
    goals: "attacking",
    shotsOnTarget: "attacking",
    dribblesSuccessful: "attacking",
    assists: "creativity",
    keyPasses: "creativity",
    passing: "passing",
    tacklesWon: "defending",
    interceptions: "defending",
    recoveries: "defending",
    tackling: "defending",
    duels: "duels"
};

const num = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0);

function rateComponent(perf, rule, benchmark) {
    const total = num(perf[rule.total]);
    if (total === 0) return 0;
    const rate = Math.min(1, num(perf[rule.won]) / total);
    const volume = Math.min(1, total / rule.fullVolume);
    return (rate - benchmark) * rule.weight * volume;
}

// Gains above SOFT_CAP_START approach (but never pass) MAX_RATING.
function softCap(raw) {
    if (raw <= SOFT_CAP_START) return raw;
    const headroom = MAX_RATING - SOFT_CAP_START;
    return SOFT_CAP_START + headroom * (1 - Math.exp(-(raw - SOFT_CAP_START) / headroom));
}

const round = (value, places = 2) => Number(value.toFixed(places));

/**
 * Full rating with a per-category breakdown (useful for a "why this rating" UI).
 * Returns { rating: null, ... } when the player did not play.
 */
function calculateRatingBreakdown(perf) {
    const minutes = num(perf.minutesPlayed);
    const position = String(perf.position || "MID").toUpperCase();
    const profile = POSITION_PROFILES[position] || POSITION_PROFILES.MID;

    const categories = { attacking: 0, creativity: 0, passing: 0, defending: 0, duels: 0, discipline: 0 };

    if (minutes === 0) {
        return { rating: null, position, baseline: BASELINE, evidenceWeight: 0, categories, rawScore: null };
    }

    const minuteShare = Math.min(minutes, 120) / 90;

    for (const [stat, value] of Object.entries(ACTION_VALUES)) {
        const expected = profile.expectedPer90[stat] * minuteShare;
        categories[CATEGORY_OF[stat]] += value * (num(perf[stat]) - expected);
    }

    for (const [name, rule] of Object.entries(RATE_RULES)) {
        categories[CATEGORY_OF[name]] += rateComponent(perf, rule, profile.benchmarks[name]);
    }

    // Short appearances: shrink performance categories (not discipline) toward the baseline.
    const evidenceWeight = Math.min(
        1,
        MIN_EVIDENCE_WEIGHT + (1 - MIN_EVIDENCE_WEIGHT) * (minutes / FULL_EVIDENCE_MINUTES)
    );
    for (const key of Object.keys(categories)) categories[key] *= evidenceWeight;

    for (const [stat, penalty] of Object.entries(DISCIPLINE)) {
        categories.discipline += penalty * num(perf[stat]);
    }

    const rawScore = BASELINE + Object.values(categories).reduce((a, b) => a + b, 0);
    const rating = Math.min(MAX_RATING, Math.max(MIN_RATING, softCap(rawScore)));

    for (const key of Object.keys(categories)) categories[key] = round(categories[key]);

    return {
        rating: round(rating, 1),
        position,
        baseline: BASELINE,
        evidenceWeight: round(evidenceWeight),
        categories,
        rawScore: round(rawScore)
    };
}

function calculateRating(perf) {
    return calculateRatingBreakdown(perf).rating;
}

async function updateRatingsForMatch(matchId, academyId) {
    const perfs = await Performance.find({ matchId, academyId }).lean();
    if (!perfs.length) return;

    await Performance.bulkWrite(perfs.map(p => ({
        updateOne: {
            filter: { _id: p._id },
            update: { $set: { rating: calculateRating(p) } }
        }
    })));
}

module.exports = {
    BASELINE,
    ACTION_VALUES,
    RATE_RULES,
    DISCIPLINE,
    POSITION_PROFILES,
    calculateRating,
    calculateRatingBreakdown,
    updateRatingsForMatch
};
