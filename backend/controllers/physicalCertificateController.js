const crypto = require('crypto');
const mongoose = require('mongoose');
const Result = require('../models/Result');
const DiplomaCertificate = require('../models/DiplomaCertificate');
const PhysicalCertificateRequest = require('../models/PhysicalCertificateRequest');
const { isFailedResult } = require('./studentController');
const { isSameDate } = require('./diplomaController');
const { toText } = require('../utils/validation');
const { isConfigured, createPaymentLink, studentPortalUrl } = require('../utils/zohoPayments');
const { getFees } = require('../utils/certificateFees');
const { syncPayment, emailStudentDispatch } = require('../utils/physicalCertificatePayments');

// Applications stay closed until the fee and the Zoho credentials are both set
const isOpen = (fee) => fee > 0 && isConfigured();

const fail = (status, message) => Object.assign(new Error(message), { status });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    console.error('Certificate request error:', error);
    res.status(500).json({ message: 'Something went wrong. Please try again.' });
  }
};

// What a student may see. Leaves out the contact details because
// roll number + date of birth is all it takes to get here.
const toStudentView = (a) => a && ({
  applicationNo: a.applicationNo,
  certificateId: a.certificateId,
  status: a.status,
  amount: a.amount,
  paidAt: a.paidAt
});

const parseContact = (input) => {
  const source = input && typeof input === 'object' ? input : {};
  const text = (key) => String(source[key] ?? '').trim().replace(/\s+/g, ' ');
  const contact = {
    fullName: text('fullName'),
    phone: text('phone').replace(/[\s-]/g, '').replace(/^\+91/, ''),
    email: text('email')
  };

  if (!contact.fullName || contact.fullName.length > 100) throw fail(400, 'Enter your full name');
  if (!/^[6-9]\d{9}$/.test(contact.phone)) throw fail(400, 'Enter a valid 10-digit mobile number');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email) || contact.email.length > 150) throw fail(400, 'Enter a valid email address');
  return contact;
};

// Refreshes an unpaid application from Zoho, falling back to what we have stored
const trySync = async (application, io) => {
  try {
    return await syncPayment(application, io);
  } catch (error) {
    console.error('Could not check physical certificate payment:', error.message);
    return application;
  }
};

