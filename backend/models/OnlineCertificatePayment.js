const mongoose = require('mongoose');

// One payment link for downloading an online certificate. A new record is made for
// every link, so a link opened before a fee change is still recognised when paid.
const onlineCertificatePaymentSchema = new mongoose.Schema({
  // Sent to Zoho as the payment link's reference_id (must be alphanumeric)
  referenceNo: { type: String, required: true, unique: true },
  certificateType: { type: String, enum: ['degree', 'diploma'], required: true },
  // Result _id (degree) or DiplomaCertificate _id (diploma)
  certificateId: { type: mongoose.Schema.Types.ObjectId, required: true },
  rollNo: { type: String, required: true },
  semester: { type: String, default: '' },

  // closed: the link expired or was cancelled without being paid
  status: { type: String, enum: ['awaiting_payment', 'paid', 'closed'], default: 'awaiting_payment' },
  amount: { type: Number, required: true },
  paymentLinkId: { type: String, required: true, index: true },
  paymentLinkUrl: { type: String, required: true },
  paymentId: { type: String, default: null },
  paidAt: { type: Date, default: null }
}, {
  timestamps: true
});

onlineCertificatePaymentSchema.index({ certificateType: 1, rollNo: 1, status: 1 });

module.exports = mongoose.model('OnlineCertificatePayment', onlineCertificatePaymentSchema);
