const mongoose = require("mongoose");
const User = require("../models/User");

const resolveCoachId = async (coachId, academyId) => {
    if (coachId === undefined) return { coachId: undefined };
    if (coachId === null || coachId === "") return { coachId: null };

    if (!mongoose.Types.ObjectId.isValid(coachId)) {
        return {
            error: {
                status: 400,
                message: "Invalid coachId"
            }
        };
    }

    const coach = await User.findOne({ _id: coachId, role: "coach" })
        .select("_id academyId")
        .lean();

    if (!coach) {
        return {
            error: {
                status: 400,
                message: "coachId must belong to a coach user"
            }
        };
    }

    if (String(coach.academyId) !== academyId) {
        return {
            error: {
                status: 403,
                message: "coachId does not belong to your academy"
            }
        };
    }

    return { coachId: coach._id };
};

exports.resolveCoachId = resolveCoachId;