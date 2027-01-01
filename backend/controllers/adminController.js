const User = require('../models/User');
const Result = require('../models/Result');
const FileUpload = require('../models/FileUpload');
const CertificateSignature = require('../models/CertificateSignature');
const { processCSV, processExcel } = require('../utils/fileParser');
const mailSender = require('../utils/mailSender');
const mongoose = require('mongoose');
const crypto = require('crypto');
const { uploadFileToDrive, deleteFileFromDrive } = require('../utils/googleDriveUploader');
const { detectImage, passwordProblem, escapeHtml } = require('../utils/validation');

const IMAGE_TYPES_MESSAGE = 'Please upload a JPG, PNG or WebP image';

// Adds the staff member a batch belongs to. Only these fields: the whole record would
// include the password hash.
const withStaffMember = (as) => [
  {
    $lookup: {
      from: 'users',
      let: { staffId: '$uploadedBy' },
      pipeline: [
        { $match: { $expr: { $eq: ['$_id', '$$staffId'] } } },
        { $project: { name: 1, email: 1, role: 1 } }
      ],
      as
    }
  },
  { $unwind: { path: `$${as}`, preserveNullAndEmptyArrays: true } }
];

// Admin uploads student data -> Creates "draft" results
const uploadStudents = async (req, res) => {
  try {
    if (!req.file) return res.status(201).json({ message: 'No file uploaded' });
    const { subject } = req.body;
    if (!subject) return res.status(201).json({ message: 'Subject is required' });

    console.log(`Starting upload for subject: ${subject}, file: ${req.file.originalname}`);

    const batchId = `BATCH-${Date.now()}`;
    const batchName = `${subject}`;
    const distinctBatchIds = await Result.distinct('batchId');
    const batchSeq = distinctBatchIds.length + 1;

    let parsedResults = [];
    try {
      if (req.file.mimetype === 'text/csv' || req.file.originalname.toLowerCase().endsWith('.csv')) {
        parsedResults = await processCSV(req.file.buffer);
      } else {
        parsedResults = await processExcel(req.file.buffer);
      }
    } catch (parseErr) {
      console.error('Parsing Error:', parseErr);
      return res.status(201).json({ message: 'Error parsing file. Ensure it is a valid CSV or Excel file.', error: parseErr.message });
    }

    if (!parsedResults.length) {
      return res.status(201).json({ message: 'No valid student data found. Please check your file format.' });
    }

    // Store raw file
    await FileUpload.create({
      batchId,
      fileName: req.file.originalname,
      fileContent: req.file.buffer,
      fileType: req.file.mimetype,
      uploadedBy: req.user._id
    });

    const resultsToInsert = [];
    
    // Process students — always create fresh User records per batch so photos never carry over
    for (const data of parsedResults) {
      // Generate a batch-scoped unique email so each upload is completely independent
      const batchEmail = `${data.email.split('@')[0]}_${batchId}@student.com`;
      // Never used to log in: students sign in with roll number + date of birth
      const password = crypto.randomBytes(24).toString('hex');

      let student;
      try {
        student = await User.create({
          name: data.candidateNameEnglish || data.email.split('@')[0],
          email: batchEmail,
          password,
          role: 'student',
          dateOfBirth: data.dateOfBirth,
          rollNo: data.rollNo || data.email.split('@')[0]
          // profileImageId intentionally NOT set — fresh upload = no photo
        });
      } catch (createErr) {
        throw createErr;
      }

      resultsToInsert.push({
        ...data,
        student: student._id,
        subject,
        batchId,
        batchName,
        batchSeq,
        uploadedBy: req.user._id,
        status: 'draft'
      });
    }

    const savedResults = await Result.insertMany(resultsToInsert);

    res.status(201).json({ 
      batchId, 
      batchName, 
      count: savedResults.length,
      message: `Successfully uploaded ${savedResults.length} students and created draft batch.`
    });
  } catch (error) {
    console.error('Upload Error:', error);
    res.status(500).json({ message: 'Error uploading students', error: error.message });
  }
};

const assignBatch = async (req, res) => {
  try {
    const { batchId, teacherId } = req.body;
    await Result.updateMany({ batchId }, { uploadedBy: teacherId });
    res.json({ message: 'Batch assigned to teacher successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error assigning batch', error: error.message });
  }
};

