const Result = require('../models/Result');
const { isFailedResult } = require('./studentController');
const { fail, handle, requireId, findDiploma } = require('./physicalCertificateController');
const { isConfigured } = require('../utils/zohoPayments');
const { FEE_KEYS, MAX_FEE, DEFAULT_DEGREE_ONLINE_FEE, getFees, isValidFee, saveFees } = require('../utils/certificateFees');
const { getDegreeAccess, getDiplomaAccess, startOnlinePayment } = require('../utils/onlineCertificatePayments');

// The hosted checkout page used before payment links. Its price is fixed in Zoho.
const FIXED_CHECKOUT_URL = 'https://zohosecurepay.in/checkout/fnh3kn7z-cgd9qc5qmabi4/Payment-For-Certificate';

const startPayment = async (options) => {
  if (!isConfigured()) throw fail(503, 'Online payment is not available yet. Please contact the Examination Branch.');
  try {
    return await startOnlinePayment(options);
  } catch (error) {
    console.error('Could not start online certificate payment:', error.message);
    throw fail(502, 'Could not start the payment. Please try again in a few minutes.');
  }
};

const payForDegree = handle(async (req, res) => {
  const { rollNo, enrolmentNo } = req.student;
  const result = await Result.findOne({
    _id: requireId(req.body.resultId),
    rollNo,
    enrolmentNo,
    status: 'approved'
  });
  if (!result || isFailedResult(result)) throw fail(404, 'Certificate not found');

  const access = await getDegreeAccess(result);
  if (access.allowed) throw fail(409, 'This certificate is already available to download.');

  // Without payment link credentials, keep using the fixed page while its price is right.
  // The webhook unlocks the result marked here.
  if (!isConfigured() && access.fee === DEFAULT_DEGREE_ONLINE_FEE) {
    result.paymentInitiated = true;
    result.paymentInitiatedAt = new Date();
    await result.save();
    return res.json({ paymentUrl: FIXED_CHECKOUT_URL });
  }

  res.json({
    paymentUrl: await startPayment({ type: 'degree', certificate: result, fee: access.fee, returnPath: '/student' })
  });
});

// No login: roll number + date of birth, like the other diploma requests
const payForDiploma = handle(async (req, res) => {
  const cert = await findDiploma(req.body);
  const access = await getDiplomaAccess(cert);
  if (access.allowed) throw fail(409, 'This certificate is already available to download.');
  res.json({
    paymentUrl: await startPayment({ type: 'diploma', certificate: cert, fee: access.fee, returnPath: '/student/diploma' })
  });
});

// ── Admin ────────────────────────────────────────────────────────────────────

const getCertificateFees = handle(async (req, res) => {
  res.json(await getFees());
});

const updateCertificateFees = handle(async (req, res) => {
  if (!FEE_KEYS.every((key) => isValidFee(req.body[key]))) {
    throw fail(400, `Enter every fee in whole rupees, from 0 to ${MAX_FEE}`);
  }
  res.json(await saveFees(req.body, req.user._id));
});

module.exports = { payForDegree, payForDiploma, getCertificateFees, updateCertificateFees };
