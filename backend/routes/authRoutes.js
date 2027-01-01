const express = require('express');
const { login } = require('../controllers/authController');
const { limitStaffLogin } = require('../middleware/rateLimiters');
const router = express.Router();

// Login route
router.post('/login', limitStaffLogin, login);

module.exports = router;