const getDraftBatches = async (req, res) => {
  try {
    const batches = await Result.aggregate([
      { $match: { status: 'draft' } },
      {
        $group: {
          _id: '$batchId',
          batchName: { $first: '$batchName' },
          subject: { $first: '$subject' },
          uploadedBy: { $first: '$uploadedBy' },
          createdAt: { $first: '$createdAt' },
          batchSeq: { $first: '$batchSeq' },
          submittedAt: { $first: '$submittedAt' },
          approvedAt: { $first: '$approvedAt' },
          studentCount: { $sum: 1 }
        }
      },
      ...withStaffMember('uploader'),
      { $sort: { createdAt: -1 } }
    ]);
    res.json(batches);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching draft batches', error: error.message });
  }
};

const getPendingResults = async (req, res) => {
  try {
    const batches = await Result.aggregate([
      { $match: { status: 'pending' } },
      {
        $group: {
          _id: '$batchId',
          batchName: { $first: '$batchName' },
          subject: { $first: '$subject' },
          uploadedBy: { $first: '$uploadedBy' },
          createdAt: { $first: '$createdAt' },
          batchSeq: { $first: '$batchSeq' },
          submittedAt: { $first: '$submittedAt' },
          approvedAt: { $first: '$approvedAt' },
          studentCount: { $sum: 1 }
        }
      },
      ...withStaffMember('teacher'),
      { $sort: { createdAt: -1 } }
    ]);
    res.json(batches);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching pending results', error: error.message });
  }
};

const getApprovedBatches = async (req, res) => {
  try {
    const batches = await Result.aggregate([
      { $match: { status: { $in: ['approved', 'disapproved'] } } },
      {
        $group: {
          _id: '$batchId',
          batchName: { $first: '$batchName' },
          subject: { $first: '$subject' },
          uploadedBy: { $first: '$uploadedBy' },
          createdAt: { $first: '$createdAt' },
          submittedAt: { $first: '$submittedAt' },
          approvedAt: { $first: '$approvedAt' },
          disapprovedAt: { $first: '$disapprovedAt' },
          status: { $first: '$status' },
          studentCount: { $sum: 1 }
        }
      },
      ...withStaffMember('teacher'),
      { $sort: { createdAt: -1 } }
    ]);
    res.json(batches);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching approved batches', error: error.message });
  }
};

const deleteApprovedBatch = async (req, res) => {
  try {
    const { batchId } = req.params;
    
    // Find all results in this batch to get student IDs
    const results = await Result.find({ batchId, status: { $in: ['approved', 'disapproved'] } });
    const studentIds = results.map(r => r.student);

    // Delete all results in this batch first
    await Result.deleteMany({ batchId, status: { $in: ['approved', 'disapproved'] } });
    
    // Delete the associated file upload
    await FileUpload.deleteOne({ batchId });

    // For each student, check if they have any OTHER results. If not, delete the student.
    if (studentIds.length > 0) {
      for (const sId of studentIds) {
        const remainingResults = await Result.countDocuments({ student: sId });
        if (remainingResults === 0) {
          await User.findByIdAndDelete(sId);
        }
      }
    }

    res.json({ message: ' records deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting approved batch', error: error.message });
  }
};

const approveBatch = async (req, res) => {
  try {
    const { batchId } = req.params;

    // Check if all students in the batch have photos uploaded
    const results = await Result.find({ batchId }).populate('student');
    const missingPhotos = results.filter(r => !r.student || !r.student.profileImageId);
    if (missingPhotos.length > 0) {
      return res.status(400).json({ message: `Cannot approve batch. ${missingPhotos.length} student(s) missing photos.` });
    }

    // ── Snapshot active signatures at approval time ──────────────────────────
    // Permanently locks the current active sigs into every result in this batch.
    // Even if sigs change/deactivate later, these results always use the snapshot.
    // Roles in DB: left='Controller of Examination', right='O.S.D. (Examination)'
    const activeSignatures = await CertificateSignature.find({ isActive: true });
    const controllerSig = activeSignatures.find(s => s.role === 'Controller of Examination');
    const authSig       = activeSignatures.find(s => s.role === 'O.S.D. (Examination)');

    const snapshotControllerSignatureImage = controllerSig ? (controllerSig.imageData || controllerSig.filePath || null) : null;
    const snapshotControllerSignatureLabel = controllerSig ? (controllerSig.signatoryLabel || 'Controller of Examination') : null;
    const snapshotAuthSignatureImage       = authSig       ? (authSig.imageData       || authSig.filePath       || null) : null;
    const snapshotAuthSignatureLabel       = authSig       ? (authSig.signatoryLabel   || 'O.S.D. (Examination)')       : null;

    await Result.updateMany({ batchId }, {
      status: 'approved',
      approvedAt: new Date(),
      snapshotAuthSignatureImage,
      snapshotAuthSignatureLabel,
      snapshotControllerSignatureImage,
      snapshotControllerSignatureLabel,
    });

    console.log(`Batch ${batchId} approved. Signatures snapshotted into ${results.length} results.`);
    res.json({ message: 'Batch approved successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error approving batch', error: error.message });
  }
};

