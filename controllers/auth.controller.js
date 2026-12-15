const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Academy = require("../models/Academy");
const User = require("../models/User");
const Team = require("../models/Team");

const buildSlug = (value) => value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const resolveAcademySlug = async (academyName, requestedSlug) => {
    const base = buildSlug(requestedSlug || academyName);
    if (!base) return null;

    const exact = await Academy.findOne({ slug: base }).lean();
    if (!exact) return base;

    if (requestedSlug) return null;

    let i = 2;
    while (i < 1000) {
        const candidate = `${base}-${i}`;
        const exists = await Academy.findOne({ slug: candidate }).lean();
        if (!exists) return candidate;
        i += 1;
    }

    return null;
};

exports.register = async (req, res) => {
    const { name, slug, email, password, firstName, lastName } = req.body;

    if (!name || !email || !password) {
        return res.status(400).json({ message: "name, email, and password are required" });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) return res.status(400).json({ message: "Email already in use" });

    const academySlug = await resolveAcademySlug(name, slug);
    if (!academySlug) return res.status(400).json({ message: "Invalid or unavailable academy slug" });

    const passwordHash = await bcrypt.hash(password, 10);
    const academy = await Academy.create({ name, slug: academySlug });

    const admin = await User.create({
        academyId: academy._id,
        email,
        passwordHash,
        firstName,
        lastName,
        role: "admin",
        status: "active"
    });

    academy.ownerUserId = admin._id;
    await academy.save();

    const token = jwt.sign(
        { firstName: admin.firstName, lastName: admin.lastName, academyId: academy._id, userId: admin._id, role: admin.role },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );

    res.status(201).json({
        message: "Academy and admin user created",
        token,
        academy: { id: academy._id, name: academy.name, slug: academy.slug },
        user: { id: admin._id, email: admin.email, role: admin.role, firstName: admin.firstName, lastName: admin.lastName }
    });
};

exports.login = async (req, res) => {
    const { email, password } = req.body;

    const normalizedEmail = typeof email === "string" ? email.toLowerCase() : "";
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !user.passwordHash) return res.status(401).json({ message: "Invalid credentials" });

    if (user.status !== "active") {
        return res.status(403).json({ message: "User is not active" });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) return res.status(401).json({ message: "Invalid credentials" });

    user.lastLoginAt = new Date();
    await user.save();

    const token = jwt.sign(
        { firstName: user.firstName, lastName: user.lastName, academyId: user.academyId, userId: user._id, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );

    res.json({
        token,
        user: { id: user._id, email: user.email, role: user.role, academyId: user.academyId, firstName: user.firstName, lastName: user.lastName }
    });
};

exports.me = async (req, res) => {
    const user = await User.findOne({ _id: req.userId, academyId: req.academyId })
        .select("-passwordHash")
        .lean();

    if (!user) return res.status(404).json({ message: "User not found" });
    if (user.status !== "active") return res.status(403).json({ message: "User is not active" });

    const [academy, coachedTeams] = await Promise.all([
        Academy.findById(user.academyId).select("name slug status").lean(),
        user.role === "coach"
            ? Team.find({ academyId: user.academyId, coachId: user._id, archivedAt: null })
                .select("name ageGroup competitionCategory league isActive")
                .sort({ name: 1 })
                .lean()
            : []
    ]);

    res.json({
        user: {
            id: user._id,
            email: user.email,
            role: user.role,
            status: user.status,
            firstName: user.firstName,
            lastName: user.lastName,
            academyId: user.academyId,
            lastLoginAt: user.lastLoginAt
        },
        academy: academy ? { id: academy._id, name: academy.name, slug: academy.slug, status: academy.status } : null,
        coachedTeams
    });
};
