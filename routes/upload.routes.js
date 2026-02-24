const express = require("express");
const multer = require("multer");
const auth = require("../middleware/auth");

const router = express.Router();
const upload = multer({ dest: "uploads/" });

router.post("/csv", auth, upload.single("file"), async (req, res) => {
    // TODO: parse CSV → create match, players, performance
    res.json({ message: "CSV received", file: req.file && req.file.filename ? req.file.filename : null });
});

module.exports = router;
