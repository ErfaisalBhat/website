const mongoose = require('mongoose');

// An application goes awaiting_payment -> paid -> dispatched. The other three are
// from when certificates were collected from the college; older records use them.
const STATUSES = ['awaiting_payment', 'paid', 'processing', 'ready', 'collected', 'dispatched'];

const physicalCertificateRequestSchema = new mongoose.Schema({
  // Sent to Zoho as the payment link's reference_id (must be alphanumeric)
  applicationNo: {
    type: String,
    required: true,
    unique: true
  },
  // Identifies the certificate while an application is open. Unique, so a
  // certificate can't have two open applications. Removed on dispatch so the
  // student can apply for another copy later.
  activeKey: {
    type: String,
    unique: true,
    sparse: true
  },
  certificateType: {
    type: String,
    enum: ['degree', 'diploma'],
    required: true
  },
  // Result _id (degree) or DiplomaCertificate _id (diploma)
  certificateId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },

  // Copied from the certificate, because result batches can be deleted and
  // diploma records are replaced on re-upload
  rollNo: { type: String, required: true },
  enrolmentNo: { type: String, default: '' },
  candidateName: { type: String, default: '' },
  courseName: { type: String, default: '' },
  subject: { type: String, default: '' },
  semester: { type: String, default: '' },
  certificateNo: { type: String, default: '' },

  // The student's contact details
  contact: {
    fullName: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true }
  },

  status: {
    type: String,
    enum: STATUSES,
    default: 'awaiting_payment'
  },
  amount: { type: Number, required: true },
  paymentLinkId: { type: String, default: null, index: true },
  paymentLinkUrl: { type: String, default: null },
  paymentId: { type: String, default: null },
  paidAt: { type: Date, default: null },

  readyAt: { type: Date, default: null },
  collectedAt: { type: Date, default: null },

  // Speed Post details, entered by the admin and emailed to the student
  trackingId: { type: String, default: null },
  dispatchedAt: { type: Date, default: null }, // midnight UTC of the calendar date
  dispatchEmailSentAt: { type: Date, default: null }
}, {
  timestamps: true
});

physicalCertificateRequestSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('PhysicalCertificateRequest', physicalCertificateRequestSchema);
