const fs = require('fs');
const path = require('path');
const { parse } = require('csv-parse');

const Upload = require('../models/Upload');
const Match = require('../models/Match');
const Player = require('../models/Player');
const Performance = require('../models/Performance');
const Team = require('../models/Team');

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
    try {
        if (!req.file) {
            if (req.file?.path) fs.unlink(req.file.path, () => { });
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const { matchId } = req.body || {};
        if (!matchId) {
            if (req.file?.path) fs.unlink(req.file.path, () => { });
            return res.status(400).json({ message: 'matchId is required in body' });
        }

        const match = await Match.findById(matchId).lean();
        if (!match) {
            if (req.file?.path) fs.unlink(req.file.path, () => { });
            return res.status(404).json({ message: 'Match not found' });
        }

        const team = await Team.findById(match.teamId).lean();
        if (!team) {
            if (req.file?.path) fs.unlink(req.file.path, () => { });
            return res.status(404).json({ message: 'Team not found for this match' });
        }

        if (String(req.academyId) !== String(match.academyId)) {
            if (req.file?.path) fs.unlink(req.file.path, () => { });
            return res.status(403).json({ message: 'Match does not belong to your academy' });
        }

        const isAdmin = req.userRole === 'admin';
        const isCoach = team.coachId && String(team.coachId) === String(req.userId);

        if (!isAdmin && !isCoach) {
            if (req.file?.path) fs.unlink(req.file.path, () => { });
            return res.status(403).json({
                message: 'You are not authorized to upload data for this team'
            });
        }

        teamId = team._id;
        academyId = req.academyId;


        // create Upload record
        const uploadDoc = await Upload.create({
            academyId,
            uploadedByUserId: req.userId,
            userId: req.userId,
            teamId,
            matchId,
            fileName: req.file.filename || path.basename(req.file.path || req.file.originalname),
            originalName: req.file.originalname || req.file.originalName || 'upload.csv',
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
            storagePath: req.file.path || req.file.location || '',
            status: 'processing',
            startedAt: new Date()
        });

        const filePath = req.file.path || req.file.location;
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
                    { upsert: true, new: true, setDefaultsOnInsert: true }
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
        uploadDoc.status = failed > 0 ? 'processed' : 'processed';
        if (failed === total && total > 0) uploadDoc.status = 'failed';

        if (processingErrors.length) {
            uploadDoc.errorSummary = `${processingErrors.length} row(s) had errors`;
        }

        await uploadDoc.save();

        return res.json({ upload: uploadDoc, successRows: success, failedRows: failed, errors: processingErrors });
    } catch (err) {
        return next(err);
    }
};