// Creates (or resumes) an application and returns the Zoho page to pay on
const startApplication = async ({ certificate, activeKey, returnPath, contact, fee, io }) => {
  let application = await PhysicalCertificateRequest.findOne({ activeKey });

  if (application) {
    // They may already have paid without coming back to our site
    try {
      application = await syncPayment(application, io);
    } catch (error) {
      console.error('Could not check physical certificate payment:', error.message);
      throw fail(502, 'Could not reach the payment service. Please try again in a few minutes.');
    }
    if (application.status !== 'awaiting_payment') {
      throw fail(409, 'You have already paid for a physical copy of this certificate.');
    }
    application.contact = contact;
    // The fee has changed since this link was made, and a link's amount can't be edited.
    // If the old link is paid anyway, the webhook matches it by application number.
    if (application.amount !== fee) {
      application.paymentLinkId = null;
      application.paymentLinkUrl = null;
    }
    await application.save();
  } else {
    try {
      application = await PhysicalCertificateRequest.create({
        ...certificate,
        activeKey,
        contact,
        applicationNo: `PC${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
        amount: fee
      });
    } catch (error) {
      if (error.code === 11000) throw fail(409, 'This application is already being processed. Please refresh the page.');
      throw error;
    }
  }

  if (!application.paymentLinkUrl) {
    let link;
    try {
      link = await createPaymentLink({
        amount: fee,
        description: `Physical certificate ${application.applicationNo}`,
        referenceId: application.applicationNo,
        email: contact.email,
        phone: contact.phone,
        returnUrl: studentPortalUrl(returnPath)
      });
    } catch (error) {
      console.error('Could not create Zoho payment link:', error.message);
      throw fail(502, 'Could not start the payment. Please try again in a few minutes.');
    }
    application.amount = fee;
    application.paymentLinkId = String(link.payment_link_id);
    application.paymentLinkUrl = link.url;
    await application.save();
  }

  return application.paymentLinkUrl;
};

// Returns the fee, or throws if applications are closed
const requireOpen = (fee) => {
  if (!isOpen(fee)) throw fail(503, 'Physical certificate applications are not open yet.');
  return fee;
};

const requireId = (id) => {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) throw fail(400, 'Invalid certificate');
  return id;
};

// ── Degree (logged-in student) ───────────────────────────────────────────────

const getDegreeApplications = handle(async (req, res) => {
  const { rollNo, enrolmentNo } = req.student;
  const stored = await PhysicalCertificateRequest
    .find({ certificateType: 'degree', rollNo, enrolmentNo })
    .sort({ createdAt: -1 });
  const applications = await Promise.all(stored.map((a) => trySync(a, req.app.get('io'))));
  const { degreePhysical: fee, degreeOnline: onlineFee } = await getFees();
  res.json({ open: isOpen(fee), fee, onlineFee, applications: applications.map(toStudentView) });
});

const applyForDegree = handle(async (req, res) => {
  const fee = requireOpen((await getFees()).degreePhysical);
  const { rollNo, enrolmentNo } = req.student;
  const result = await Result.findOne({
    _id: requireId(req.body.certificateId),
    rollNo,
    enrolmentNo,
    status: 'approved'
  });
  if (!result) throw fail(404, 'Certificate not found');
  if (isFailedResult(result)) {
    throw fail(403, 'Certificate is not available for students with Absent / Essential Repeat / Failed status.');
  }

  const paymentUrl = await startApplication({
    certificate: {
      certificateType: 'degree',
      certificateId: result._id,
      rollNo: result.rollNo,
      enrolmentNo: result.enrolmentNo,
      candidateName: result.candidateNameEnglish,
      courseName: result.courseNameEnglish || result.courseName,
      subject: result.subject,
      semester: result.semester,
      certificateNo: result.certificateNo || (result.sNo ? `VMI-${result.rollNo}-${result.sNo}` : '')
    },
    activeKey: `degree:${result._id}`,
    returnPath: '/student',
    contact: parseContact(req.body.contact),
    fee,
    io: req.app.get('io')
  });
  res.json({ paymentUrl });
});

// ── Diploma (no login: roll number + date of birth on every request) ─────────

const findDiploma = async ({ certificateId, rollNo, dateOfBirth }) => {
  const cert = await DiplomaCertificate.findOne({
    _id: requireId(certificateId),
    rollNo: toText(rollNo)
  });
  // 401 is what counts as a wrong attempt in rateLimiters.js
  if (!cert || !isSameDate(cert.dateOfBirth, toText(dateOfBirth))) {
    throw fail(401, 'No diploma certificate found matching those details');
  }
  return cert;
};

const getDiplomaApplication = handle(async (req, res) => {
  const cert = await findDiploma(req.body);
  // Matched on roll number + semester: re-uploading a diploma changes its _id
  const stored = await PhysicalCertificateRequest
    .findOne({ certificateType: 'diploma', rollNo: cert.rollNo, semester: cert.semester })
    .sort({ createdAt: -1 });
  const application = stored && await trySync(stored, req.app.get('io'));
  const { diplomaPhysical: fee } = await getFees();
  res.json({ open: isOpen(fee), fee, application: toStudentView(application) });
});

const applyForDiploma = handle(async (req, res) => {
  const fee = requireOpen((await getFees()).diplomaPhysical);
  const cert = await findDiploma(req.body);
  const paymentUrl = await startApplication({
    certificate: {
      certificateType: 'diploma',
      certificateId: cert._id,
      rollNo: cert.rollNo,
      candidateName: cert.candidateName,
      courseName: cert.courseName,
      semester: cert.semester,
      certificateNo: cert.certificateNo
    },
    activeKey: `diploma:${cert.rollNo}:${cert.semester}`,
    returnPath: '/student/diploma',
    contact: parseContact(req.body.contact),
    fee,
    io: req.app.get('io')
  });
  res.json({ paymentUrl });
});

// ── Admin ────────────────────────────────────────────────────────────────────

const findApplication = async (id) => {
  const application = await PhysicalCertificateRequest.findById(requireId(id));
  if (!application) throw fail(404, 'Application not found');
  return application;
};

const listApplications = handle(async (req, res) => {
  res.json(await PhysicalCertificateRequest.find().sort({ createdAt: -1 }));
});

const checkApplicationPayment = handle(async (req, res) => {
  const application = await findApplication(req.params.id);
  try {
    res.json(await syncPayment(application, req.app.get('io')));
  } catch (error) {
    console.error('Could not check physical certificate payment:', error.message);
    throw fail(502, 'Could not check this payment with Zoho. Please try again.');
  }
});

// The calendar date in India, as YYYY-MM-DD
const indiaDate = (date) => new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

const parseDispatchDate = (input) => {
  const text = String(input ?? '');
  const date = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw fail(400, 'Enter a valid date of dispatch');
  }
  if (text > indiaDate(new Date())) throw fail(400, 'Date of dispatch cannot be in the future');
  return date;
};

// Records the Speed Post details and emails them to the student. Can be repeated on
// a dispatched application, to correct the details or send the email again.
const dispatchApplication = handle(async (req, res) => {
  const application = await findApplication(req.params.id);
  if (application.status === 'awaiting_payment') throw fail(400, 'This application has not been paid yet');

  const trackingId = String(req.body.trackingId ?? '').replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{9}IN$/.test(trackingId)) {
    throw fail(400, 'Enter a valid Speed Post tracking ID, e.g. EE123456789IN');
  }

  application.dispatchedAt = parseDispatchDate(req.body.dispatchDate);
  application.trackingId = trackingId;
  application.status = 'dispatched';
  application.dispatchEmailSentAt = null;
  application.activeKey = undefined; // lets the student apply for another copy
  await application.save();

  // The details are saved by now, so a failed email must not fail the request
  const emailSent = await emailStudentDispatch(application).catch((error) => {
    console.error('Dispatch email failed:', error.message);
    return false;
  });
  if (emailSent) {
    application.dispatchEmailSentAt = new Date();
    await application.save();
  }
  res.json({ emailSent });
});

module.exports = {
  fail,
  handle,
  requireId,
  findDiploma,
  getDegreeApplications,
  applyForDegree,
  getDiplomaApplication,
  applyForDiploma,
  listApplications,
  checkApplicationPayment,
  dispatchApplication
};
