const mongoose = require('mongoose');
const Result = require('../models/Result');
const { computeRemark } = require('../utils/remarkCalculator');
const { toText } = require('../utils/validation');

// Once submitted, a batch can only be changed again after the admin sends it back
const EDITABLE_STATUSES = ['draft', 'disapproved'];

// A number, or A/AB (absent), or E/ER (essential repeat), or blank
const isValidMark = (mark, maxMarks) => (
  /^(\d+\.?\d*|\.\d+|A|AB|E|ER)?$/.test(mark) && !(parseFloat(mark) > (maxMarks || 100))
);

// Get all batches assigned to teacher
const getAssignedBatches = async (req, res) => {
  try {
    const teacherId = new mongoose.Types.ObjectId(req.user._id);
    console.log('[getAssignedBatches] teacher _id:', req.user._id, '→ ObjectId:', teacherId);

    // Debug: check raw DB records
    const rawCount = await Result.countDocuments({ uploadedBy: teacherId });
    console.log('[getAssignedBatches] raw Result count for this teacher:', rawCount);

    const batches = await Result.aggregate([
      { $match: { uploadedBy: teacherId } },
      {
        $group: {
          _id: '$batchId',
          batchName: { $first: '$batchName' },
          subject: { $first: '$subject' },
          status: { $first: '$status' },
          createdAt: { $first: '$createdAt' },
          studentCount: { $sum: 1 }
        }
      },
      { $sort: { createdAt: -1 } }
    ]);
    console.log('[getAssignedBatches] batches found:', batches.length);
    res.json(batches);
  } catch (error) {
    console.error('[getAssignedBatches] ERROR:', error.message);
    res.status(500).json({ message: 'Error fetching assigned batches', error: error.message });
  }
};

const getBatchResults = async (req, res) => {
  try {
    const { batchId } = req.params;
    // Sort results by rollNo naturally (numerically)
    const results = await Result.find({ batchId, uploadedBy: req.user._id })
                                .populate('student', 'name email')
                                .collation({ locale: "en_US", numericOrdering: true })
                                .sort({ rollNo: 1 });
    res.json({ results });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching results', error: error.message });
  }
};

// Save progress — teacher can only submit marks; remarks are auto-computed here.
const saveProgress = async (req, res) => {
  try {
    const { results } = req.body; // Array of { resultId, iaMarks, meMarks }
    const sent = new Map(results.map((item) => [toText(item.resultId), item]));
    const stored = await Result.find({ _id: { $in: [...sent.keys()] } })
      .select('uploadedBy status rollNo iaMaxMarks meMaxMarks');

    // Everything is checked before anything is saved
    const updates = [];
    for (const existing of stored) {
      // Ensure only the assigned teacher can save progress
      if (existing.uploadedBy.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not authorized to modify this result' });
      }
      if (!EDITABLE_STATUSES.includes(existing.status)) {
        return res.status(409).json({ message: 'This batch has been submitted, so its marks can no longer be changed.' });
      }

      const item = sent.get(existing._id.toString());
      const iaMarks = toText(item.iaMarks).toUpperCase();
      const meMarks = toText(item.meMarks).toUpperCase();
      if (!isValidMark(iaMarks, existing.iaMaxMarks) || !isValidMark(meMarks, existing.meMaxMarks)) {
        return res.status(400).json({
          message: `Check the marks for roll number ${existing.rollNo}. Enter a number up to the maximum (IA ${existing.iaMaxMarks}, ME ${existing.meMaxMarks}), AB or ER.`
        });
      }

      // Backend always computes the remark — teacher cannot override
      const remark = computeRemark(iaMarks, existing.iaMaxMarks, meMarks, existing.meMaxMarks);
      updates.push([existing._id, {
        iaMarks,
        meMarks,
        // 'AB' (absent) and blanks count as 0
        marksTotal: (parseFloat(iaMarks) || 0) + (parseFloat(meMarks) || 0),
        resultRemarkEnglish: remark.english,
        resultRemarkHindi: remark.hindi
      }]);
    }

    await Promise.all(updates.map(([_id, marks]) => (
      Result.updateOne({ _id, status: { $in: EDITABLE_STATUSES } }, marks)
    )));

    res.json({ message: 'Progress saved successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error saving progress', error: error.message });
  }
};

// Submit batch -> status "pending"
const submitBatch = async (req, res) => {
  try {
    const { batchId } = req.params;
    const { matchedCount } = await Result.updateMany(
      { batchId, uploadedBy: req.user._id, status: { $in: EDITABLE_STATUSES } },
      { status: 'pending', submittedAt: new Date() }
    );
    if (!matchedCount) return res.status(409).json({ message: 'This batch has already been submitted.' });
    res.json({ message: 'Batch submitted for approval' });
  } catch (error) {
    res.status(500).json({ message: 'Error submitting batch', error: error.message });
  }
};

const getDistinctAcademicYears = async (req, res) => {
  try {
    const years = await Result.distinct('academicYear');
    res.json(years);
  } catch (error) {
    console.error('Error getting academic years:', error);
    res.status(500).json({ message: 'Internal Server Error' });
  }
};

const searchByAcademicYear = async (req, res) => { 
  const { academicYear } = req.body;
  if (!academicYear) return res.status(400).json({ message: 'Academic Year is required' });

  try {
    const trimmedYear = String(academicYear).trim();
    const compactYear = trimmedYear.replace(/\s*-\s*/g, '-');
    const spacedYear = trimmedYear.replace(/\s*-\s*/g, ' - ');
    const yearsToMatch = Array.from(new Set([trimmedYear, compactYear, spacedYear]));
    if (compactYear.includes('-')) {
      yearsToMatch.push(compactYear.split('-')[0].trim());
    }

    const results = await Result.aggregate([
      { $match: { academicYear: { $in: yearsToMatch } } },
      // Prioritize documents having non-empty CSV Date of Result (Field 28)
      {
        $addFields: {
          hasDateOfResult: {
            $cond: [
              { $gt: [{ $strLenCP: { $trim: { input: { $ifNull: ["$dateOfResultEnglish", ""] } } } }, 0] },
              1,
              0
            ]
          }
        }
      },
      {
        $sort: {
          hasDateOfResult: -1,
          approvedAt: -1,
          createdAt: -1
        }
      },
      {
        $group: {
          _id: {
            semester: "$semester",
            subjectCode: "$subjectCode",
            examFlag: "$examFlag",
            part: "$part",
            courseName: "$courseName",
            academicYear: "$academicYear"
          },
          dateOfResultEnglish: { $max: "$dateOfResultEnglish" },
          // Track the latest approval/upload time for sorting
          latestApprovedAt: { $max: "$approvedAt" },
          latestCreatedAt:  { $max: "$createdAt" }
        }
      },
      {
        // Sort: most recently declared results first
        $sort: {
          latestApprovedAt: -1,
          latestCreatedAt:  -1
        }
      },
      {
        $project: {
          _id: 0,
          semester:     "$_id.semester",
          subjectCode:  "$_id.subjectCode",
          examFlag:     "$_id.examFlag",
          part:         "$_id.part",
          courseName:   "$_id.courseName",
          academicYear: "$_id.academicYear",
          declaredOn:   "$dateOfResultEnglish",
          dateOfResultEnglish: "$dateOfResultEnglish"
        }
      }
    ]);
    res.status(200).json(results);
  } catch (error) {
    res.status(500).json({ message: 'Internal Server Error' });
  }
};

module.exports = {
  getAssignedBatches,
  getBatchResults,
  saveProgress,
  submitBatch,
  getDistinctAcademicYears,
  searchByAcademicYear
};
