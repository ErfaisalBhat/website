const multer = require('multer');

const MB = 1024 * 1024;

// Uploads are held in memory while they are checked, so everything about them is limited:
// without this, a few huge files would use up the server's memory
const memoryUpload = (maxMb) => multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxMb * MB, files: 1, fields: 20, fieldSize: 10 * 1024 }
});

module.exports = { memoryUpload };
