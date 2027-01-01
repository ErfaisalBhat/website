const express = require('express');
const router = express.Router();
const { protect, admin, protectDiplomaCopy } = require('../middleware/authMiddleware');
const { limitDiplomaLookup } = require('../middleware/rateLimiters');
const { memoryUpload } = require('../middleware/uploads');
const {
  uploadDiplomas,
  listDiplomas,
  verifyDiploma,
  verifyDiplomaByRollAndDob,
  studentDownload,
  bulkDownload,
  downloadDiplomaPDF,
  deleteDiploma,
  deleteSelectedDiplomas,
  uploadSignature,
  getActiveSignature,
  getSignatureForCert,
  deactivateSignature,
  saveToDrive
} = require('../controllers/diplomaController');

const { receivePdf, saveDiplomaPdf } = require('../controllers/pdfUploadController');
const { getDiplomaApplication, applyForDiploma } = require('../controllers/physicalCertificateController');
const { payForDiploma } = require('../controllers/onlineCertificateController');

const upload = memoryUpload(15);

// Public endpoints
router.get('/verify/:certificateNo(*)', verifyDiploma);
router.post('/verify-by-credentials', limitDiplomaLookup, verifyDiplomaByRollAndDob);
router.post('/student-download', limitDiplomaLookup, studentDownload);
router.post('/save-certificate-to-drive', protectDiplomaCopy, receivePdf, saveDiplomaPdf);
router.get('/cert-signature/:id', getSignatureForCert);   // ← signature for a specific cert
router.post('/physical-certificate/status', limitDiplomaLookup, getDiplomaApplication);
router.post('/physical-certificate/apply', limitDiplomaLookup, applyForDiploma);
router.post('/online-certificate/pay', limitDiplomaLookup, payForDiploma);

// Admin-only endpoints
router.post('/upload', protect, admin, upload.single('file'), uploadDiplomas);
router.get('/list', protect, admin, listDiplomas);
router.get('/bulk-download', protect, admin, bulkDownload);
router.get('/download/:id', protect, admin, downloadDiplomaPDF);
router.post('/save-to-drive/:id', protect, admin, saveToDrive);
router.post('/delete-selected', protect, admin, deleteSelectedDiplomas);
router.delete('/:id', protect, admin, deleteDiploma);

// Signature management endpoints
router.post('/signature', protect, admin, upload.single('file'), uploadSignature);
router.get('/signature', protect, admin, getActiveSignature);
router.get('/active-signature', protect, admin, getActiveSignature);
router.delete('/signature/:id', protect, admin, deactivateSignature);
router.post('/signature/:id/deactivate', protect, admin, deactivateSignature);

module.exports = router;
