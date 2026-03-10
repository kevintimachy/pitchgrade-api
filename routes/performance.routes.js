const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/performance.controller");

router.get("/", auth, controller.getPerformance);
router.get("/:id", auth, controller.getPerformanceById);
router.patch("/:id", auth, controller.updatePerformance);

module.exports = router;
