// Confirms physical certificate payments and tells the admin about them.
// Payment is only ever confirmed by asking Zoho for the link's status, never by
// trusting what a webhook or browser redirect says.

const PhysicalCertificateRequest = require('../models/PhysicalCertificateRequest');
const User = require('../models/User');
const mailSender = require('./mailSender');
const { getPaymentLink } = require('./zohoPayments');

const APPLICATION_NO_PATTERN = /\bPC[0-9A-F]{10}\b/;

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const emailAdmin = async (application) => {
  const recipients = process.env.ADMIN_NOTIFY_EMAIL
    || (await User.find({ role: 'admin' }).select('email')).map((u) => u.email).join(',');
  if (!recipients) {
    console.warn('⚠️ No admin email found for physical certificate notifications');
    return;
  }

  const { contact } = application;
  const rows = [
    ['Application No', application.applicationNo],
    ['Certificate', application.certificateType === 'degree' ? 'Degree' : 'Diploma'],
    ['Student', application.candidateName],
    ['Roll No', application.rollNo],
    ['Course', [application.courseName, application.subject, application.semester].filter(Boolean).join(' / ')],
    ['Certificate No', application.certificateNo || 'Not generated yet'],
    ['Amount paid', `Rs. ${application.amount}`],
    ['Zoho payment ID', application.paymentId || 'See Zoho'],
    ['Contact name', contact.fullName],
    ['Phone', contact.phone],
    ['Email', contact.email]
  ].map(([label, value]) => (
    `<tr><td style="padding:6px 12px;color:#555;">${label}</td><td style="padding:6px 12px;"><strong>${escapeHtml(value)}</strong></td></tr>`
  )).join('');

  await mailSender(
    recipients,
    `New physical certificate application - ${application.applicationNo}`,
    `<div style="font-family:Arial,sans-serif;color:#333;">
      <p>A student has paid for a physical certificate. Please print it and send it by Speed Post, then open <strong>Degree &gt; Certificates</strong> in the admin panel, click <strong>Process</strong> and enter the tracking ID. The student will be emailed the details.</p>
      <table style="border-collapse:collapse;">${rows}</table>
    </div>`
  );
};

// Tells the student their certificate has been posted. Returns whether it was sent.
const emailStudentDispatch = async (application) => {
  const rows = [
    ['Application No.', application.applicationNo],
    ['Name on certificate', application.candidateName],
    ['Roll No.', application.rollNo],
    ['Sent by', 'India Post - Speed Post'],
    ['Tracking ID', application.trackingId],
    ['Date of Dispatch', application.dispatchedAt.toLocaleDateString('en-GB', {
      day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC'
    })]
  ].filter(([, value]) => value).map(([label, value]) => (
    `<tr><td style="padding:8px 12px;border:1px solid #ddd;color:#555;">${label}</td><td style="padding:8px 12px;border:1px solid #ddd;"><strong>${escapeHtml(value)}</strong></td></tr>`
  )).join('');

  const info = await mailSender(
    application.contact.email,
    `Your physical copy of the certificate has been dispatched via ${application.trackingId} - reg.`,
    `<div style="font-family:Arial,sans-serif;color:#333;line-height:1.6;max-width:600px;">
      <p>Dear ${escapeHtml(application.contact.fullName)},</p>
      <p>Greetings from Varāhamihira Multidisciplinary Institute.</p>
      <p>We are pleased to inform you that the physical copy of the certificate you requested has been dispatched by Speed Post. The details are given below for your reference.</p>
      <table style="border-collapse:collapse;margin:16px 0;">${rows}</table>
      <p>You can track your consignment on the <a href="https://www.indiapost.gov.in">India Post website</a>, using the tracking ID above. Tracking information may take some time to appear after dispatch.</p>
      <p>For any queries related to the same, you may mail us at <a href="mailto:email@vminstitute.in">email@vminstitute.in</a>.</p>
      <p>With kind regards,<br><strong>Admin (Examination)</strong><br>Varāhamihira Multidisciplinary Institute</p>
    </div>`
  );
  // mailSender reports failures, and missing mail settings, instead of throwing
  return info.success !== false && !info.simulated;
};

