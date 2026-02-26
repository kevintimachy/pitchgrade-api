const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const controller = require("../controllers/user.controller");

router.get("/", auth, controller.getUsers);
router.get("/:id", auth, controller.getUserById);
router.patch("/:id", auth, controller.updateUser);
router.delete("/:id", auth, controller.deleteUser);

module.exports = router;
