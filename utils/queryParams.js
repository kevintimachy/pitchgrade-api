const mongoose = require("mongoose");

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

// Parses a date query value. "YYYY-MM-DD" is treated as the start of that UTC day.
function parseDateParam(rawValue) {
    if (rawValue === undefined || rawValue === null) return null;
    const value = String(rawValue).trim();
    if (!value) return null;

    if (DATE_ONLY_RE.test(value)) {
        const [year, month, day] = value.split("-").map(Number);
        const date = new Date(Date.UTC(year, month - 1, day));
        if (Number.isNaN(date.getTime())) return null;
        return { date, dateOnly: true };
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return { date, dateOnly: false };
}

function startOfNextDayUTC(dateAtStartOfDayUtc) {
    return new Date(dateAtStartOfDayUtc.getTime() + 24 * 60 * 60 * 1000);
}

function parseIntParam(rawValue) {
    if (rawValue === undefined || rawValue === null) return null;
    const value = String(rawValue).trim();
    if (!value) return null;
    if (!/^\d+$/.test(value)) return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
}

/**
 * Builds a Mongo range filter ({ $gte, $lt | $lte }) from two query values.
 * A date-only upper bound includes that whole UTC day.
 * Returns { filter } (null when neither value is given) or { error }.
 */
function buildDateRange(rawFrom, rawTo, { fromName = "from", toName = "to" } = {}) {
    const from = parseDateParam(rawFrom);
    const to = parseDateParam(rawTo);

    if (rawFrom !== undefined && !from) return { error: `Invalid ${fromName}` };
    if (rawTo !== undefined && !to) return { error: `Invalid ${toName}` };
    if (!from && !to) return { filter: null };

    const filter = {};
    if (from) filter.$gte = from.date;
    if (to) {
        if (to.dateOnly) filter.$lt = startOfNextDayUTC(to.date);
        else filter.$lte = to.date;
    }

    if (filter.$gte && filter.$lt && filter.$gte >= filter.$lt) {
        return { error: `${fromName} must be before ${toName}` };
    }
    if (filter.$gte && filter.$lte && filter.$gte > filter.$lte) {
        return { error: `${fromName} must be before ${toName}` };
    }

    return { filter };
}

/**
 * Reads limit/offset from a query object.
 * Returns { limit, offset } or { error }.
 */
function parsePaging(query, { defaultLimit = 50, maxLimit = 200 } = {}) {
    const limitParsed = parseIntParam(query.limit);
    const offsetParsed = parseIntParam(query.offset);

    if (query.limit !== undefined && (limitParsed === null || limitParsed <= 0)) {
        return { error: "limit must be a positive integer" };
    }
    if (query.offset !== undefined && offsetParsed === null) {
        return { error: "offset must be a non-negative integer" };
    }

    return {
        limit: Math.min(limitParsed ?? defaultLimit, maxLimit),
        offset: offsetParsed ?? 0
    };
}

/**
 * Validates an optional ObjectId query value.
 * Returns { id } (undefined when absent) or { error }.
 */
function parseObjectIdParam(rawValue, name) {
    if (rawValue === undefined || rawValue === null || rawValue === "") return { id: undefined };
    const value = String(rawValue);
    if (!mongoose.Types.ObjectId.isValid(value)) return { error: `Invalid ${name}` };
    return { id: new mongoose.Types.ObjectId(value) };
}

module.exports = {
    parseDateParam,
    startOfNextDayUTC,
    parseIntParam,
    buildDateRange,
    parsePaging,
    parseObjectIdParam
};
