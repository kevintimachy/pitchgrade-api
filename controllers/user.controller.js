const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Team = require("../models/Team");

exports.getUsers = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can view users" });
        }

        const filters = { academyId: req.academyId };
        if (req.query.role) filters.role = req.query.role;
        if (req.query.status) filters.status = req.query.status;

        const users = await User.find(filters)
            .select("-passwordHash")
            .sort({ createdAt: -1 })
            .lean();

        return res.json({ count: users.length, users });
    } catch (err) {
        return next(err);
    }
};

exports.getUserById = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "User id is required" });
        }

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid user id" });
        }


        const user = await User.findOne({ _id: id, academyId: req.academyId })
            .select("-passwordHash")
            .lean();

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        if (String(req.userId) !== String(id) && req.userRole !== "admin") {
            return res.status(403).json({ message: "Users can only view their own account" });
        }

        return res.json(user);
    } catch (err) {
        return next(err);
    }
};

exports.updateUser = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!id) {
            return res.status(400).json({ message: "User id is required" });
        }

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: "Invalid user id" });
        }

        if (String(req.userId) !== String(id)) {
            return res.status(403).json({ message: "Users can only update their own account" });
        }

        const existingUser = await User.findOne({ _id: id, academyId: req.academyId })
            .select("role")
            .lean();

        if (!existingUser) {
            return res.status(404).json({ message: "User not found" });
        }

        const allowedFields = ["firstName", "lastName", "email", "password"];
        const update = {};

        for (const field of allowedFields) {
            if (Object.prototype.hasOwnProperty.call(req.body, field)) {
                update[field] = req.body[field];
            }
        }

        if (Object.prototype.hasOwnProperty.call(update, "email") && typeof update.email === "string") {
            update.email = update.email.trim().toLowerCase();
        }

        if (Object.prototype.hasOwnProperty.call(update, "password")) {
            if (typeof update.password !== "string" || update.password.trim().length === 0) {
                return res.status(400).json({ message: "Password must be a non-empty string" });
            }
            update.passwordHash = await bcrypt.hash(update.password, 10);
            delete update.password;
        }

        if (Object.keys(update).length === 0) {
            return res.status(400).json({ message: "No valid fields to update" });
        }

        const user = await User.findOneAndUpdate(
            { _id: id, academyId: req.academyId },
            update,
            { returnDocument: 'after', runValidators: true }
        )
            .select("-passwordHash")
            .lean();

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        return res.json({ message: "User updated", user });
    } catch (err) {
        if (err && err.code === 11000) {
            return res.status(409).json({ message: "Email already in use" });
        }
        return next(err);
    }
};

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

        if (deleted.role === "coach") {
            await Team.updateMany(
                { academyId: req.academyId, coachId: deleted._id },
                { $set: { coachId: null } }
            );
        }

        return res.json({ message: "User deleted", userId: deleted._id });
    } catch (err) {
        return next(err);
    }
};
