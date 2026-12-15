/*
 * Recalculates the stored rating of every Performance with the current formula
 * in services/ratingService.js. Run after changing the formula:
 *
 *   npm run ratings:recalc
 *
 * Safe to run more than once; it only rewrites ratings whose value changed.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const Performance = require("../models/Performance");
const { calculateRating } = require("../services/ratingService");

const BATCH_SIZE = 500;

async function main() {
    await mongoose.connect(process.env.MONGO_URI);

    let scanned = 0;
    let changed = 0;
    let ops = [];

    const flush = async () => {
        if (!ops.length) return;
        await Performance.bulkWrite(ops);
        ops = [];
    };

    for await (const perf of Performance.find().lean().cursor()) {
        scanned++;
        const rating = calculateRating(perf);
        if (rating !== perf.rating) {
            changed++;
            ops.push({ updateOne: { filter: { _id: perf._id }, update: { $set: { rating } } } });
            if (ops.length >= BATCH_SIZE) await flush();
        }
    }
    await flush();

    console.log(`Scanned ${scanned} performances, updated ${changed} ratings.`);
    await mongoose.disconnect();
}

main().catch(async (err) => {
    console.error(err);
    await mongoose.disconnect();
    process.exit(1);
});
