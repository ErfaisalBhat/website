const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization?.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
      console.error(`[auth] ${req.method} ${req.originalUrl} token rejected: ${error.name}: ${error.message}` +
        (process.env.JWT_SECRET ? '' : ' (JWT_SECRET is NOT set!)'));
      return res.status(401).json({ message: `Not authorized, token failed (${error.message})` });
    }
    let user;
    try {
      user = await User.findById(decoded.id).select('-password');
    } catch (error) {
      console.error(`[auth] user lookup failed: ${error.message}`);
      return res.status(500).json({ message: 'Auth user lookup failed', error: error.message });
    }
    if (!user) {
      return res.status(401).json({ message: 'Not authorized, user no longer exists' });
    }
    // A new password signs out every earlier login, including one that was stolen
    if (user.passwordChangedAt && decoded.iat * 1000 < user.passwordChangedAt.getTime()) {
      return res.status(401).json({ message: 'The password was changed. Please log in again.' });
    }
    req.user = user;
    return next();
  }

  if (!token) {
    res.status(401).json({ message: 'Not authorized, no token' });
  }
};

const admin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(401).json({ message: 'Not authorized as admin' });
  }
};

const teacher = (req, res, next) => {
  if (req.user && (req.user.role === 'teacher' || req.user.role === 'admin')) {
    next();
  } else {
    res.status(401).json({ message: 'Not authorized as teacher' });
  }
};

const protectStudent = async (req, res, next) => {
  try {
    if (!req.headers.authorization?.startsWith('Bearer')) {
      return res.status(401).json({ message: 'Not authorized' });
    }

    const token = req.headers.authorization.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Staff logins are signed with the same key, but don't name a student
    if (!decoded.rollNo || !decoded.enrolmentNo) {
      return res.status(401).json({ message: 'Not authorized' });
    }

    // Add student info to request
    req.student = {
      rollNo: decoded.rollNo,
      enrolmentNo: decoded.enrolmentNo
    };

    next();
  } catch (error) {
    res.status(401).json({ message: 'Not authorized' });
  }
};

// Diplomas have no login. The page receives this token together with the diploma, once the
// right date of birth was given.
const protectDiplomaCopy = (req, res, next) => {
  try {
    const { diplomaId } = jwt.verify(req.headers.authorization.split(' ')[1], process.env.JWT_SECRET);
    if (!diplomaId) return res.status(401).json({ message: 'Not authorized' });
    req.diplomaId = diplomaId;
    next();
  } catch (error) {
    res.status(401).json({ message: 'Not authorized' });
  }
};

module.exports = { protect, admin, teacher, protectStudent, protectDiplomaCopy }; 