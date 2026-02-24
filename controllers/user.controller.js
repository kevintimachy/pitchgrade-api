const mongoose = require("mongoose");
const User = require("../models/User");

exports.deleteUser = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can delete users" });
        }

        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "User id is required" });
        }

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid user id" });
        }

        if (String(req.userId) === String(id)) {
            return res.status(400).json({ message: "Admin cannot delete their own account" });
        }

        const deleted = await User.findOneAndDelete({
            _id: id,
            academyId: req.academyId
        }).lean();

        if (!deleted) {
            return res.status(404).json({ message: "User not found" });
        }

        return res.json({ message: "User deleted", userId: deleted._id });
    } catch (err) {
        return next(err);
    }
};
