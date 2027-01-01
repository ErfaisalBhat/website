const express = require('express');
const { verifyStudent, getStudentResults, generateCertificate, verifyCertificate } = require('../controllers/studentController');
const { protectStudent } = require('../middleware/authMiddleware');
const { limitDegreeLogin } = require('../middleware/rateLimiters');
const { receivePdf, saveDegreePdf } = require('../controllers/pdfUploadController');
const { getDegreeApplications, applyForDegree } = require('../controllers/physicalCertificateController');
const { payForDegree } = require('../controllers/onlineCertificateController');

const router = express.Router();

// Public route for student verification/login
router.post('/verify', limitDegreeLogin, verifyStudent);

// Public route for certificate verification by any user
router.get('/verify/:certificateNo(*)', verifyCertificate);

// Protected routes - require student token
router.get('/results', protectStudent, getStudentResults);
router.get('/certificate/:resultId', protectStudent, generateCertificate);
router.post('/save-certificate-to-drive', protectStudent, receivePdf, saveDegreePdf);
router.get('/physical-certificates', protectStudent, getDegreeApplications);
router.post('/physical-certificates', protectStudent, applyForDegree);
router.post('/online-certificate/pay', protectStudent, payForDegree);

module.exports = router;