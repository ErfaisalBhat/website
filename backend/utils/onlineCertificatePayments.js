// Decides whether an online certificate can be downloaded, and takes payment when it
// can't. Downloads are free for 180 days from the result, and for 180 days after each
// payment. Payment is only ever confirmed by asking Zoho for the link's status.

const crypto = require('crypto');
const Result = require('../models/Result');
const OnlineCertificatePayment = require('../models/OnlineCertificatePayment');
const { getFees } = require('./certificateFees');
const { createPaymentLink, getPaymentLink, isPaymentForModel, studentPortalUrl } = require('./zohoPayments');

const PERIOD_DAYS = 180;
const DAY_MS = 24 * 60 * 60 * 1000;
const REFERENCE_PATTERN = /\bOC[0-9A-F]{10}\b/;

const isCurrent = (date) => Boolean(date) && Date.now() - new Date(date).getTime() < PERIOD_DAYS * DAY_MS;

// Result dates are free text from the uploaded sheets: an Excel day number,
// DD-MM-YYYY, YYYY-MM-DD or "15th June 2024". Falls back when it can't be read.
const parseResultDate = (value, fallback) => {
  const text = String(value ?? '').trim();
  let date = null;
  if (/^\d{5}$/.test(text)) {
    date = new Date((Number(text) - 25569) * DAY_MS);
  } else if (/^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(text)) {
    const parts = text.split(/[-/.]/).map(Number);
    const [year, month, day] = /^\d{4}/.test(text) ? parts : parts.reverse();
    date = new Date(year < 100 ? 2000 + year : year, month - 1, day);
  } else if (text) {
    date = new Date(text.replace(/(\d+)(st|nd|rd|th)/, '$1'));
  }
  return date && !Number.isNaN(date.getTime()) ? date : fallback;
};

// Diplomas are matched on roll number + semester: re-uploading one changes its _id
const paymentQuery = (type, certificate) => (type === 'degree'
  ? { certificateType: 'degree', rollNo: certificate.rollNo, certificateId: certificate._id }
  : { certificateType: 'diploma', rollNo: certificate.rollNo, semester: certificate.semester });

// Applies a link's status, as fetched from Zoho. Returns whether it has been paid.
const applyLinkStatus = async (record, link) => {
  if (link.status === 'paid') {
    const payments = link.payments || [];
    const payment = payments.find((p) => p.status === 'succeeded') || payments[0];
    const paymentId = payment?.payment_id ? String(payment.payment_id) : null;
    const paidAt = new Date();

    // The result goes first: if this stops halfway, the next check simply repeats it
    if (record.certificateType === 'degree') {
      await Result.updateOne(
        { _id: record.certificateId },
        { paymentStatus: 'paid', lastPaidAt: paidAt, transactionId: paymentId, paymentInitiated: false }
      );
    }
    await OnlineCertificatePayment.updateOne(
      { _id: record._id, status: { $ne: 'paid' } },
      { status: 'paid', paidAt, paymentId, amount: Number(link.amount) || record.amount }
    );
    console.log(`✅ Online certificate paid: ${record.referenceNo}`);
    return true;
  }

  if (['expired', 'canceled', 'cancelled'].includes(link.status)) {
    await OnlineCertificatePayment.updateOne(
      { _id: record._id, status: 'awaiting_payment' },
      { status: 'closed' }
    );
  }
  return false;
};

// Asks Zoho about this certificate's unpaid links. Returns whether one has been paid.
const syncOpenPayments = async (query) => {
  const open = await OnlineCertificatePayment
    .find({ ...query, status: 'awaiting_payment' })
    .sort({ createdAt: -1 })
    .limit(5);
  const checks = await Promise.allSettled(open.map(async (record) => (
    applyLinkStatus(record, await getPaymentLink(record.paymentLinkId))
  )));
  checks.filter((c) => c.status === 'rejected')
    .forEach((c) => console.error('Could not check online certificate payment:', c.reason.message));
  return checks.some((c) => c.status === 'fulfilled' && c.value);
};

const locked = (fee, hasPaidBefore) => ({
  allowed: false,
  fee,
  message: `A miscellaneous fee of ₹${fee}/- has to be paid to Reissue of e-Certificate after ${PERIOD_DAYS} days${hasPaidBefore ? '' : ' of declaration of result'}.`
});

const getDegreeAccess = async (result) => {
  const { degreeOnline: fee } = await getFees();
  const lastPaidAt = result.paymentStatus === 'paid' ? result.lastPaidAt : null;
  if (!fee || isCurrent(lastPaidAt)) return { allowed: true };
  if (!lastPaidAt && isCurrent(parseResultDate(result.dateOfResultEnglish, result.createdAt || new Date()))) {
    return { allowed: true };
  }
  if (await syncOpenPayments(paymentQuery('degree', result))) return { allowed: true };

  if (lastPaidAt) {
    result.paymentStatus = 'unpaid';
    result.transactionId = null;
    await result.save();
  }
  return locked(fee, Boolean(lastPaidAt));
};

const getDiplomaAccess = async (cert) => {
  const { diplomaOnline: fee } = await getFees();
  if (!fee || isCurrent(parseResultDate(cert.marksData?.dateOfResult, cert.issuedAt))) return { allowed: true };

  const query = paymentQuery('diploma', cert);
  const lastPaid = await OnlineCertificatePayment.findOne({ ...query, status: 'paid' }).sort({ paidAt: -1 });
  if (isCurrent(lastPaid?.paidAt) || await syncOpenPayments(query)) return { allowed: true };
  return locked(fee, Boolean(lastPaid));
};

// Returns the Zoho page to pay on, reusing an open link if it is for the current fee.
// Call this after an access check, which closes links that are no longer payable.
const startOnlinePayment = async ({ type, certificate, fee, returnPath }) => {
  const query = paymentQuery(type, certificate);
  const open = await OnlineCertificatePayment
    .findOne({ ...query, status: 'awaiting_payment', amount: fee })
    .sort({ createdAt: -1 });
  if (open) return open.paymentLinkUrl;

  const referenceNo = `OC${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const link = await createPaymentLink({
    amount: fee,
    description: `Online certificate ${referenceNo}`,
    referenceId: referenceNo,
    returnUrl: studentPortalUrl(returnPath)
  });
  await OnlineCertificatePayment.create({
    ...query,
    certificateId: certificate._id,
    referenceNo,
    amount: fee,
    paymentLinkId: String(link.payment_link_id),
    paymentLinkUrl: link.url
  });
  return link.url;
};

// Webhook: payment_link.paid. Returns false when the link isn't for an online certificate.
const handleOnlinePaidLink = async (paymentLinkId) => {
  const record = await OnlineCertificatePayment.findOne({ paymentLinkId: String(paymentLinkId ?? '') });
  if (!record) return false;
  await applyLinkStatus(record, await getPaymentLink(record.paymentLinkId));
  return true;
};

// Webhook: payment.succeeded. See isPaymentForModel.
const isOnlineCertificatePayment = (payment) => (
  isPaymentForModel(payment, OnlineCertificatePayment, REFERENCE_PATTERN)
);

module.exports = {
  parseResultDate,
  getDegreeAccess,
  getDiplomaAccess,
  startOnlinePayment,
  handleOnlinePaidLink,
  isOnlineCertificatePayment
};
