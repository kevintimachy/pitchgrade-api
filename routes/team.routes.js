const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/team.controller");

router.post("/", auth, controller.createTeam);
router.get("/", auth, controller.getTeams);

module.exports = router;
