const User = require('../models/User');
const jwt = require('jsonwebtoken');
const { toText, isDefaultPassword } = require('../utils/validation');

// Admins and teachers only. Students use their roll number and date of birth instead.
const login = async (req, res) => {
  try {
    const email = toText(req.body.email);
    const { password } = req.body;

    if (!email || !password || typeof password !== 'string') {
      return res.status(400).json({ message: 'Please provide email and password' });
    }

    const user = await User.findOne({ email, role: { $in: ['admin', 'teacher'] } });
    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    if (isDefaultPassword(password)) {
      // The visitor gets the usual answer, so a stranger can't tell that the password was right.
      // The reason goes to the server log only.
      console.warn(`⚠️ Login refused: ${user.email} still has a publicly known password. ` +
        `Set a new one with: node utils/setPassword.js ${user.email}`);
      return res.status(401).json({ message: 'Invalid email or password' });
    }

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      token: jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1d' }),
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error' });
  }
};

module.exports = { login };
