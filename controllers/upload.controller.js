const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { parse } = require('csv-parse');
const { safeDeleteFile } = require('../utils/fileCleanup');
const { updateRatingsForMatch } = require('../services/ratingService');
const Upload = require('../models/Upload');
const Match = require('../models/Match');
const Player = require('../models/Player');
const Performance = require('../models/Performance');
const Team = require('../models/Team');
const { parsePaging, parseObjectIdParam } = require('../utils/queryParams');

// Expected CSV header fields (in order)
const CSV_FIELDS = [
    'name', 'position', 'dateOfBirth', 'minutesPlayed', 'goals', 'assists', 'passesCompleted', 'passesAttempted', 'keyPasses',
    'tacklesWon', 'tacklesAttempted', 'interceptions', 'recoveries', 'duelsWon', 'duelsTotal', 'shotsOnTarget', 'shotsTotal', 'dribblesSuccessful',
    'foulsCommitted', 'yellowCards', 'redCards'
];

function toNumber(v) {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
}

function normalizeName(name) {
    return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

exports.uploadCSV = async (req, res, next) => {
    const filePath = req.file?.path || req.file?.location;

    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const { matchId } = req.body || {};
        if (!matchId) {
            return res.status(400).json({ message: 'matchId is required in body' });
        }
        if (!mongoose.Types.ObjectId.isValid(matchId)) {
            return res.status(400).json({ message: 'Invalid matchId' });
        }

        const match = await Match.findById(matchId).lean();
        if (!match) {
            return res.status(404).json({ message: 'Match not found' });
        }

        if (String(req.academyId) !== String(match.academyId)) {
            return res.status(403).json({ message: 'Match does not belong to your academy' });
        }

        const team = await Team.findById(match.teamId).lean();
        if (!team) {
            return res.status(404).json({ message: 'Team not found for this match' });
        }

        const isAdmin = req.userRole === 'admin';
        const isCoach = team.coachId && String(team.coachId) === String(req.userId);

        if (!isAdmin && !isCoach) {
            return res.status(403).json({
                message: 'You are not authorized to upload data for this team'
            });
        }

        const teamId = team._id;
        const academyId = req.academyId;

        // create Upload record
        const uploadDoc = await Upload.create({
            academyId,
            uploadedByUserId: req.userId,
            teamId,
            matchId,
            fileName: req.file.filename || path.basename(req.file.path || req.file.originalname),
            originalName: req.file.originalname || req.file.originalName || 'upload.csv',
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
            storagePath: filePath || '',
            status: 'processing',
            startedAt: new Date()
        });

        if (!filePath) {
            uploadDoc.status = 'failed';
            uploadDoc.completedAt = new Date();
            uploadDoc.errorSummary = 'No file path available';
            await uploadDoc.save();
            return res.status(400).json({ message: 'File not accessible' });
        }

        // Stream-parse CSV using csv-parse; expect header row with column names
        const parser = fs.createReadStream(filePath).pipe(parse({ columns: true, trim: true, skip_empty_lines: true }));

        let rowNumber = 1; // header is row 1
        let total = 0, success = 0, failed = 0;
        const processingErrors = [];
        let headerValidated = false;

        for await (const record of parser) {
            rowNumber++;
            total++;

            // validate header on first record
            if (!headerValidated) {
                const headerKeys = Object.keys(record).map(h => h.trim());
                const missing = CSV_FIELDS.filter((f, i) => headerKeys[i] !== f);
                if (missing.length > 0) {
                    parser.destroy();
                    uploadDoc.status = 'failed';
                    uploadDoc.completedAt = new Date();
                    uploadDoc.errorSummary = `Header mismatch. Expected: ${CSV_FIELDS.join(',')}`;
                    await uploadDoc.save();
                    return res.status(400).json({ message: 'CSV header mismatch', expected: CSV_FIELDS });
                }
                headerValidated = true;
            }

            // map required fields from record
            const row = {};
            CSV_FIELDS.forEach(k => { row[k] = (record[k] !== undefined && record[k] !== null) ? String(record[k]).trim() : ''; });

            // normalize and find/create player
            const normalizedName = normalizeName(row.name);
            if (!normalizedName) {
                processingErrors.push({ rowNumber, message: 'Missing player name', code: 'NO_NAME' });
                failed++;
                continue;
            }

            let player = await Player.findOne({ academyId, normalizedName });
            if (!player) {
                // parse dateOfBirth
                const dob = row.dateOfBirth ? new Date(row.dateOfBirth) : null;
                if (!dob || isNaN(dob.getTime())) {
                    processingErrors.push({ rowNumber, message: 'Invalid dateOfBirth', code: 'INVALID_DOB' });
                    failed++;
                    continue;
                }

                try {
                    player = await Player.create({
                        academyId,
                        name: row.name.trim(),
                        normalizedName,
                        dateOfBirth: dob,
                        isActive: true
                    });
                } catch (err) {
                    processingErrors.push({ rowNumber, message: `Player create failed: ${err.message}`, code: 'PLAYER_CREATE' });
                    failed++;
                    continue;
                }
            }

            // prepare performance payload
            const stats = {
                academyId,
                teamId,
                playerId: player._id,
                matchId: match._id,
                uploadId: uploadDoc._id,
                position: (row.position || '').toUpperCase() || 'MID',
                minutesPlayed: toNumber(row.minutesPlayed),
                goals: toNumber(row.goals),
                assists: toNumber(row.assists),
                passesCompleted: toNumber(row.passesCompleted),
                passesAttempted: toNumber(row.passesAttempted),
                keyPasses: toNumber(row.keyPasses),
                tacklesWon: toNumber(row.tacklesWon),
                tacklesAttempted: toNumber(row.tacklesAttempted),
                interceptions: toNumber(row.interceptions),
                recoveries: toNumber(row.recoveries),
                duelsWon: toNumber(row.duelsWon),
                duelsTotal: toNumber(row.duelsTotal),
                shotsOnTarget: toNumber(row.shotsOnTarget),
                shotsTotal: toNumber(row.shotsTotal),
                dribblesSuccessful: toNumber(row.dribblesSuccessful),
                foulsCommitted: toNumber(row.foulsCommitted),
                yellowCards: toNumber(row.yellowCards),
                redCards: toNumber(row.redCards)
            };

            try {
                await Performance.findOneAndUpdate(
                    { academyId, playerId: player._id, matchId: match._id },
                    { $set: stats },
                    { upsert: true, setDefaultsOnInsert: true, runValidators: true, returnDocument: 'after' }
                );
                success++;
            } catch (err) {
                processingErrors.push({ rowNumber, message: `Performance save failed: ${err.message}`, code: 'PERF_SAVE' });
                failed++;
            }
        }

        uploadDoc.totalRows = total;
        uploadDoc.successRows = success;
        uploadDoc.failedRows = failed;
        uploadDoc.processingErrors = processingErrors;
        uploadDoc.completedAt = new Date();
        uploadDoc.status = (total > 0 && failed === total) ? 'failed' : 'processed';

        if (processingErrors.length) {
            uploadDoc.errorSummary = `${processingErrors.length} row(s) had errors`;
        }
        await uploadDoc.save();

        await updateRatingsForMatch(match._id, academyId);

        return res.json({ upload: uploadDoc, successRows: success, failedRows: failed, errors: processingErrors });
    } catch (err) {
        return next(err);
    } finally {
        safeDeleteFile(filePath);
    }
};

