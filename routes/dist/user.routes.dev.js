"use strict";

var express = require("express");

var router = express.Router();

var auth = require("../middleware/auth");

var controller = require("../controllers/user.controller");

router.get("/", auth, controller.getUsers);
router.patch("/:id", auth, controller.updateUser);
router["delete"]("/:id", auth, controller.deleteUser);
module.exports = router;