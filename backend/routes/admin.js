const express = require('express');
const fs = require('fs');
const path = require('path');
const { loadDB, saveDB } = require('../db');
const { configured: smtpOn } = require('../services/mailer');
const { online } = require('../services/realtime');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate, requireRole('admin'));

// GET /api/admin/people - every account with its profile, grouped by role, plus per-student care data
router.get('/people', (req, res) => {
  const db = loadDB();
  const people = db.users.map((u) => {
    const profile = db.profiles.find((p) => p.userId === u.id) || {};
    const { userId, role, ...fields } = profile;
    const out = { id: u.id, email: u.email, role: u.role, joined: u.createdAt || null, ...fields };
    if (u.role === 'student') {
      const policy = db.policies.find((p) => p.studentId === u.id);
      const lastCheckin = db.checkins.filter((c) => c.studentId === u.id).sort((a, b) => b.at.localeCompare(a.at))[0];
      out.insurance = policy ? policy.status : 'not enrolled';
      out.claims = db.claims.filter((c) => c.studentId === u.id).length;
      out.emergencies = db.emergencies.filter((e) => e.studentId === u.id).length;
      out.lastMood = lastCheckin ? lastCheckin.mood : null;
    }
    return out;
  });
  const counts = {};
  people.forEach((p) => { counts[p.role] = (counts[p.role] || 0) + 1; });
  res.json({ people, counts });
});

// GET /api/admin/stats - numbers for the home charts
router.get('/stats', (req, res) => {
  const db = loadDB();
  const by = (list, key) => list.reduce((m, x) => { m[x[key]] = (m[x[key]] || 0) + 1; return m; }, {});
  const hostels = {};
  db.profiles.filter((p) => p.role === 'student').forEach((p) => { hostels[p.hostelName || 'Unassigned'] = (hostels[p.hostelName || 'Unassigned'] || 0) + 1; });
  // last 14 days of SOS alerts, oldest first
  const days = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); days.push(d); }
  const dayKey = (d) => d.toDateString();
  const perDay = Object.fromEntries(days.map((d) => [dayKey(d), 0]));
  db.emergencies.forEach((e) => { const k = dayKey(new Date(e.createdAt)); if (k in perDay) perDay[k] += 1; });
  const emergenciesLast14 = days.map((d) => ({ label: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), count: perDay[dayKey(d)] }));
  // average minutes between "reported" and the first responder being assigned
  const gaps = db.emergencies.map((e) => { const r = (e.timeline || []).find((t) => t.status !== 'reported' && t.by !== 'student'); return r ? (new Date(r.at) - new Date(e.createdAt)) / 60000 : null; }).filter((g) => g != null && g >= 0);
  res.json({
    emergenciesLast14,
    avgResponseMinutes: gaps.length ? +(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1) : null,
    activeEmergencies: db.emergencies.filter((e) => e.status !== 'resolved').length,
    recentActivity: (db.activity || []).slice(-8).reverse(),
    emergenciesByStatus: by(db.emergencies, 'status'),
    emergenciesByType: by(db.emergencies, 'type'),
    claimsByStatus: by(db.claims, 'status'),
    moods: by(db.checkins, 'mood'),
    studentsByHostel: hostels,
    openRequests: db.requests.filter((r) => r.status === 'pending').length,
    openAppointments: db.appointments.filter((a) => a.status === 'requested').length
  });
});

// DELETE /api/admin/people/:id - remove an account (admins cannot delete themselves)
router.delete('/people/:id', (req, res) => {
  if (req.params.id === req.user.id) return res.status(400).json({ error: 'You cannot remove your own account.' });
  const db = loadDB();
  const before = db.users.length;
  db.users = db.users.filter((u) => u.id !== req.params.id);
  db.profiles = db.profiles.filter((p) => p.userId !== req.params.id);
  db.doctors = (db.doctors || []).filter((d) => d.userId !== req.params.id);
  if (db.users.length === before) return res.status(404).json({ error: 'Account not found.' });
  saveDB(db);
  res.json({ ok: true });
});

/* ---------- Data viewer: see everything stored in the backend ---------- */
const DB_FILE = path.join(__dirname, '..', 'data', 'db.json');

// Rows leave the server without secrets. Passwords are replaced by a simple yes/no flag.
function safeRow(name, row) {
  if (name !== 'users') return row;
  const { passwordHash, ...rest } = row;
  return { ...rest, hasPassword: !!passwordHash };
}
const collectionNames = (db) => Object.keys(db).filter((k) => Array.isArray(db[k]));
const flat = (v) => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
function toCsv(rows) {
  const cols = [...rows.reduce((set, r) => { Object.keys(r).forEach((k) => set.add(k)); return set; }, new Set())];
  const q = (v) => `"${flat(v).replace(/"/g, '""')}"`;
  return [cols.map(q).join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\r\n');
}

// GET /api/admin/data - every collection with its row count, plus server/storage/email status
router.get('/data', (req, res) => {
  const db = loadDB();
  let file = null;
  try { const st = fs.statSync(DB_FILE); file = { path: 'backend/data/db.json', sizeKb: +(st.size / 1024).toFixed(1), modified: st.mtime.toISOString() }; } catch (e) { /* ignore */ }
  const recent = (db.emailLog || []).slice(-50);
  res.json({
    collections: collectionNames(db).map((name) => ({ name, count: db[name].length })),
    file,
    system: {
      liveConnections: online(), node: process.version, uptimeMinutes: Math.round(process.uptime() / 60),
      emailValidation: process.env.EMAIL_API_KEY ? 'format + domain (DNS) + mailbox (Abstract API)' : 'format + domain (DNS)',
      emailStrict: String(process.env.EMAIL_STRICT || '').toLowerCase() === 'true',
      smtp: smtpOn() ? 'configured - emails are sent' : 'not configured - emails are printed in the server terminal',
      emailsSent: recent.filter((m) => m.status === 'sent').length, emailsFailed: recent.filter((m) => m.status === 'failed').length
    }
  });
});

// GET /api/admin/data/:name?q=text&limit=200&offset=0 - rows of one collection, newest last
router.get('/data/:name', (req, res) => {
  const db = loadDB(), name = req.params.name;
  if (!collectionNames(db).includes(name)) return res.status(404).json({ error: 'No such collection.' });
  const q = String(req.query.q || '').toLowerCase();
  const limit = Math.min(parseInt(req.query.limit, 10) || 200, 1000), offset = parseInt(req.query.offset, 10) || 0;
  let rows = db[name].map((r) => safeRow(name, r));
  if (q) rows = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  res.json({ name, total: rows.length, offset, rows: rows.slice(offset, offset + limit) });
});

// GET /api/admin/data/:name/export?format=json|csv - download one collection
router.get('/data/:name/export', (req, res) => {
  const db = loadDB(), name = req.params.name;
  if (!collectionNames(db).includes(name)) return res.status(404).json({ error: 'No such collection.' });
  const rows = db[name].map((r) => safeRow(name, r));
  if (req.query.format === 'csv') {
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}.csv"` });
    return res.send(toCsv(rows));
  }
  res.set({ 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${name}.json"` });
  res.send(JSON.stringify(rows, null, 2));
});

module.exports = router;
