const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { loadDB, saveDB, genId, ensureDoctors } = require('../db');
const { ROLES, pickProfileFields } = require('../roles');
const { authenticate } = require('../middleware/auth');
const { validateEmail, checkFormat } = require('../services/emailValidator');
const { sendResetCode, sendWelcome, configured: smtpOn } = require('../services/mailer');

const router = express.Router();

// ---- brute-force protection: 5 wrong passwords locks that email for 15 minutes (in memory) ----
const fails = new Map();
const LOCK_MS = 15 * 60 * 1000;
function lockedFor(email) {
  const f = fails.get(email);
  if (!f || f.count < 5) return 0;
  const left = f.at + LOCK_MS - Date.now();
  if (left <= 0) { fails.delete(email); return 0; }
  return Math.ceil(left / 60000);
}
function noteFail(email) { const f = fails.get(email) || { count: 0, at: 0 }; f.count += 1; f.at = Date.now(); fails.set(email, f); }

const resets = new Map(); // email -> { code, exp, tries }


function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET || 'dev_secret',
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// POST /api/auth/register
// body: { email, password, role, profile: { ...role-specific fields } }
router.post('/register', async (req, res) => {
  const { email: rawEmail, password, role, profile } = req.body || {};
  const email = typeof rawEmail === 'string' ? rawEmail.trim() : rawEmail;

  if (!email || !password || !role) {
    return res.status(400).json({ error: 'email, password and role are required.' });
  }
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: `role must be one of: ${ROLES.join(', ')}` });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  // Only real, deliverable email addresses may create an account.
  const check = await validateEmail(email);
  if (!check.valid) return res.status(400).json({ error: check.message, field: 'email', reason: check.reason, suggestion: check.suggestion });

  const db = loadDB();
  const exists = db.users.find((u) => u.email.toLowerCase() === check.email.toLowerCase());
  if (exists) return res.status(409).json({ error: 'An account with this email already exists.' });

  const user = {
    id: genId('user'),
    email: check.email.toLowerCase(),
    passwordHash: bcrypt.hashSync(password, 10),
    role,
    createdAt: new Date().toISOString()
  };
  db.users.push(user);

  const profileRecord = { userId: user.id, role, ...pickProfileFields(role, profile) };
  db.profiles.push(profileRecord);

  saveDB(db);
  ensureDoctors(db) && saveDB(db); // a new doctor account gets a directory entry so students can find them
  sendWelcome(user.email, profileRecord.name, role); // fire and forget - never blocks signup

  const token = signToken(user);
  res.status(201).json({
    token,
    user: { id: user.id, email: user.email, role: user.role },
    profile: profileRecord
  });
});

// POST /api/auth/login
// body: { email, password }
router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email and password are required.' });

  const key = String(email).toLowerCase();
  const mins = lockedFor(key);
  if (mins) return res.status(429).json({ error: `Too many failed attempts. Try again in ${mins} minute${mins > 1 ? 's' : ''}, or reset your password.` });

  const db = loadDB();
  const user = db.users.find((u) => u.email.toLowerCase() === key);
  if (!user || !user.passwordHash || !bcrypt.compareSync(password, user.passwordHash)) {
    noteFail(key);
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  fails.delete(key);

  const profile = db.profiles.find((p) => p.userId === user.id) || null;
  const token = signToken(user);
  res.json({ token, user: { id: user.id, email: user.email, role: user.role }, profile });
});

// GET /api/auth/me
router.get('/me', authenticate, (req, res) => {
  const db = loadDB();
  const user = db.users.find((u) => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const profile = db.profiles.find((p) => p.userId === user.id) || null;
  res.json({ user: { id: user.id, email: user.email, role: user.role }, profile });
});

// GET /api/auth/config - lets the login page know whether Google sign-in is set up
router.get('/config', (req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '' }));

