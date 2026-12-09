const express = require('express');
const { loadDB, saveDB, genId, campus } = require('../db');
const { publish } = require('../services/realtime');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

// Simple, transparent keyword-based priority flagging.
// This never diagnoses a condition - it only helps route the alert faster; a human always reviews it.
function flagPriority(description = '') {
  const text = description.toLowerCase();
  const high = ["can't stand", 'unconscious', 'bleeding', 'chest pain', "can't breathe", 'severe'];
  if (high.some((kw) => text.includes(kw))) return 'High';
  return 'Medium';
}

// POST /api/emergency - student presses SOS
router.post('/', requireRole('student'), (req, res) => {
  const { type = 'General', description = '', coordinates = null } = req.body || {};
  const db = loadDB();
  const profile = db.profiles.find((p) => p.userId === req.user.id);
  if (!profile) return res.status(404).json({ error: 'Complete your profile before reporting an emergency.' });

  const emergency = {
    id: genId('sos'),
    studentId: req.user.id,
    studentName: profile.name,
    type,
    description,
    priority: flagPriority(description),
    humanReviewRequired: true,
    status: 'reported',
    location: { hostelName: profile.hostelName, roomNo: profile.roomNo, floor: profile.floor },
    coordinates: coordinates || campus(),
    timeline: [{ status: 'reported', at: new Date().toISOString() }],
    createdAt: new Date().toISOString()
  };
  // Snapshot the student's medical card so responders see allergies / blood group immediately.
  // It is only attached when the student has filled it in, and only staff roles can read emergencies.
  const medical = {};
  ['bloodGroup', 'allergies', 'conditions', 'medications', 'emergencyContactName', 'emergencyContactPhone'].forEach((k) => { if (profile[k]) medical[k] = profile[k]; });
  if (Object.keys(medical).length) emergency.medical = medical;
  db.emergencies.push(emergency);
  saveDB(db);
  publish('sos_new', { id: emergency.id, by: req.user.id, studentName: profile.name, type, priority: emergency.priority, hostelName: profile.hostelName, roomNo: profile.roomNo }, { roles: ['warden', 'doctor', 'admin'] });
  res.status(201).json({ emergency });
});

// GET /api/emergency - staff view of all emergencies (optionally filter by status)
router.get('/', requireRole('warden', 'doctor', 'admin'), (req, res) => {
  const db = loadDB();
  const { status } = req.query;
  let list = db.emergencies;
  if (status) list = list.filter((e) => e.status === status);
  res.json({ emergencies: list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)) });
});

// GET /api/emergency/:id - a student can view their own; staff can view any
router.get('/:id', (req, res) => {
  const db = loadDB();
  const emergency = db.emergencies.find((e) => e.id === req.params.id);
  if (!emergency) return res.status(404).json({ error: 'Emergency not found.' });
  if (req.user.role === 'student' && emergency.studentId !== req.user.id) {
    return res.status(403).json({ error: 'You can only view your own emergency reports.' });
  }
  res.json({ emergency });
});

// PATCH /api/emergency/:id - warden/doctor update status
// body: { status: 'responder_assigned' | 'on_the_way' | 'reached_student' | 'hospital_required' | 'resolved' }
router.patch('/:id', requireRole('warden', 'doctor'), (req, res) => {
  const { status } = req.body || {};
  const allowed = ['responder_assigned', 'on_the_way', 'reached_student', 'hospital_required', 'ambulance_dispatched', 'resolved'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${allowed.join(', ')}` });
  }
  const db = loadDB();
  const emergency = db.emergencies.find((e) => e.id === req.params.id);
  if (!emergency) return res.status(404).json({ error: 'Emergency not found.' });

  emergency.status = status;
  emergency.timeline.push({ status, at: new Date().toISOString(), by: req.user.role });
  saveDB(db);
  publish('sos_update', { id: emergency.id, by: req.user.id, status, studentName: emergency.studentName }, { roles: ['warden', 'doctor', 'admin'], users: [emergency.studentId] });
  res.json({ emergency });
});

// POST /api/emergency/:id/cancel - the student says "I'm safe" (false alarm). Staff are told straight away.
router.post('/:id/cancel', requireRole('student'), (req, res) => {
  const db = loadDB();
  const emergency = db.emergencies.find((e) => e.id === req.params.id && e.studentId === req.user.id);
  if (!emergency) return res.status(404).json({ error: 'Emergency not found.' });
  if (emergency.status === 'resolved') return res.status(400).json({ error: 'This alert is already closed.' });
  emergency.status = 'resolved';
  emergency.cancelledByStudent = true;
  emergency.timeline.push({ status: 'resolved', at: new Date().toISOString(), by: 'student', note: 'Student marked themselves safe' });
  saveDB(db);
  publish('sos_update', { id: emergency.id, by: req.user.id, status: 'resolved', cancelled: true, studentName: emergency.studentName }, { roles: ['warden', 'doctor', 'admin'], users: [emergency.studentId] });
  res.json({ emergency });
});

module.exports = router;
