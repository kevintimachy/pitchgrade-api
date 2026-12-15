const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/player.controller");

router.get("/", auth, controller.getPlayers);
router.get("/:id", auth, controller.getPlayerById);
router.get("/:id/summary", auth, controller.getPlayerSummary);

module.exports = router;
