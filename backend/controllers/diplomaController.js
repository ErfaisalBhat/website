const DiplomaCertificate = require('../models/DiplomaCertificate');
const Signature = require('../models/Signature');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const csv = require('csv-parse');
const crypto = require('crypto');
const JSZip = require('jszip');
const { generateCertificatePDF, generateBulkCertificates } = require('../utils/certificateTemplate');
const path = require('path');
const fs = require('fs');
const { parseCertificateCSV } = require('../utils/csvTemplate');
const { uploadFileToDrive } = require('../utils/googleDriveUploader');
const { getDiplomaAccess } = require('../utils/onlineCertificatePayments');
const { toText, detectImage } = require('../utils/validation');

// ── Signature resolver ────────────────────────────────────────────────────────
// Resolves the correct Signature record for a given DiplomaCertificate.
// Priority:
//   1. The Signature that was stored on the cert at issuance (cert.signatureId)
//   2. The currently active Signature (fallback for certs issued before this feature)
const resolveSignatureForCert = async (cert) => {
  let sig = null;

  if (cert.signatureId) {
    sig = await Signature.findById(cert.signatureId);
  }

  // Fallback: cert was issued before Option A was implemented, or signatureId is stale
  if (!sig) {
    sig = await Signature.findOne({ isActive: true });
  }

  if (!sig) return { signaturePath: '', signatoryLabel: '' };

  return {
    signaturePath: path.join(__dirname, '..', sig.filePath),
    signatoryLabel: sig.signatoryLabel || ''
  };
};