const disapproveBatch = async (req, res) => {
  try {
    const { batchId } = req.params;
    await Result.updateMany({ batchId }, { status: 'disapproved', disapprovedAt: new Date() });
    res.json({ message: 'Batch disapproved successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error disapproving batch', error: error.message });
  }
};

const getTeachers = async (req, res) => {
  try {
    const teachers = await User.find({ role: 'teacher' }).select('-password');
    res.json(teachers);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching teachers', error: error.message });
  }
};

const getStudents = async (req, res) => {
  try {
    const users = await User.find({ role: 'student' })
                            .select('name email rollNo profileImageId')
                            .collation({ locale: "en_US", numericOrdering: true })
                            .sort({ rollNo: 1, name: 1 })
                            .lean();

    // Fetch all results to map status and rollNo for old students
    const userIds = users.map(u => u._id);
    const results = await Result.find({ student: { $in: userIds } })
                                .select('student status rollNo')
                                .lean();

    const students = users.map(user => {
      const userResults = results.filter(r => r.student.toString() === user._id.toString());
      
      const hasApprovedResult = userResults.some(r => r.status === 'approved');
      const fallbackRollNo = userResults.length > 0 ? userResults[0].rollNo : '';
      
      return {
        ...user,
        hasApprovedResult,
        rollNo: user.rollNo || fallbackRollNo
      };
    });

    res.json(students);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching students', error: error.message });
  }
};

const getPendingBatchPreview = async (req, res) => {
  try {
    const { batchId } = req.params;
    // Added collation for numeric sorting of roll numbers
    const results = await Result.find({ batchId })
                                .populate('student', 'name email profileImageId')
                                .collation({ locale: "en_US", numericOrdering: true })
                                .sort({ rollNo: 1 });
    res.json({ results });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching preview', error: error.message });
  }
};

// Restore teacher management functions
const addTeacher = async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ message: problem });

    const teacherExists = await User.findOne({ email });
    if (teacherExists) return res.status(201).json({ message: 'Teacher already exists' });

    const teacher = await User.create({ name, email, password, role: 'teacher' });

    const message = `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; padding: 20px; background-color: #f4f4f4;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #fff; border-radius: 8px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1); overflow: hidden;">
    <div style="background-color: #4CAF50; color: #fff; padding: 15px; text-align: center; font-size: 20px; font-weight: bold;">
      Welcome to Result Management System
    </div>
    <div style="padding: 20px;">
      <p style="font-size: 16px; margin: 0;">Dear <strong>${escapeHtml(teacher.name)}</strong>,</p>
      <p style="font-size: 16px; margin: 15px 0 0;">You have been registered as a Teacher in the Result Management System Portal by the Administrator.</p>
      <div style="padding: 15px; border: 1px solid #ddd; border-radius: 8px; background-color: #f9f9f9; margin: 15px 0; font-size: 16px;">
        <p style="margin: 0 0 8px 0;"><strong>Portal URL:</strong> <a href="https://resultsadmin.vminstitute.in/login" style="color: #4CAF50; text-decoration: none;">https://resultsadmin.vminstitute.in/login</a></p>
        <p style="margin: 0 0 8px 0;"><strong>Email ID:</strong> ${escapeHtml(teacher.email)}</p>
        <p style="margin: 0;"><strong>Password:</strong> ${escapeHtml(password)}</p>
      </div>
      <p style="font-size: 16px; color: #555; margin: 0;">
        <strong>Important:</strong> Please ensure you keep this information confidential and do not share it with anyone.
      </p>
    </div>
  </div>
</div>`;

    // Send email in the background without making the admin wait
    mailSender(teacher.email, "Teacher Account Created - Login Credentials", message).catch(err => console.log('Mail error:', err));

    res.status(201).json({ _id: teacher._id, name: teacher.name, email: teacher.email, role: teacher.role });
  } catch (error) {
    res.status(500).json({ message: 'Error adding teacher', error: error.message });
  }
};