// Applies a link's status, as fetched from Zoho, to its application
const applyLinkStatus = async (application, link, io) => {
  if (link.status === 'paid') {
    const payments = link.payments || [];
    const payment = payments.find((p) => p.status === 'succeeded') || payments[0];

    // The status filter means only one caller can win, so the admin is notified once
    const paid = await PhysicalCertificateRequest.findOneAndUpdate(
      { _id: application._id, status: 'awaiting_payment' },
      {
        status: 'paid',
        paidAt: new Date(),
        paymentId: payment?.payment_id ? String(payment.payment_id) : null,
        amount: Number(link.amount) || application.amount
      },
      { new: true }
    );
    if (!paid) return PhysicalCertificateRequest.findById(application._id);

    console.log(`✅ Physical certificate paid: ${paid.applicationNo}`);
    // Every connected browser receives this, so it carries no student details
    if (io) io.emit('physical_certificate_paid');
    emailAdmin(paid).catch((err) => console.error('Physical certificate email failed:', err.message));
    return paid;
  }

  // A dead link is cleared so the next attempt creates a new one
  if (['expired', 'canceled', 'cancelled'].includes(link.status)) {
    return PhysicalCertificateRequest.findOneAndUpdate(
      { _id: application._id, status: 'awaiting_payment', paymentLinkId: application.paymentLinkId },
      { paymentLinkId: null, paymentLinkUrl: null },
      { new: true }
    ).then((updated) => updated || PhysicalCertificateRequest.findById(application._id));
  }

  return application;
};

// Asks Zoho whether an unpaid application has been paid
const syncPayment = async (application, io) => {
  if (application.status !== 'awaiting_payment' || !application.paymentLinkId) return application;
  const link = await getPaymentLink(application.paymentLinkId);
  return applyLinkStatus(application, link, io);
};

// Webhook: payment_link.paid
const handlePaidLinkEvent = async (paymentLinkId, io) => {
  if (!/^\d+$/.test(String(paymentLinkId ?? ''))) return;
  const link = await getPaymentLink(paymentLinkId);
  const application = await PhysicalCertificateRequest.findOne({
    $or: [
      { paymentLinkId: String(paymentLinkId) },
      { applicationNo: String(link.reference_id || '') }
    ]
  });
  if (application) await applyLinkStatus(application, link, io);
};

// Webhook: payment.succeeded. This event may also fire for payment links, and the
// e-certificate handler unlocks whichever student started paying last. Returns true
// when the payment was for a physical certificate, so that handler can skip it.
const isPhysicalCertificatePayment = async (payment) => {
  const text = JSON.stringify([
    payment.reference_number, payment.invoice_number, payment.description, payment.meta_data
  ]);
  if (APPLICATION_NO_PATTERN.test(text)) return true;

  const paymentId = String(payment.payment_id || '');
  if (!paymentId) return false;
  if (await PhysicalCertificateRequest.exists({ paymentId })) return true;

  // The event didn't name an application: look for this payment on the open links
  const open = await PhysicalCertificateRequest.find({
    status: 'awaiting_payment',
    paymentLinkId: { $ne: null },
    amount: Number(payment.amount) || 0
  }).sort({ updatedAt: -1 }).limit(20);

  const links = await Promise.allSettled(open.map((a) => getPaymentLink(a.paymentLinkId)));
  links.filter((l) => l.status === 'rejected')
    .forEach((l) => console.error('Physical certificate link check failed:', l.reason.message));
  return links.some((l) => (
    l.status === 'fulfilled' && (l.value.payments || []).some((p) => String(p.payment_id) === paymentId)
  ));
};

module.exports = { syncPayment, handlePaidLinkEvent, isPhysicalCertificatePayment, emailStudentDispatch };
