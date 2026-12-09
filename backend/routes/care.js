const express = require('express');
const { loadDB, saveDB, genId } = require('../db');
const { publish } = require('../services/realtime');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

const nameOf = (db, id) => (db.profiles.find((p) => p.userId === id) || {}).name || 'Unknown';
const now = () => new Date().toISOString();

/* ---------- Daily check-ins ---------- */
router.post('/checkins', requireRole('student'), (req, res) => {
  const { mood, note = '' } = req.body || {};
  if (!['great', 'okay', 'low', 'unwell'].includes(mood)) return res.status(400).json({ error: 'mood must be great, okay, low or unwell.' });
  const db = loadDB();
  const p = db.profiles.find((x) => x.userId === req.user.id) || {};
  const c = { id: genId('chk'), studentId: req.user.id, studentName: p.name, hostelName: p.hostelName, roomNo: p.roomNo, mood, note: String(note).slice(0, 280), at: now() };
  db.checkins.push(c);
  saveDB(db);
  res.status(201).json({ checkin: c });
});

router.get('/checkins', (req, res) => {
  const db = loadDB();
  let list = db.checkins;
  if (req.user.role === 'student') list = list.filter((c) => c.studentId === req.user.id);
  else if (!['teacher', 'warden', 'doctor', 'admin'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden.' });
  res.json({ checkins: list.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200) });
});

/* ---------- Notices (staff -> everyone, or one hostel) ---------- */
router.post('/notices', requireRole('admin', 'warden', 'teacher', 'doctor'), (req, res) => {
  const { title, body = '', audience = 'all', urgent = false } = req.body || {};
  if (!title) return res.status(400).json({ error: 'title is required.' });
  const db = loadDB();
  const n = { id: genId('not'), title: String(title).slice(0, 120), body: String(body).slice(0, 600), audience, urgent: !!urgent, from: nameOf(db, req.user.id), fromRole: req.user.role, at: now() };
  db.notices.push(n);
  saveDB(db);
  publish('notice_new', { id: n.id, by: req.user.id, title: n.title, urgent: n.urgent, from: n.from });
  res.status(201).json({ notice: n });
});

router.get('/notices', (req, res) => {
  const db = loadDB();
  res.json({ notices: db.notices.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50) });
});

/* ---------- Appointments (student -> doctor) ---------- */
router.post('/appointments', requireRole('student'), (req, res) => {
  const { reason, preferredTime = '', doctorId = '' } = req.body || {};
  if (!reason) return res.status(400).json({ error: 'Tell the doctor briefly why you want to visit.' });
  const db = loadDB();
  const a = { id: genId('apt'), studentId: req.user.id, studentName: nameOf(db, req.user.id), reason: String(reason).slice(0, 300), preferredTime, status: 'requested', at: now() };
  if (doctorId) { // booking a specific doctor from the Doctors page
    const d = db.doctors.find((x) => x.id === doctorId);
    if (!d || !d.userId) return res.status(400).json({ error: 'That doctor cannot take bookings in the app. Call them instead.' });
    Object.assign(a, { doctorId: d.id, doctorUserId: d.userId, doctorName: d.name });
  }
  db.appointments.push(a);
  saveDB(db);
  publish('appointment_new', { id: a.id, by: req.user.id, studentName: a.studentName }, a.doctorUserId ? { users: [a.doctorUserId], roles: ['admin'] } : { roles: ['doctor', 'admin'] });
  res.status(201).json({ appointment: a });
});

