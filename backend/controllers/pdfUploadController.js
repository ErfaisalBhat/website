const { uploadFileToDrive, createFileOnDrive } = require('../utils/googleDriveUploader');
const Result = require('../models/Result');
const DiplomaCertificate = require('../models/DiplomaCertificate');
const crypto = require('crypto');
const { fail, handle, requireId } = require('./physicalCertificateController');
const { memoryUpload } = require('../middleware/uploads');
const { isPdf } = require('../utils/validation');

/**
 * Computes a stable content hash by stripping volatile PDF metadata
 * (CreationDate, ModDate, random ID) so re-downloads of identical
 * visual content produce the same hash.
 *
 * Optimised: metadata lives in the last ~2 KB of a PDF, so we only
 * convert that tail to a string for regex stripping, while the bulk
 * of the buffer is hashed directly.
 */
function computeStableHash(buffer) {
  // PDF metadata is near the end. Strip it from the tail only.
  const TAIL_SIZE = Math.min(4096, buffer.length);
  const headEnd = buffer.length - TAIL_SIZE;

  const tail = buffer.slice(headEnd).toString('binary')
    .replace(/\/CreationDate \(D:.*?\)/g, '')
    .replace(/\/ModDate \(D:.*?\)/g, '')
    .replace(/\/ID \[\\<.*?\\>\s*\\<.*?\\>\\]/g, '');

  const hash = crypto.createHash('md5');
  if (headEnd > 0) hash.update(buffer.slice(0, headEnd));
  hash.update(tail, 'binary');
  return hash.digest('hex');
}

// The routes check who is asking before this runs, so strangers can't send large files
const receivePdf = memoryUpload(20).single('file');

// Files are named from our own records, never from what the browser sends
const requirePdf = (file) => {
  if (!file) throw fail(400, 'No PDF file uploaded');
  if (!isPdf(file.buffer)) throw fail(400, 'Only PDF files can be saved');
};

// ── Degree ───────────────────────────────────────────────────────────────────
// SAVE RULE:
//   • Same rollNo + same course (same resultId) → saved ONCE, never again
//   • Same rollNo + different course            → saved separately (different resultId)
//   • html2canvas always gives different binary, so hash-based dedup is
//     replaced by a simple "already saved" flag: certificateDriveLatestHash

const saveDegreePdf = handle(async (req, res) => {
  requirePdf(req.file);

  // Only the student's own result: the roll number comes from their login
  const { rollNo, enrolmentNo } = req.student;
  const result = await Result
    .findOne({ _id: requireId(req.body.resultId), rollNo, enrolmentNo, status: 'approved' })
    .select('certificateDriveLatestHash certificateNo rollNo');
  if (!result) throw fail(404, 'Certificate not found');

  if (result.certificateDriveLatestHash) {
    return res.json({ message: 'Certificate already saved (skipped duplicate upload)', alreadySaved: true });
  }

  const fileName = `${result.rollNo}_${result.certificateNo || result._id}.pdf`;
  const driveResult = await createFileOnDrive({
    buffer:   req.file.buffer,
    mimeType: 'application/pdf',
    fileName,
    folderId: process.env.GOOGLE_DRIVE_CERTIFICATE_FOLDER_ID || process.env.GOOGLE_DRIVE_FOLDER_ID
  });

  // Mark as saved — use a non-null hash value so the flag is set
  const savedHash = computeStableHash(req.file.buffer);
  await Result.findByIdAndUpdate(result._id, {
    $push: {
      certificateDriveVersions: {
        fileId:     driveResult.fileId,
        hash:       savedHash,
        fileName,
        uploadedAt: new Date()
      }
    },
    $set: { certificateDriveLatestHash: savedHash }
  });

  console.log(`[pdfUploadController] Saved to Drive. FileId: ${driveResult.fileId}, Result: ${result._id}`);
  res.json({ message: 'PDF uploaded to Google Drive successfully' });
});

// ── Diploma ──────────────────────────────────────────────────────────────────

const saveDiplomaPdf = handle(async (req, res) => {
  requirePdf(req.file);

  const cert = await DiplomaCertificate.findById(req.diplomaId).select('rollNo');
  if (!cert) throw fail(404, 'Certificate not found');

  await uploadFileToDrive({
    buffer: req.file.buffer,
    mimeType: 'application/pdf',
    fileName: `${cert.rollNo}.pdf`,
    folderId: process.env.GOOGLE_DRIVE_DIPLOMA_FOLDER_ID || process.env.GOOGLE_DRIVE_FOLDER_ID
  });
  res.json({ message: 'PDF uploaded to Google Drive successfully' });
});

module.exports = { receivePdf, saveDegreePdf, saveDiplomaPdf };
