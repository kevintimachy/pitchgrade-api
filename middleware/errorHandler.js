const multer = require("multer");

// Last middleware in the chain. Converts known error types into clean 4xx responses
// so clients get { message, ... } instead of a generic 500.
module.exports = (err, req, res, next) => {
    if (res.headersSent) return next(err);

    // Mongoose schema validation (missing required field, bad enum, min/max)
    if (err.name === "ValidationError" && err.errors) {
        const errors = {};
        for (const [path, detail] of Object.entries(err.errors)) {
            errors[path] = detail.message;
        }
        return res.status(400).json({ message: "Validation failed", errors });
    }

    // Value could not be cast to the schema type (e.g. malformed ObjectId or date)
    if (err.name === "CastError") {
        return res.status(400).json({ message: `Invalid ${err.path}` });
    }

    // Unique index violation
    if (err.code === 11000) {
        const fields = Object.keys(err.keyValue || err.keyPattern || {});
        return res.status(409).json({
            message: fields.length ? `Duplicate value for ${fields.join(", ")}` : "Duplicate value",
            fields
        });
    }

    // File upload problems (unexpected field name, too many files, ...)
    if (err instanceof multer.MulterError) {
        return res.status(400).json({ message: err.message, code: err.code });
    }

    // Body that is not valid JSON
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Malformed JSON body" });
    }

    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err.stack);

    const hideDetails = status >= 500 && process.env.NODE_ENV === "production";
    res.status(status).json({
        message: hideDetails ? "Server Error" : (err.message || "Server Error")
    });
};
