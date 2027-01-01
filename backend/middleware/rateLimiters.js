// Stops people from guessing dates of birth and passwords by trying them all.
// The counts are kept in memory, so restarting the server clears them.

const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { toText } = require('../utils/validation');

const MINUTE = 60 * 1000;

const limitWrongAttempts = ({ message, ...options }) => rateLimit({
  // Only wrong details (HTTP 401) count, so whoever gets theirs right is never held up
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 401,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message },
  ...options
});

const TRY_LATER = 'Too many wrong attempts. Please try again after one hour.';
const keyText = (value) => toText(value).toLowerCase().slice(0, 100);

// Loose, because a whole college can share one internet connection on result day
const perConnection = limitWrongAttempts({
  windowMs: 15 * MINUTE,
  limit: 300,
  // If a proxy doesn't pass the visitor's address on, everybody seems to have the proxy's
  // own address, and a single shared count would lock all students out
  skip: (req) => req.app.get('trust proxy fn')(req.ip, 0),
  message: 'Too many wrong attempts from this internet connection. Please try again after 15 minutes.'
});

// Counted per roll number wherever the guesses come from: there are only a few thousand
// likely dates of birth, so many computers together could get through them
const perRollNo = () => limitWrongAttempts({
  windowMs: 60 * MINUTE,
  limit: 10,
  keyGenerator: (req) => keyText(req.body.rollNo),
  message: TRY_LATER
});

// Counted per account and connection, so a stranger can't lock the real admin out
const perStaffAccount = limitWrongAttempts({
  windowMs: 60 * MINUTE,
  limit: 10,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)} ${keyText(req.body.email)}`,
  message: TRY_LATER
});

module.exports = {
  limitStaffLogin: [perConnection, perStaffAccount],
  limitDegreeLogin: [perConnection, perRollNo()],
  limitDiplomaLookup: [perConnection, perRollNo()]
};
