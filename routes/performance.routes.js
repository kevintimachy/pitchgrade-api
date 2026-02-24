const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/performance.controller");

router.get("/", auth, controller.getPerformance);

module.exports = router;
