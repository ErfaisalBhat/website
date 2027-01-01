const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect, admin } = require('../middleware/authMiddleware');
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

const { uploadCertificatePdf } = require('../controllers/pdfUploadController');
const { getDiplomaApplication, applyForDiploma } = require('../controllers/physicalCertificateController');
const { payForDiploma } = require('../controllers/onlineCertificateController');

const storage = multer.memoryStorage();
const upload = multer({ storage });

// Public endpoints
router.get('/verify/:certificateNo(*)', verifyDiploma);
router.post('/verify-by-credentials', verifyDiplomaByRollAndDob);
router.post('/student-download', studentDownload);
router.get('/student-download-pdf/:id', downloadDiplomaPDF);
router.post('/save-certificate-to-drive', upload.single('file'), uploadCertificatePdf);
router.get('/active-signature', getActiveSignature);
router.get('/cert-signature/:id', getSignatureForCert);   // ← signature for a specific cert
router.post('/physical-certificate/status', getDiplomaApplication);
router.post('/physical-certificate/apply', applyForDiploma);
router.post('/online-certificate/pay', payForDiploma);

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
router.delete('/signature/:id', protect, admin, deactivateSignature);
router.post('/signature/:id/deactivate', protect, admin, deactivateSignature);

module.exports = router;