const removeTeacher = async (req, res) => {
  try {
    const teacherId = req.params.teacherId;
    // The dashboard shows "Teacher removed" for any 2xx answer, so a refusal must not be one
    if (!mongoose.Types.ObjectId.isValid(teacherId)) return res.status(400).json({ message: 'Invalid teacher ID' });

    const pendingResults = await Result.findOne({ uploadedBy: teacherId, status: 'pending' });
    if (pendingResults) return res.status(409).json({ message: 'Cannot remove teacher with pending results.' });

    // Teachers only, so this can never remove an admin
    const removedTeacher = await User.findOneAndDelete({ _id: teacherId, role: 'teacher' });
    if (!removedTeacher) return res.status(404).json({ message: 'Teacher not found' });

    res.json({ message: 'Teacher removed successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error removing teacher', error: error.message });
  }
};

const changeTeacherPassword = async (req, res) => {
  try {
    const teacherId = req.params.teacherId;
    const { newPassword } = req.body;
    const problem = passwordProblem(newPassword);
    if (problem) return res.status(400).json({ message: problem });

    // Teachers only. An admin's password is changed on the server with utils/setPassword.js
    const user = await User.findOne({ _id: teacherId, role: 'teacher' });
    if (!user) return res.status(404).json({ message: 'Teacher not found' });

    user.password = newPassword; // Hashing handled by pre-save hook
    await user.save();

    const message = `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; padding: 20px; background-color: #f4f4f4;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #fff; border-radius: 8px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1); overflow: hidden;">
    <div style="background-color: #4CAF50; color: #fff; padding: 15px; text-align: center; font-size: 20px; font-weight: bold;">
      Your Login Credentials Updated
    </div>
    <div style="padding: 20px;">
      <p style="font-size: 16px; margin: 0;">Dear <strong>${escapeHtml(user.name)}</strong>,</p>
      <p style="font-size: 16px; margin: 15px 0 0;">Your password for the Result Management System Portal has been updated by the Admin.</p>
      <div style="padding: 15px; border: 1px solid #ddd; border-radius: 8px; background-color: #f9f9f9; margin: 15px 0; font-size: 16px;">
        <p style="margin: 0;"><strong>Email ID:</strong> ${escapeHtml(user.email)}</p>
        <p style="margin: 0;"><strong>New Password:</strong> ${escapeHtml(newPassword)}</p>
      </div>
      <p style="font-size: 16px; color: #555; margin: 0;">
        <strong>Important:</strong> Please ensure you keep this information confidential and do not share it with anyone.
      </p>
    </div>
  </div>
</div>`;

    // Send email in the background without making the admin wait
    mailSender(user.email, "Password Updated", message).catch(err => console.log('Mail error:', err));

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error changing password', error: error.message });
  }
};

const deleteDraftBatch = async (req, res) => {
  try {
    const { batchId } = req.params;
    
    // Ensure the batch is actually a draft before deleting
    const draftResults = await Result.find({ batchId, status: 'draft' });
    if (draftResults.length === 0) {
      return res.status(201).json({ message: 'Draft batch not found or already processed' });
    }

    const studentIds = draftResults.map(r => r.student);

    // Delete all results in this batch
    await Result.deleteMany({ batchId, status: 'draft' });
    
    // Delete the associated file upload
    await FileUpload.deleteOne({ batchId });

    // Clean up orphaned students
    if (studentIds.length > 0) {
      for (const sId of studentIds) {
        if (sId) {
          const remainingResults = await Result.countDocuments({ student: sId });
          if (remainingResults === 0) {
            await User.findByIdAndDelete(sId);
          }
        }
      }
    }

    res.json({ message: 'Draft batch and orphaned student records deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting draft batch', error: error.message });
  }
};

