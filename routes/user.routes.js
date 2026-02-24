const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/user.controller");

router.delete("/:id", auth, controller.deleteUser);

module.exports = router;
