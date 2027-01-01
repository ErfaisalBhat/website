require('dotenv').config();
require('./jobs/cornJobs');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const multer = require('multer');
const path = require('path');
const User = require('./models/User');

// Import routes
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const teacherRoutes = require('./routes/teacherRoutes');
const studentRoutes = require('./routes/studentRoutes');
const searchRoutes = require('./routes/searchRoutes');
const diplomaRoutes = require('./routes/diplomaRoutes');
const zohoRoutes = require('./routes/zohoRoutes');
const app = express();
const PORT = process.env.PORT || 5000;

// Behind nginx or a hosting proxy, this finds the visitor's own address, which the login
// limits need. Only a proxy on this machine or its private network is believed.
app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);

// ✅ **CORS Configuration**
// Only our own websites may use this API from a browser. To allow another one, add its
// address to ALLOWED_ORIGINS in .env (separate several with commas).
const extraOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean);
const isAllowedOrigin = (origin) => (
  /^https:\/\/([a-z0-9-]+\.)*vminstitute\.in$/.test(origin) ||
  extraOrigins.includes(origin) ||
  (process.env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
);

const corsOptions = {
  // No origin means the request didn't come from a page on another website
  origin: (origin, callback) => callback(null, !origin || isAllowedOrigin(origin)),
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "Origin", "Accept"],
  credentials: true,
  optionsSuccessStatus: 200
};

// ✅ **Security Headers**
app.use(helmet({
  // The certificate pages show images from /uploads, and they are on another address
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  strictTransportSecurity: { maxAge: 31536000, includeSubDomains: false }
}));

// ✅ **Apply CORS Middleware**
app.use(cors(corsOptions));

// ✅ **Ensure Preflight Requests Work**
app.options("*", cors(corsOptions));

// ✅ **Other Middleware**
app.use(express.json({
  // Names starting with $ are MongoDB instructions. No page of ours sends them.
  reviver: (key, value) => (key.startsWith('$') ? undefined : value),
  // Zoho signs the exact bytes it sends, so they are kept for checking the signature
  verify: (req, res, buffer) => {
    if (req.originalUrl.startsWith('/api/zoho/')) req.rawBody = buffer;
  }
}));

// Only images are public. Anything else that ends up in this folder stays private.
const publicImages = [
  (req, res, next) => (/\.(png|jpe?g|webp)$/i.test(req.path) ? next() : res.status(404).json({ message: 'Not found' })),
  express.static(path.join(__dirname, 'uploads'))
];
app.use('/uploads', publicImages);
app.use('/api/uploads', publicImages);

// ✅ **Debugging Middleware (Logs Every Request)**
// Never log req.body: it holds passwords and dates of birth
app.use((req, res, next) => {
  console.log('🔹 Request:', req.method, req.path);
  next();
});

// ✅ **Check Every JSON Answer Before It Is Sent**
// req.user is only set once a staff login has been checked
app.use((req, res, next) => {
  const originalJson = res.json;
  res.json = function(body) {
    if (res.statusCode >= 500 && body?.error) {
      console.error('❌', req.method, req.path, body.error);
      // The technical reason helps staff, but would show strangers how the server is built
      const { error, stack, ...safe } = body;
      body = req.user ? { ...safe, error } : safe;
    }
    // Staff changes refresh every open dashboard
    if (req.user && ['POST', 'PUT', 'DELETE'].includes(req.method) && res.statusCode >= 200 && res.statusCode < 300) {
      req.app.get('io')?.emit('data_updated');
    }
    return originalJson.call(this, body);
  };
  next();
});

// ✅ **Connect to MongoDB**
mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    console.log('✅ Connected to MongoDB');
    if (!(await User.exists({ role: 'admin' }))) {
      console.warn('⚠️ There is no admin account yet. Create one with: node utils/setPassword.js <email>');
    }
  })
  .catch((error) => console.error('❌ MongoDB connection error:', error));

// ✅ **Mount Routes**
app.use('/api/search', searchRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/teacher', teacherRoutes);
app.use('/api/student', studentRoutes);
app.use('/api/diplomas', diplomaRoutes);
app.use('/api/zoho', zohoRoutes);

// ✅ **Basic Route**
app.get('/', (req, res) => {
  res.send('✅ API is running successfully!');
});

// ✅ **Error Handling Middleware**
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof multer.MulterError) {
    return err.code === 'LIMIT_FILE_SIZE'
      ? res.status(413).json({ message: 'This file is too large.' })
      : res.status(400).json({ message: 'The upload could not be read.' });
  }
  if (err.status >= 400 && err.status < 500) {
    // err.type is set when the request itself was unreadable, such as broken JSON
    return res.status(err.status).json({ message: err.type ? 'The request could not be read.' : err.message });
  }

  console.error('❌ Error:', err);
  res.status(500).json({ message: 'Something went wrong!' });
});

// ✅ **404 Handler**
app.use((req, res) => {
  res.status(404).json({ message: '❌ Route not found' });
});

const http = require('http');
const { Server } = require('socket.io');

const server = http.createServer(app);
const io = new Server(server, { cors: corsOptions });

app.set('io', io);

io.on('connection', (socket) => {
  console.log('🔹 WebSocket connected:', socket.id);
  socket.on('disconnect', () => {
    console.log('🔹 WebSocket disconnected:', socket.id);
  });
});

// ✅ **Start Server**
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});