// POST /api/auth/google { credential, role?, profile? }
// Verifies the Google ID token, then signs in the matching account. New people must pick a role first.
router.post('/google', async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) return res.status(501).json({ error: 'Google sign-in is not set up yet. Add GOOGLE_CLIENT_ID to backend/.env.' });
  const { credential, role, profile } = req.body || {};
  if (!credential) return res.status(400).json({ error: 'Missing Google credential.' });
  let info;
  try {
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
    info = await r.json();
    if (!r.ok) throw new Error('rejected');
  } catch (e) {
    return res.status(401).json({ error: 'Google could not verify this sign-in. Try again.' });
  }
  if (info.aud !== clientId || String(info.email_verified) !== 'true') return res.status(401).json({ error: 'This Google account could not be verified.' });

  const email = String(info.email).toLowerCase();
  const db = loadDB();
  let user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    if (!role) return res.json({ needsProfile: true, email, name: info.name || '' });
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Choose a valid role.' });
    user = { id: genId('user'), email, passwordHash: '', role, createdAt: new Date().toISOString(), google: true };
    db.users.push(user);
    db.profiles.push({ userId: user.id, role, ...pickProfileFields(role, { name: info.name, ...(profile || {}) }) });
    saveDB(db);
  }
  const prof = db.profiles.find((p) => p.userId === user.id) || null;
  res.json({ token: signToken(user), user: { id: user.id, email: user.email, role: user.role }, profile: prof });
});

// POST /api/auth/forgot { email } - creates a 6-digit code valid for 10 minutes and emails it.
// Without SMTP settings the code is printed in the server terminal instead (delivery: 'console').
router.post('/forgot', async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  if (!checkFormat(email).ok) return res.status(400).json({ error: 'Enter a valid email address.' });
  const db = loadDB();
  let delivery = smtpOn() ? 'email' : 'console';
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    resets.set(email, { code, exp: Date.now() + 10 * 60000, tries: 0 });
    delivery = (await sendResetCode(email, code)).delivery;
  }
  res.json({ ok: true, delivery, message: 'If that account exists, a reset code has been generated.' });
});

// POST /api/auth/reset { email, code, password }
router.post('/reset', (req, res) => {
  const { email: e, code, password } = req.body || {};
  const email = String(e || '').toLowerCase();
  if (!password || password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  const r = resets.get(email);
  if (!r || r.exp < Date.now() || r.tries >= 5 || r.code !== String(code)) {
    if (r) r.tries += 1;
    return res.status(400).json({ error: 'That code is wrong or has expired. Request a new one.' });
  }
  const db = loadDB();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user) return res.status(400).json({ error: 'That code is wrong or has expired. Request a new one.' });
  user.passwordHash = bcrypt.hashSync(password, 10);
  saveDB(db);
  resets.delete(email); fails.delete(email);
  res.json({ ok: true });
});

// POST /api/auth/change-password { currentPassword, newPassword }
// A wrong current password counts toward the same lockout as sign-in, so a stolen session can't be used to guess it.
router.post('/change-password', authenticate, (req, res) => {
  const { currentPassword = '', newPassword = '' } = req.body || {};
  if (typeof newPassword !== 'string' || newPassword.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  const db = loadDB();
  const user = db.users.find((u) => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const key = user.email.toLowerCase();
  const mins = lockedFor(key);
  if (mins) return res.status(429).json({ error: `Too many failed attempts. Try again in ${mins} minute${mins > 1 ? 's' : ''}.` });
  if (user.passwordHash) { // Google-only accounts have no password yet, so they can simply set one
    if (!bcrypt.compareSync(String(currentPassword), user.passwordHash)) { noteFail(key); return res.status(401).json({ error: 'Your current password is not correct.' }); }
    if (bcrypt.compareSync(newPassword, user.passwordHash)) return res.status(400).json({ error: 'Choose a password different from the current one.' });
  }
  user.passwordHash = bcrypt.hashSync(newPassword, 10);
  fails.delete(key);
  saveDB(db);
  res.json({ ok: true });
});

module.exports = router;
