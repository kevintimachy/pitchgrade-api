const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const InviteCode = require("../models/InviteCode");
const User = require("../models/User");

const buildCode = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "";
    for (let i = 0; i < 8; i += 1) {
        out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
};

exports.createInvite = async (req, res, next) => {
    try {
        if (req.userRole !== "admin") {
            return res.status(403).json({ message: "Only admins can create invites" });
        }

        const { role, email, expiresAt } = req.body;

        if (!role || !email || !expiresAt) {
            return res.status(400).json({ message: "role, email, and expiresAt are required" });
        }

        let code = buildCode();
        let exists = await InviteCode.findOne({ code, isActive: true }).lean();
        let attempts = 0;
        while (exists && attempts < 10) {
            code = buildCode();
            exists = await InviteCode.findOne({ code, isActive: true }).lean();
            attempts += 1;
        }
        if (exists) {
            return res.status(500).json({ message: "Failed to generate unique invite code" });
        }

        const invite = await InviteCode.create({
            academyId: req.academyId,
            code,
            role,
            invitedEmail: email,
            createdByUserId: req.userId,
            maxUses: 1,
            usedCount: 0,
            isActive: true,
            expiresAt: new Date(expiresAt)
        });

        return res.status(201).json({
            message: "Invite created",
            invite: {
                id: invite._id,
                code: invite.code,
                role: invite.role,
                invitedEmail: invite.invitedEmail,
                expiresAt: invite.expiresAt,
                isActive: invite.isActive
            }
        });
    } catch (err) {
        return next(err);
    }
};

exports.redeemInvite = async (req, res, next) => {
    try {
        const { code, email, password, firstName, lastName } = req.body;

        if (!code || !email || !password) {
            return res.status(400).json({ message: "code, email, and password are required" });
        }

        const normalizedCode = String(code).trim().toUpperCase();
        const normalizedEmail = email.toLowerCase();

        const invite = await InviteCode.findOne({
            code: normalizedCode,
            isActive: true,
            expiresAt: { $gt: new Date() }
        });

        if (!invite) {
            return res.status(400).json({ message: "Invalid or expired invite code" });
        }

        if ((invite.invitedEmail || "").toLowerCase() !== normalizedEmail) {
            return res.status(400).json({ message: "Invite code is for a different email" });
        }

        const existingUser = await User.findOne({ email: email.toLowerCase() }).lean();
        if (existingUser) {
            return res.status(400).json({ message: "Email already in use" });
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const user = await User.create({
            academyId: invite.academyId,
            email,
            passwordHash,
            firstName,
            lastName,
            role: invite.role,
            status: "active",
            invitedByUserId: invite.createdByUserId,
            invitedAt: invite.createdAt,
            inviteAcceptedAt: new Date()
        });

        invite.usedCount = 1;
        invite.isActive = false;
        await invite.save();

        const token = jwt.sign(
            { firstName: user.firstName, lastName: user.lastName, academyId: user.academyId, userId: user._id, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        return res.status(201).json({
            message: "Invite redeemed",
            token,
            user: { id: user._id, email: user.email, role: user.role, academyId: user.academyId, firstName: user.firstName, lastName: user.lastName }
        });
    } catch (err) {
        return next(err);
    }
};