router.get('/appointments', (req, res) => {
  const db = loadDB();
  let list = db.appointments;
  if (req.user.role === 'student') list = list.filter((a) => a.studentId === req.user.id);
  else if (!['doctor', 'admin', 'warden'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden.' });
  // a doctor sees requests addressed to them plus the general (unassigned) ones
  if (req.user.role === 'doctor') list = list.filter((a) => !a.doctorUserId || a.doctorUserId === req.user.id);
  res.json({ appointments: list.sort((a, b) => b.at.localeCompare(a.at)) });
});

router.patch('/appointments/:id', requireRole('doctor'), (req, res) => {
  const { status, slot = '', note = '' } = req.body || {};
  if (!['confirmed', 'completed', 'declined'].includes(status)) return res.status(400).json({ error: 'status must be confirmed, completed or declined.' });
  const db = loadDB();
  const a = db.appointments.find((x) => x.id === req.params.id);
  if (!a) return res.status(404).json({ error: 'Appointment not found.' });
  Object.assign(a, { status, slot, doctorNote: note, doctor: nameOf(db, req.user.id) });
  saveDB(db);
  publish('appointment_update', { id: a.id, by: req.user.id, status, doctor: a.doctor }, { users: [a.studentId] });
  res.json({ appointment: a });
});

/* ---------- Requests (student -> warden): escort, medical leave, outpass ---------- */
router.post('/requests', requireRole('student'), (req, res) => {
  const { kind, details = '' } = req.body || {};
  if (!['Hospital escort', 'Medical leave', 'Late-night outpass'].includes(kind)) return res.status(400).json({ error: 'Unknown request type.' });
  const db = loadDB();
  const p = db.profiles.find((x) => x.userId === req.user.id) || {};
  const r = { id: genId('req'), studentId: req.user.id, studentName: p.name, hostelName: p.hostelName, roomNo: p.roomNo, kind, details: String(details).slice(0, 300), status: 'pending', at: now() };
  db.requests.push(r);
  saveDB(db);
  publish('request_new', { id: r.id, by: req.user.id, studentName: r.studentName, kind }, { roles: ['warden', 'admin'] });
  res.status(201).json({ request: r });
});

router.get('/requests', (req, res) => {
  const db = loadDB();
  let list = db.requests;
  if (req.user.role === 'student') list = list.filter((r) => r.studentId === req.user.id);
  else if (!['warden', 'admin', 'teacher'].includes(req.user.role)) return res.status(403).json({ error: 'Forbidden.' });
  res.json({ requests: list.sort((a, b) => b.at.localeCompare(a.at)) });
});

router.patch('/requests/:id', requireRole('warden', 'admin'), (req, res) => {
  const { status } = req.body || {};
  if (!['approved', 'declined', 'forwarded'].includes(status)) return res.status(400).json({ error: 'status must be approved, declined or forwarded.' });
  const db = loadDB();
  const r = db.requests.find((x) => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'Request not found.' });
  Object.assign(r, { status, decidedBy: nameOf(db, req.user.id), decidedAt: now() });
  saveDB(db);
  publish('request_update', { id: r.id, by: req.user.id, status, kind: r.kind }, { users: [r.studentId] });
  res.json({ request: r });
});

/* ---------- Who to call: the numbers shown on the student's Home page ---------- */
router.get('/contacts', (req, res) => {
  const db = loadDB();
  const me = db.profiles.find((p) => p.userId === req.user.id) || {};
  const wardens = db.profiles.filter((p) => p.role === 'warden');
  const w = wardens.find((x) => x.hostelName && x.hostelName === me.hostelName) || wardens[0];
  const doc = db.doctors.find((d) => d.available && d.source === 'campus') || db.doctors.find((d) => d.available);
  res.json({
    ambulance: { label: 'Ambulance / emergency', phone: process.env.AMBULANCE_NUMBER || '112' },
    warden: w ? { name: w.name, phone: w.contact || w.phone || '', hostelName: w.hostelName || '' } : null,
    doctor: doc ? { name: doc.name, phone: doc.phone || '', hospital: doc.hospital || '' } : null,
    personal: me.emergencyContactPhone ? { name: me.emergencyContactName || 'My emergency contact', phone: me.emergencyContactPhone } : null
  });
});

module.exports = router;
