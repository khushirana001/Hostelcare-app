require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const authRoutes = require('./routes/auth');
const profileRoutes = require('./routes/profile');
const emergencyRoutes = require('./routes/emergency');
const insuranceRoutes = require('./routes/insurance');
const claimsRoutes = require('./routes/claims');
const adminRoutes = require('./routes/admin');
const careRoutes = require('./routes/care');
const emailRoutes = require('./routes/email');
const doctorRoutes = require('./routes/doctors');
const eventRoutes = require('./routes/events');
const security = require('./middleware/security');
const activity = require('./middleware/activity');
const { rateLimit } = require('./middleware/rateLimit');

const app = express();
app.disable('x-powered-by');
app.use(security);
app.use(cors());
app.use(express.json({ limit: '100kb' }));

// Warn loudly if the login-token secret was left at a guessable value.
const weakSecret = !process.env.JWT_SECRET || /^(dev_secret|change|replace|secret)/i.test(process.env.JWT_SECRET) || process.env.JWT_SECRET.length < 16;
if (weakSecret) console.warn('\n[HostelCare] WARNING: JWT_SECRET in backend/.env is missing or weak. Set a long random value before sharing this app.\n');

// Serve frontend directory
const frontendDir = path.join(__dirname, '../frontend');
app.use(express.static(frontendDir));

// API Endpoints
app.get('/api/health', (req, res) => res.json({ status: 'ok', service: 'hostelcare-backend' }));

// Rate limits. Reset emails are real now, so /forgot is limited per address and per IP to stop email bombing.
app.use('/api', rateLimit({ windowMs: 60 * 1000, max: 600 }));
app.use('/api/auth/login', rateLimit({ windowMs: 10 * 60 * 1000, max: 60, message: 'Too many sign-in attempts from this device. Wait a few minutes.' }));
app.use('/api/auth/register', rateLimit({ windowMs: 60 * 60 * 1000, max: 40, message: 'Too many sign-ups from this device. Try again later.' }));
app.use('/api/auth/forgot', rateLimit({ windowMs: 10 * 60 * 1000, max: 8, message: 'Too many reset requests. Wait a few minutes.' }));
app.use('/api/auth/forgot', rateLimit({ windowMs: 10 * 60 * 1000, max: 3, key: (req) => String((req.body || {}).email || '').toLowerCase(), message: 'A reset code was already sent to that address. Check your inbox, or wait a few minutes.' }));
app.use('/api', activity);

app.use('/api/events', eventRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/emergency', emergencyRoutes);
app.use('/api/insurance', insuranceRoutes);
app.use('/api/claims', claimsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/care', careRoutes);
app.use('/api/email', emailRoutes);
app.use('/api/doctors', doctorRoutes);

// Fallback route for SPA / frontend entry
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API route not found.' });
  }
  res.sendFile(path.join(frontendDir, 'index.html'));
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`HostelCare API running on http://localhost:${PORT}`));
