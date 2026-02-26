const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/match.controller");


router.post("/", auth, controller.createMatch)
router.get("/", auth, controller.getMatches);
router.get("/:id", auth, controller.getMatchById);
router.patch("/:id", auth, controller.updateMatch);
// router.delete("/:id", auth, controller.deleteMatch);

module.exports = router;
