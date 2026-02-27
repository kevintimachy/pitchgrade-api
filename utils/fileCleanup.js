const fs = require('fs');

const safeDeleteFile = (filePath) => {
    if (!filePath) return;

    fs.unlink(filePath, (err) => {
        if (err && err.code !== 'ENOENT') {
            console.error(`Error deleting file ${filePath}:`, err);
        }
    })
}

module.exports = { safeDeleteFile };