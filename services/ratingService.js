const Performance = require("../models/Performance");


function calculateRating(perf) {
    // 1. Extract variables from the performance object
    const {
        position,
        minutesPlayed,
        goals,
        assists,
        passesCompleted,
        passesAttempted,
        keyPasses,
        tacklesWon,
        tacklesAttempted,
        interceptions,
        recoveries,
        duelsWon,
        duelsTotal,
        shotsOnTarget,
        shotsTotal,
        dribblesSuccessful,
        foulsCommitted,
        yellowCards,
        redCards
    } = perf;

    // Safety guard
    if (!minutesPlayed || minutesPlayed <= 0) return 6.0;

    // 2. Helper for Per-90 Normalization
    const p90 = (value) => (value / minutesPlayed) * 90;

    // 3. Helper for Success Rates
    const getRate = (won, total, benchmark) => {
        if (!total || total === 0) return benchmark;
        return won / total;
    };

    // Start baseline
    let rating = 6.0;
    const pos = (position || 'MID').toUpperCase();

    // 4. Positional Logic
    if (pos === 'FWD') {
        rating += p90(goals) * 1.4;
        rating += p90(assists) * 0.9;
        rating += p90(dribblesSuccessful) * 0.15;

        const shotAcc = getRate(shotsOnTarget, shotsTotal, 0.4);
        rating += (shotAcc - 0.4) * 1.0;

        if (goals === 0 && assists === 0 && minutesPlayed > 70) {
            rating -= 0.6;
        }

    } else if (pos === 'MID') {
        const passAcc = getRate(passesCompleted, passesAttempted, 0.85);
        const duelAcc = getRate(duelsWon, duelsTotal, 0.5);

        rating += (passAcc - 0.85) * 6.0;
        rating += p90(keyPasses) * 0.7;
        rating += p90(assists) * 0.8;
        rating += (duelAcc - 0.5) * 2.0;
        rating += p90(recoveries) * 0.1;

    } else if (pos === 'DEF') {
        const tackleAcc = getRate(tacklesWon, tacklesAttempted, 0.7);
        const duelAcc = getRate(duelsWon, duelsTotal, 0.6);
        const passAcc = getRate(passesCompleted, passesAttempted, 0.85);

        rating += (tackleAcc - 0.7) * 3.0;
        rating += (duelAcc - 0.6) * 3.0;
        rating += p90(interceptions) * 0.3;
        rating += p90(recoveries) * 0.15;
        rating += (passAcc - 0.85) * 2.0;

    } else if (pos === 'GK') {
        // No saves / goals-conceded fields exist yet, so keepers are rated on
        // distribution, sweeping/claims (recoveries + interceptions) and 1v1/aerial duels.
        const passAcc = getRate(passesCompleted, passesAttempted, 0.75);
        const duelAcc = getRate(duelsWon, duelsTotal, 0.6);

        rating += (passAcc - 0.75) * 3.0;
        rating += (duelAcc - 0.6) * 2.0;
        rating += p90(recoveries) * 0.15;
        rating += p90(interceptions) * 0.3;
    }

    // 5. Discipline penalties
    rating -= (yellowCards * 0.8);
    rating -= (redCards * 4.0);
    rating -= (foulsCommitted * 0.3);

    // ⭐ 6. MINUTES CONFIDENCE SCALING (KEY ADDITION)
    // Pulls small-minute performances toward baseline
    const confidence = Math.min(1, minutesPlayed / 60);
    rating = 6.0 + (rating - 6.0) * confidence;

    // 7. Final clamp
    let finalRating = rating >= 10.5 ? 10.0 : Math.min(9.9, rating);

    return Math.max(1.0, parseFloat(finalRating.toFixed(1)));
}



async function updateRatingsForMatch(matchId, academyId) {
    const perfs = await Performance.find({ matchId, academyId }).lean();

    if (!perfs.length) return;

    const bulkOps = perfs.map(p => ({
        updateOne: {
            filter: { _id: p._id },
            update: {
                $set: {
                    rating: calculateRating(p)
                }
            }
        }
    }));

    await Performance.bulkWrite(bulkOps);
}

module.exports = {
    calculateRating,
    updateRatingsForMatch
};