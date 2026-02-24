"use strict";

var express = require("express");

var multer = require("multer");

var auth = require("../middleware/auth");

var router = express.Router();
var upload = multer({
  dest: "uploads/"
});
router.post("/csv", auth, upload.single("file"), function _callee(req, res) {
  return regeneratorRuntime.async(function _callee$(_context) {
    while (1) {
      switch (_context.prev = _context.next) {
        case 0:
          // TODO: parse CSV → create match, players, performance
          res.json({
            message: "CSV received",
            file: req.file && req.file.filename ? req.file.filename : null
          });

        case 1:
        case "end":
          return _context.stop();
      }
    }
  });
});
module.exports = router;