// ── Date normalizer ───────────────────────────────────────────────────────────
// Converts any common date format into a canonical YYYYMMDD string so that
// stored dates (e.g. "18-09-2001" DD-MM-YYYY from CSV) always match what
// the browser date-picker sends ("2001-09-18" YYYY-MM-DD).
const normalizeDate = (d) => {
  if (!d) return '';
  const str = d.toString().trim();

  // YYYY-MM-DD or YYYY/MM/DD  (browser date input always sends this)
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}${isoMatch[2].padStart(2, '0')}${isoMatch[3].padStart(2, '0')}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY  (common CSV format)
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[3]}${dmyMatch[2].padStart(2, '0')}${dmyMatch[1].padStart(2, '0')}`;
  }

  // Fallback: strip all separators and return as-is
  return str.replace(/[-/]/g, '');
};

// An empty date never matches, or a diploma uploaded with "-" would open for anyone
const isSameDate = (a, b) => normalizeDate(a) !== '' && normalizeDate(a) === normalizeDate(b);

// Helper to parse "Obt/Max" strings
const parseMarks = (val) => {
  if (!val || val.toString().trim() === '' || val.toString().trim() === '-') {
    return { obt: null, max: null };
  }
  const parts = val.toString().split('/');
  if (parts.length === 2) {
    const obt = parseFloat(parts[0].trim());
    const max = parseFloat(parts[1].trim());
    return {
      obt: isNaN(obt) ? null : obt,
      max: isNaN(max) ? null : max
    };
  }
  return { obt: null, max: null };
};

// Validate a paper and calculate result
const calculatePaperResult = (paperCode, paperName, iaVal, thVal, prVal) => {
  const ia = parseMarks(iaVal);
  const th = parseMarks(thVal);
  const pr = parseMarks(prVal);

  let paperObt = 0;
  let paperMax = 0;
  let passed = true;
  let componentsChecked = 0;

  if (th.max !== null && th.obt !== null) {
    componentsChecked++;
    paperObt += th.obt;
    paperMax += th.max;
    if (th.max > 0 && (th.obt / th.max) < 0.40) passed = false;
  }

  if (ia.max !== null && ia.obt !== null) {
    componentsChecked++;
    paperObt += ia.obt;
    paperMax += ia.max;
    if (ia.max > 0 && (ia.obt / ia.max) < 0.40) passed = false;
  }

  if (pr.max !== null && pr.obt !== null) {
    componentsChecked++;
    paperObt += pr.obt;
    paperMax += pr.max;
    if (pr.max > 0 && (pr.obt / pr.max) < 0.40) passed = false;
  }

  if (componentsChecked > 0) {
    if (paperMax > 0 && (paperObt / paperMax) < 0.40) passed = false;
  } else {
    // If no marks at all, we don't count it as failed unless required
  }

  return {
    code: paperCode || '',
    name: paperName || '',
    ia: iaVal || '-',
    th: thVal || '-',
    pr: prVal || '-',
    obt: paperObt,
    max: paperMax,
    status: componentsChecked > 0 ? (passed ? 'Pass' : 'E.R.') : '-'
  };
};

// Upload and Parse Diploma CSV
const uploadDiplomas = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const programmeName = (req.body && req.body.programmeName) ? req.body.programmeName.trim() : '';

    const { valid, errors } = await parseCertificateCSV(req.file.buffer);

    if (errors.length > 0 && valid.length === 0) {
      return res.status(200).json({
        message: 'CSV file validation failed.',
        processedCount: 0,
        failedCount: errors.length,
        errors
      });
    }

    const processed = [];

    // Find the current highest sequence number for each academicYear across all records
    // Cache it per year so the whole batch stays consistent without extra DB hits per row

    const seqCache = {};

    // Snapshot the currently active signature once for the whole batch.
    // Every certificate issued in this upload will reference this signature,
    // so old certificates will always regenerate with the original signatory.
    const activeSigAtIssuance = await Signature.findOne({ isActive: true });
    const issuedSignatureId = activeSigAtIssuance ? activeSigAtIssuance._id : null;

    const getNextSeq = async (academicYear) => {
      if (seqCache[academicYear] === undefined) {
        // Find the highest existing sequence number for this year prefix
        // Cert format: "2026-27/ROLLNO/001"
        const prefix = `${academicYear}/`;
        const escapedPrefix = prefix.replace(/[-[\]/{}()*+?.\\^$|]/g, '\\$&');
        const last = await DiplomaCertificate.findOne({
          certificateNo: { $regex: `^${escapedPrefix}` }
        }).sort({ certificateNo: -1 });

        let lastSeq = 0;
        if (last) {
          const parts = last.certificateNo.split('/');
          const seq = parseInt(parts[parts.length - 1], 10);
          if (!isNaN(seq)) lastSeq = seq;
        }
        seqCache[academicYear] = lastSeq;
      }
      seqCache[academicYear] += 1;
      return seqCache[academicYear];
    };

    for (const item of valid) {
      const {
        rollNo,
        dateOfBirth,
        candidateName,
        fatherName,
        courseName,
        semester,
        part,
        examSession,
        examFlag,
        academicYear,
        dateOfResult,
        papers,
        totalMax,
        totalObtained,
        division
      } = item;

      // ── Auto-generate certificate number: "2026-27/ROLLNO/001" ──
      const seqNum = await getNextSeq(academicYear);
      const certificateNumber = `${academicYear}/${rollNo}/${String(seqNum).padStart(3, '0')}`;

      // Prepare marksData JSON matching certificateTemplate.js
      const marksData = {
        rollNo,
        dob: dateOfBirth,
        name: candidateName,
        fatherName,
        courseName,
        semester,
        part,
        session: examSession,
        examFlag,
        academicYear,
        dateOfResult,
        papers,
        overallObt: totalObtained,
        overallMax: totalMax,
        division
      };

      const marksHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(marksData))
        .digest('hex');

      try {
        // Keep only one certificate per roll number & semester
        await DiplomaCertificate.findOneAndDelete({ rollNo, semester });

        const newCert = await DiplomaCertificate.create({
          certificateNo: certificateNumber,
          rollNo,
          candidateName,
          fatherName,
          dateOfBirth,
          programmeName,
          courseName,
          semester,
          academicYear,
          division,
          marksHash,
          marksData,
          signatureId: issuedSignatureId   // ← snapshot at issuance
        });

        processed.push(newCert);
      } catch (dbErr) {
        errors.push({
          row: 0,
          rollNo,
          error: `Database write error: ${dbErr.message}`
        });
      }
    }

    res.status(200).json({
      message: `Successfully processed ${processed.length} certificates. ${errors.length} rows failed.`,
      processedCount: processed.length,
      failedCount: errors.length,
      errors
    });
  } catch (error) {
    console.error('Diploma Upload Error:', error);
    res.status(500).json({ message: 'Internal server error', error: error.message });
  }
};

// List all generated Diploma Certificates
const listDiplomas = async (req, res) => {
  try {
    const certs = await DiplomaCertificate.find().sort({ createdAt: -1 });
    res.status(200).json(certs);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch certificates', error: error.message });
  }
};

// Public Certificate Verification Endpoint
const verifyDiploma = async (req, res) => {
  try {
    const { certificateNo } = req.params;
    const cert = await DiplomaCertificate.findOne({ certificateNo });

    if (!cert) {
      return res.status(404).json({ message: 'Certificate not found' });
    }

    // Verify tampering
    const currentHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(cert.marksData))
      .digest('hex');

    const isValid = (currentHash === cert.marksHash);

    res.status(200).json({
      certificateNo: cert.certificateNo,
      candidateName: cert.candidateName,
      rollNo: cert.rollNo,
      courseName: cert.courseName,
      semester: cert.semester,
      academicYear: cert.academicYear,
      division: cert.division,
      issuedAt: cert.issuedAt,
      // Never add marksData here: it holds the date of birth, which is the student's password
      isValid: isValid ? 'Valid ✓' : 'Tampered ✗'
    });
  } catch (error) {
    res.status(500).json({ message: 'Verification failed', error: error.message });
  }
};

// Public Student Self-service Lookup
const studentDownload = async (req, res) => {
  try {
    const rollNo = toText(req.body.rollNo);
    const dateOfBirth = toText(req.body.dateOfBirth);
    if (!rollNo || !dateOfBirth) {
      return res.status(400).json({ message: 'Roll Number and Date of Birth are required' });
    }

    const certs = await DiplomaCertificate.find({ rollNo });

    if (!certs.length) {
      return res.status(404).json({ message: 'No diploma certificates found for this Roll Number' });
    }

    const matchedCert = certs.find(c => isSameDate(c.dateOfBirth, dateOfBirth));

    if (!matchedCert) {
      return res.status(401).json({ message: 'Invalid Date of Birth' });
    }

    // The certificate itself is only sent once it can be downloaded
    const access = await getDiplomaAccess(matchedCert);
    if (!access.allowed) {
      return res.status(402).json({
        requiresPayment: true,
        fee: access.fee,
        message: access.message,
        _id: matchedCert._id,
        rollNo: matchedCert.rollNo,
        candidateName: matchedCert.candidateName
      });
    }

    // Allows this browser to save a copy of the PDF, without the date of birth being sent again
    const copyToken = jwt.sign({ diplomaId: matchedCert._id }, process.env.JWT_SECRET, { expiresIn: '1d' });
    res.status(200).json({ ...matchedCert.toJSON(), copyToken });
  } catch (error) {
    res.status(500).json({ message: 'Lookup failed', error: error.message });
  }
};

// Public: Verify diploma by Roll No + DOB (same window as degree verification)
const verifyDiplomaByRollAndDob = async (req, res) => {
  try {
    const rollNo = toText(req.body.rollNo);
    const dateOfBirth = toText(req.body.dateOfBirth);
    if (!rollNo || !dateOfBirth) {
      return res.status(400).json({ message: 'Roll Number and Date of Birth are required' });
    }

    const certs = await DiplomaCertificate.find({ rollNo });
    if (!certs.length) {
      return res.status(404).json({ message: 'No diploma certificate found for this Roll Number' });
    }

    const cert = certs.find(c => isSameDate(c.dateOfBirth, dateOfBirth));

    if (!cert) {
      return res.status(401).json({ message: 'Date of Birth does not match our records' });
    }

    // Verify hash integrity
    const currentHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(cert.marksData))
      .digest('hex');

    res.status(200).json({
      certificateType: 'diploma',
      certificateNo: cert.certificateNo,
      candidateName: cert.candidateName,
      rollNo: cert.rollNo,
      programmeName: cert.programmeName || '',
      courseName: cert.courseName,
      semester: cert.semester,
      academicYear: cert.academicYear,
      division: cert.division,
      issuedAt: cert.issuedAt,
      isValid: currentHash === cert.marksHash ? 'Valid ✓' : 'Tampered ✗',
    });
  } catch (error) {
    res.status(500).json({ message: 'Verification failed', error: error.message });
  }
};


// Bulk ZIP generator endpoint (generates actual PDFs using Puppeteer)
const bulkDownload = async (req, res) => {
  try {
    const certs = await DiplomaCertificate.find();
    if (!certs.length) {
      return res.status(404).json({ message: 'No certificates found' });
    }

    const bgImagePath = path.join(__dirname, '../../frontend/public/Blue.png');
    const outDir = path.join(__dirname, `../uploads/bulk_${Date.now()}`);

    // Resolve the correct signature per certificate (each may have been issued
    // under a different signatory). Run in parallel for speed.
    const studentsData = await Promise.all(certs.map(async (cert) => {
      const { signaturePath, signatoryLabel } = await resolveSignatureForCert(cert);
      return {
        rollNo: cert.rollNo,
        candidateName: cert.candidateName,
        fatherName: cert.fatherName,
        courseName: cert.courseName,
        semester: cert.semester,
        part: cert.marksData?.part || 'I',
        examSession: cert.marksData?.session || '',
        examFlag: cert.marksData?.examFlag || '',
        academicYear: cert.academicYear,
        dateOfResult: cert.marksData?.dateOfResult || '',
        certificateNumber: cert.certificateNo,
        papers: cert.marksData?.papers || [],
        totalMax: cert.marksData?.overallMax || 0,
        totalObtained: cert.marksData?.overallObt || 0,
        division: cert.division,
        signatureImage: signaturePath,
        signatoryLabel: signatoryLabel
      };
    }));

    const pdfPaths = await generateBulkCertificates(studentsData, bgImagePath, outDir);

    // --- Upload each PDF to Google Drive ---
    for (let i = 0; i < pdfPaths.length; i++) {
      const pdfPath = pdfPaths[i];
      const cert = certs[i];
      try {
        const pdfBuffer = fs.readFileSync(pdfPath);
        const fileName = path.basename(pdfPath);
        const { fileId, webViewLink } = await uploadFileToDrive({
          buffer: pdfBuffer,
          mimeType: 'application/pdf',
          fileName,
          folderId: process.env.GOOGLE_DRIVE_DIPLOMA_FOLDER_ID
        });
        cert.driveFileId = fileId;
        cert.driveUrl = webViewLink;
        await cert.save();
        console.log(`✅ Bulk Drive upload: ${fileName} → ${webViewLink}`);
      } catch (driveErr) {
        console.error(`⚠️ Drive upload failed for ${path.basename(pdfPath)}:`, driveErr.message);
      }
    }
    // --- End Drive Upload ---

    const zip = new JSZip();
    pdfPaths.forEach(pdfPath => {
      const filename = path.basename(pdfPath);
      const fileBuffer = fs.readFileSync(pdfPath);
      zip.file(filename, fileBuffer);
    });

    const content = await zip.generateAsync({ type: 'nodebuffer' });

    // Clean up temp directory
    pdfPaths.forEach(pdfPath => {
      try {
        fs.unlinkSync(pdfPath);
      } catch (e) {}
    });
    try {
      fs.rmdirSync(outDir);
    } catch (e) {}

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename=diploma_certificates.zip');
    res.send(content);
  } catch (error) {
    console.error('ZIP bulk generation failed:', error);
    res.status(500).json({ message: 'ZIP generation failed', error: error.message });
  }
};

// Generate and Download single PDF
const downloadDiplomaPDF = async (req, res) => {
  try {
    const { id } = req.params;
    const cert = await DiplomaCertificate.findById(id);
    if (!cert) {
      return res.status(404).json({ message: 'Certificate not found' });
    }

    const bgImagePath = path.join(__dirname, '../../frontend/public/Blue.png');
    // Not named after the roll number: that comes from the uploaded CSV, and "../" in it
    // would write the file into another folder
    const outputPath = path.join(__dirname, `../uploads/${cert._id}_Diploma.pdf`);

    // Use the signature that was active at issuance, not the current one
    const { signaturePath, signatoryLabel } = await resolveSignatureForCert(cert);

    const studentData = {
      rollNo: cert.rollNo,
      candidateName: cert.candidateName,
      fatherName: cert.fatherName,
      courseName: cert.courseName,
      semester: cert.semester,
      part: cert.marksData?.part || 'I',
      examSession: cert.marksData?.session || '',
      examFlag: cert.marksData?.examFlag || '',
      academicYear: cert.academicYear,
      dateOfResult: cert.marksData?.dateOfResult || '',
      certificateNumber: cert.certificateNo,
      papers: cert.marksData?.papers || [],
      totalMax: cert.marksData?.overallMax || 0,
      totalObtained: cert.marksData?.overallObt || 0,
      division: cert.division,
      signatureImage: signaturePath,
      signatoryLabel: signatoryLabel
    };

    await generateCertificatePDF(studentData, bgImagePath, outputPath);

    // --- Upload to Google Drive ---
    try {
      const pdfBuffer = fs.readFileSync(outputPath);
      const fileName = `${cert.rollNo}_${cert.candidateName.replace(/\s+/g, '_')}_Diploma.pdf`;
      const { fileId, webViewLink } = await uploadFileToDrive({
        buffer: pdfBuffer,
        mimeType: 'application/pdf',
        fileName,
        folderId: process.env.GOOGLE_DRIVE_DIPLOMA_FOLDER_ID
      });
      // Persist Drive info on the certificate record
      cert.driveFileId = fileId;
      cert.driveUrl = webViewLink;
      await cert.save();
      console.log(`✅ Diploma PDF uploaded to Drive: ${webViewLink}`);
    } catch (driveErr) {
      console.error('⚠️ Drive upload failed (PDF will still download):', driveErr.message);
    }
    // --- End Drive Upload ---

    res.download(outputPath, `${cert.rollNo}_${cert.candidateName.replace(/\s+/g, '_')}_Diploma.pdf`, (err) => {
      if (err) {
        console.error('File download error:', err);
      }
      try {
        fs.unlinkSync(outputPath);
      } catch (unlinkErr) {}
    });
  } catch (error) {
    console.error('PDF generation error:', error);
    res.status(500).json({ message: 'PDF generation failed', error: error.message });
  }
};

// Delete single certificate
const deleteDiploma = async (req, res) => {
  try {
    const { id } = req.params;
    await DiplomaCertificate.findByIdAndDelete(id);
    res.status(200).json({ message: 'Certificate deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Delete failed', error: error.message });
  }
};

// Delete only the selected diploma certificates
const deleteSelectedDiplomas = async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ message: 'No certificates selected' });
    }
    if (!ids.every(id => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ message: 'Invalid certificate ID in selection' });
    }

    const { deletedCount } = await DiplomaCertificate.deleteMany({ _id: { $in: ids } });
    if (deletedCount === 0) {
      return res.status(404).json({ message: 'Selected certificates not found. They may already be deleted.' });
    }

    res.status(200).json({ message: `${deletedCount} certificate(s) deleted successfully`, deletedCount });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting selected certificates', error: error.message });
  }
};

// Upload Authorized Signature (PNG only)
const uploadSignature = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    // Verify MIME content-type and extension
    const mimeType = req.file.mimetype;
    const extension = path.extname(req.file.originalname).toLowerCase();

    if (mimeType !== 'image/png' || extension !== '.png' || detectImage(req.file.buffer)?.ext !== 'png') {
      return res.status(400).json({ message: 'Only PNG images are allowed' });
    }

    const filename = `signature-${Date.now()}.png`;
    const uploadPath = path.join(__dirname, '../uploads', filename);

    // Ensure uploads directory exists
    const uploadsDir = path.dirname(uploadPath);
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }

    fs.writeFileSync(uploadPath, req.file.buffer);
    const filePath = `uploads/${filename}`;

    // Deactivate previous active signatures
    await Signature.updateMany({ isActive: true }, { isActive: false });

    const newSignature = await Signature.create({
      filePath: filePath,
      signatoryLabel: req.body.signatoryLabel || 'O.S.D. (Examination)',
      isActive: true,
      uploadedBy: req.user._id
    });

    res.status(200).json(newSignature);
  } catch (error) {
    console.error('Signature Upload Error:', error);
    res.status(500).json({ message: 'Signature upload failed', error: error.message });
  }
};

// Get current active signature
const getActiveSignature = async (req, res) => {
  try {
    const activeSig = await Signature.findOne({ isActive: true });
    res.status(200).json(activeSig || null);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch signature', error: error.message });
  }
};

// Public: Resolve the correct signature for a specific certificate.
// Returns { filePath, signatoryLabel } using the stored signatureId, with
// fallback to the current active signature for older records.
const getSignatureForCert = async (req, res) => {
  try {
    const { id } = req.params;
    const cert = mongoose.isValidObjectId(id) && await DiplomaCertificate.findById(id).select('signatureId');
    if (!cert) {
      return res.status(404).json({ message: 'Certificate not found' });
    }
    const { signaturePath, signatoryLabel } = await resolveSignatureForCert(cert);
    // signaturePath is an absolute disk path — convert to a relative API path
    // so the frontend can fetch it via the /uploads static route.
    const relPath = signaturePath
      ? 'uploads/' + require('path').basename(signaturePath)
      : '';
    res.status(200).json({ filePath: relPath, signatoryLabel });
  } catch (error) {
    res.status(500).json({ message: 'Failed to resolve signature', error: error.message });
  }
};

// Deactivate signature
const deactivateSignature = async (req, res) => {
  try {
    const { id } = req.params;
    await Signature.findByIdAndUpdate(id, { isActive: false });
    res.status(200).json({ message: 'Signature deactivated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Deactivation failed', error: error.message });
  }
};

// Dedicated Drive-upload endpoint (returns JSON, no file stream)
// Called fire-and-forget from the frontend on Print Preview clicks.
const saveToDrive = async (req, res) => {
  try {
    const { id } = req.params;
    const cert = await DiplomaCertificate.findById(id);
    if (!cert) {
      return res.status(404).json({ message: 'Certificate not found' });
    }

    const bgImagePath = path.join(__dirname, '../../frontend/public/Blue.png');
    // Use a unique temp filename to avoid collisions from concurrent requests
    const outputPath = path.join(__dirname, `../uploads/${cert._id}_${Date.now()}_drive.pdf`);

    // Use the signature that was active at issuance, not the current one
    const { signaturePath, signatoryLabel } = await resolveSignatureForCert(cert);

    const studentData = {
      rollNo: cert.rollNo,
      candidateName: cert.candidateName,
      fatherName: cert.fatherName,
      courseName: cert.courseName,
      semester: cert.semester,
      part: cert.marksData?.part || 'I',
      examSession: cert.marksData?.session || '',
      examFlag: cert.marksData?.examFlag || '',
      academicYear: cert.academicYear,
      dateOfResult: cert.marksData?.dateOfResult || '',
      certificateNumber: cert.certificateNo,
      papers: cert.marksData?.papers || [],
      totalMax: cert.marksData?.overallMax || 0,
      totalObtained: cert.marksData?.overallObt || 0,
      division: cert.division,
      signatureImage: signaturePath,
      signatoryLabel: signatoryLabel
    };

    await generateCertificatePDF(studentData, bgImagePath, outputPath);

    const pdfBuffer = fs.readFileSync(outputPath);
    const fileName = `${cert.rollNo}_${cert.candidateName.replace(/\s+/g, '_')}_Diploma.pdf`;

    const { fileId, webViewLink } = await uploadFileToDrive({
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      fileName,
      folderId: process.env.GOOGLE_DRIVE_DIPLOMA_FOLDER_ID
    });

    cert.driveFileId = fileId;
    cert.driveUrl = webViewLink;
    await cert.save();

    // Clean up temp file
    try { fs.unlinkSync(outputPath); } catch (e) {}

    console.log(`✅ Drive save (preview): ${fileName} → ${webViewLink}`);
    return res.status(200).json({ fileId, driveUrl: webViewLink });
  } catch (error) {
    console.error('saveToDrive error:', error.message);
    return res.status(500).json({ message: 'Drive upload failed', error: error.message });
  }
};

module.exports = {
  isSameDate,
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
};