// ---------- Upload history ----------

const UPLOAD_STATUSES = ['received', 'processing', 'processed', 'failed'];

// Turns populated refs into { matchId, match, teamId, team, uploadedByUserId, uploadedBy }
// so IDs keep their original shape and display info sits alongside them.
function shapeUpload(u) {
    const { matchId, teamId, uploadedByUserId, storagePath, ...rest } = u;
    const idOf = (ref) => (ref && ref._id ? ref._id : ref);
    const isPopulated = (ref) => ref && typeof ref === 'object' && ref._id;
    return {
        ...rest,
        matchId: idOf(matchId),
        match: isPopulated(matchId) ? matchId : null,
        teamId: idOf(teamId),
        team: isPopulated(teamId) ? teamId : null,
        uploadedByUserId: idOf(uploadedByUserId),
        uploadedBy: isPopulated(uploadedByUserId) ? uploadedByUserId : null
    };
}

function populateUpload(query) {
    return query
        .populate('matchId', 'opponent matchDate isHome')
        .populate('teamId', 'name ageGroup')
        .populate('uploadedByUserId', 'firstName lastName email');
}

// Admins see every upload in the academy; coaches only see uploads for teams they coach.
async function coachTeamIds(req) {
    return Team.find({ academyId: req.academyId, coachId: req.userId }).distinct('_id');
}

exports.getUploads = async (req, res, next) => {
    try {
        const isAdmin = req.userRole === 'admin';
        const isCoach = req.userRole === 'coach';
        if (!isAdmin && !isCoach) {
            return res.status(403).json({ message: 'Only admins and coaches can view uploads' });
        }

        const filters = { academyId: req.academyId };

        for (const key of ['teamId', 'matchId']) {
            const { id, error } = parseObjectIdParam(req.query[key], key);
            if (error) return res.status(400).json({ message: error });
            if (id) filters[key] = id;
        }

        if (req.query.status) {
            if (!UPLOAD_STATUSES.includes(req.query.status)) {
                return res.status(400).json({ message: `status must be one of ${UPLOAD_STATUSES.join(', ')}` });
            }
            filters.status = req.query.status;
        }

        if (isCoach) {
            const teamIds = await coachTeamIds(req);
            if (filters.teamId) {
                if (!teamIds.some(t => String(t) === String(filters.teamId))) {
                    return res.status(403).json({ message: 'Coach can only view uploads for their own teams' });
                }
            } else {
                filters.teamId = { $in: teamIds };
            }
        }

        const paging = parsePaging(req.query);
        if (paging.error) return res.status(400).json({ message: paging.error });

        const [total, uploads] = await Promise.all([
            Upload.countDocuments(filters),
            populateUpload(
                Upload.find(filters)
                    .select('-processingErrors')
                    .sort({ createdAt: -1, _id: -1 })
                    .skip(paging.offset)
                    .limit(paging.limit)
            ).lean()
        ]);

        return res.json({ total, count: uploads.length, uploads: uploads.map(shapeUpload) });
    } catch (err) {
        return next(err);
    }
};

exports.getUploadById = async (req, res, next) => {
    try {
        const isAdmin = req.userRole === 'admin';
        const isCoach = req.userRole === 'coach';
        if (!isAdmin && !isCoach) {
            return res.status(403).json({ message: 'Only admins and coaches can view uploads' });
        }

        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ message: 'Invalid upload id' });
        }

        const upload = await populateUpload(
            Upload.findOne({ _id: id, academyId: req.academyId })
        ).lean();
        if (!upload) {
            return res.status(404).json({ message: 'Upload not found' });
        }

        if (isCoach) {
            const teamIds = await coachTeamIds(req);
            const uploadTeamId = upload.teamId && upload.teamId._id ? upload.teamId._id : upload.teamId;
            if (!teamIds.some(t => String(t) === String(uploadTeamId))) {
                return res.status(403).json({ message: 'Coach can only view uploads for their own teams' });
            }
        }

        return res.json(shapeUpload(upload));
    } catch (err) {
        return next(err);
    }
};
