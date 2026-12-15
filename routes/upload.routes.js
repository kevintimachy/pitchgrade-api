const express = require("express");
const router = express.Router();
const multer = require("multer");
const auth = require("../middleware/auth");
const controller = require("../controllers/upload.controller");
const upload = multer({ dest: "uploads/" });

router.post("/csv", auth, upload.single("file"), controller.uploadCSV);
router.get("/", auth, controller.getUploads);
router.get("/:id", auth, controller.getUploadById);

module.exports = router;