// Delete only the selected student records from a batch (any status)
const deleteSelectedResults = async (req, res) => {
  try {
    const { batchId } = req.params;
    const { resultIds } = req.body;

    if (!Array.isArray(resultIds) || resultIds.length === 0) {
      return res.status(400).json({ message: 'No records selected' });
    }
    if (!resultIds.every(id => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ message: 'Invalid record ID in selection' });
    }

    // Scoped to batchId so records from another batch can never be removed
    const results = await Result.find({ _id: { $in: resultIds }, batchId }).select('student');
    if (results.length === 0) {
      return res.status(404).json({ message: 'Selected records not found. They may already be deleted.' });
    }

    const { deletedCount } = await Result.deleteMany({ _id: { $in: results.map(r => r._id) } });

    // Remove students who have no other results left
    const studentIds = results.map(r => r.student).filter(Boolean);
    const stillInUse = await Result.distinct('student', { student: { $in: studentIds } });
    const inUse = new Set(stillInUse.map(String));
    const orphanIds = studentIds.filter(id => !inUse.has(String(id)));
    await User.deleteMany({ _id: { $in: orphanIds }, role: 'student' });

    // If the batch is now empty, remove its stored file as a full batch delete does
    const remaining = await Result.countDocuments({ batchId });
    if (remaining === 0) await FileUpload.deleteOne({ batchId });

    res.json({ message: `${deletedCount} record(s) deleted successfully`, deletedCount, remaining });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting selected records', error: error.message });
  }
};

const updateBatchResults = async (req, res) => {
  try {
    const { results } = req.body;
    
    await Promise.all(results.map(async (item) => {
      const ia = item.iaMarks === 'AB' ? 0 : (parseFloat(item.iaMarks) || 0);
      const me = item.meMarks === 'AB' ? 0 : (parseFloat(item.meMarks) || 0);
      const marksTotal = ia + me;
      return Result.findByIdAndUpdate(item.resultId, {
        iaMarks: item.iaMarks,
        meMarks: item.meMarks,
        marksTotal: marksTotal,
        resultRemarkEnglish: item.resultRemarkEnglish,
        resultRemarkHindi: item.resultRemarkHindi
      });
    }));

    res.json({ message: 'Results updated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error updating results', error: error.message });
  }
};

const uploadStudentPhoto = async (req, res) => {
  console.log('--- PHOTO UPLOAD START (Google Drive) ---');
  try {
    const { studentId } = req.params;
    console.log('Target Student ID:', studentId);

    if (!req.file) {
      console.log('Error: No file in request');
      return res.status(400).json({ message: 'No image uploaded' });
    }
    const image = detectImage(req.file.buffer);
    if (!image) return res.status(400).json({ message: IMAGE_TYPES_MESSAGE });

    // Check if result is already published — no photo changes allowed after approval
    const publishedResult = await Result.findOne({ student: studentId, status: 'approved' });
    if (publishedResult) {
      return res.status(403).json({ message: 'Photo cannot be changed once the result is published.' });
    }

    // If the student already has a Drive file stored, delete the old one first
    const existingStudent = await User.findById(studentId).select('profileImageId profileDriveFileId rollNo');
    if (existingStudent?.profileDriveFileId) {
      console.log('Deleting old Drive file:', existingStudent.profileDriveFileId);
      await deleteFileFromDrive(existingStudent.profileDriveFileId);
    }

    console.log('Uploading to Google Drive...');

    // Use a cleaner filename with the student's roll number
    const rollNumber = existingStudent?.rollNo || studentId;
    const fileName = `${rollNumber}_Photo.${image.ext}`;

    const driveResult = await uploadFileToDrive({
      buffer: req.file.buffer,
      mimeType: image.mimeType,
      fileName,
      isPublic: true // certificates and the verification page show it
    });

    console.log('Google Drive upload successful. File ID:', driveResult.fileId);
    console.log('Direct URL:', driveResult.directUrl);

    // Store the direct embeddable URL + file ID in the database
    const updatedUser = await User.findByIdAndUpdate(
      studentId,
      {
        profileImageId: driveResult.directUrl,       // URL used in certificates & UI
        profileDriveFileId: driveResult.fileId,      // Drive file ID for future deletion
      },
      { new: true }
    );

    if (!updatedUser) {
      console.log('Error: Student not found in DB');
      return res.status(404).json({ message: 'Student not found in database' });
    }

    console.log('Database updated successfully');
    res.json({
      message: 'Photo uploaded to Google Drive successfully',
      imageUrl: driveResult.directUrl,
      driveFileId: driveResult.fileId,
    });
  } catch (error) {
    console.error('CRITICAL UPLOAD ERROR:', error);
    res.status(500).json({
      message: 'Photo Upload Failed',
      error: error.message
    });
  }
};

