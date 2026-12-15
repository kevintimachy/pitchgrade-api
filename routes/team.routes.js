const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/team.controller");

router.post("/", auth, controller.createTeam);
router.get("/", auth, controller.getTeams);
router.get("/:id", auth, controller.getTeamById);
router.get("/:id/leaderboard", auth, controller.getTeamLeaderboard);
router.patch("/:id", auth, controller.updateTeam);
router.delete("/:id", auth, controller.deleteTeam);

module.exports = router;
