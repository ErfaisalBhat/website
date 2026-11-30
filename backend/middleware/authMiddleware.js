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
    try {
      req.user = await User.findById(decoded.id).select('-password');
    } catch (error) {
      console.error(`[auth] user lookup failed: ${error.message}`);
      return res.status(500).json({ message: 'Auth user lookup failed', error: error.message });
    }
    if (!req.user) {
      return res.status(401).json({ message: 'Not authorized, user no longer exists' });
    }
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

module.exports = { protect, admin, teacher, protectStudent }; 