// Upload a certificate signature (Verifying Authority or Controller of Examination)
const uploadCertificateSignature = async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'No file uploaded' });

    const { role, signatoryLabel } = req.body;
    if (!role) return res.status(400).json({ message: 'Role is required' });

    const image = detectImage(req.file.buffer);
    if (!image) return res.status(400).json({ message: IMAGE_TYPES_MESSAGE });

    // Convert file buffer to base64 data URI for storage
    const base64 = req.file.buffer.toString('base64');
    const dataUri = `data:${image.mimeType};base64,${base64}`;

    // Deactivate any existing signature for this role before adding new one
    await CertificateSignature.updateMany({ role }, { isActive: false });

    const signature = await CertificateSignature.create({
      role,
      signatoryLabel: signatoryLabel || role,
      imageData: dataUri,
      filePath: dataUri,
      isActive: true,
      uploadedBy: req.user._id,
    });

    res.status(201).json({ message: 'Signature uploaded successfully', signature });
  } catch (error) {
    res.status(500).json({ message: 'Error uploading signature', error: error.message });
  }
};

// Get all active certificate signatures
const getActiveCertificateSignature = async (req, res) => {
  try {
    const signatures = await CertificateSignature.find({ isActive: true });
    res.json(signatures);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching signatures', error: error.message });
  }
};

// Deactivate a certificate signature by ID
const deactivateCertificateSignature = async (req, res) => {
  try {
    const { id } = req.params;
    const signature = await CertificateSignature.findByIdAndUpdate(
      id,
      { isActive: false },
      { new: true }
    );
    if (!signature) return res.status(404).json({ message: 'Signature not found' });
    res.json({ message: 'Signature deactivated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deactivating signature', error: error.message });
  }
};

// Reset & re-snapshot already-ISSUED Result records with correct OSD + Controller signatures.
// Only targets results that already have a certificateNo (i.e. student has already downloaded once).
// Results that are approved but NOT yet issued are intentionally skipped — they still carry the
// correct approveBatch snapshot and will pick up the right signatures on first download.
const resetSignatureSnapshots = async (req, res) => {
  try {
    const Result = require('../models/Result');

    // Fetch the currently active signatures using the correct role names
    const [osdSig, ctrlSig] = await Promise.all([
      CertificateSignature.findOne({ role: 'O.S.D. (Examination)', isActive: true }).sort({ createdAt: -1 }),
      CertificateSignature.findOne({ role: 'Controller of Examination', isActive: true }).sort({ createdAt: -1 }),
    ]);

    if (!osdSig && !ctrlSig) {
      return res.status(404).json({ message: 'No active signatures found. Upload both signatures first.' });
    }

    const updateFields = {};
    if (osdSig) {
      updateFields.snapshotAuthSignatureImage = osdSig.imageData || null;
      updateFields.snapshotAuthSignatureLabel = osdSig.signatoryLabel || 'O.S.D. (Examination)';
    }
    if (ctrlSig) {
      updateFields.snapshotControllerSignatureImage = ctrlSig.imageData || null;
      updateFields.snapshotControllerSignatureLabel = ctrlSig.signatoryLabel || 'Controller of Examination';
    }

    // Only fix results that have ALREADY been issued (have a certificateNo).
    // Approved-but-not-yet-issued results keep their approveBatch snapshot and are left untouched.
    const result = await Result.updateMany(
      { status: 'approved', certificateNo: { $exists: true, $ne: null, $ne: '' } },
      { $set: updateFields }
    );

    res.json({
      message: `Snapshots reset on ${result.modifiedCount} issued certificate(s). Unissued results were not affected.`,
      modifiedCount: result.modifiedCount,
      osdLabel: osdSig?.signatoryLabel || null,
      controllerLabel: ctrlSig?.signatoryLabel || null,
    });
  } catch (error) {
    res.status(500).json({ message: 'Error resetting snapshots', error: error.message });
  }
};

module.exports = {
  uploadStudents,
  assignBatch,
  getDraftBatches,
  getPendingResults,
  approveBatch,
  disapproveBatch,
  getTeachers,
  getStudents,
  getApprovedBatches,
  getPendingBatchPreview,
  addTeacher,
  removeTeacher,
  changeTeacherPassword,
  deleteDraftBatch,
  deleteApprovedBatch,
  deleteSelectedResults,
  updateBatchResults,
  uploadStudentPhoto,
  uploadCertificateSignature,
  getActiveCertificateSignature,
  deactivateCertificateSignature,
  resetSignatureSnapshots
};
