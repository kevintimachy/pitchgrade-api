const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/invite.controller");

router.post("/", auth, controller.createInvite);
router.post("/redeem", controller.redeemInvite);

module.exports = router;
