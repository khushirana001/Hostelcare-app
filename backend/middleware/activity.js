/**
 * Activity log - records every change made through the API (never GETs, never passwords or request bodies),
 * so an admin can see who did what and spot failed sign-in attempts. Stored in db.activity (last 1000).
 */
const { loadDB, saveDB, genId } = require('../db');

const RULES = [
  ['POST', /^\/auth\/login$/, (s) => (s < 400 ? 'Signed in' : 'Failed sign-in')],
  ['POST', /^\/auth\/register$/, (s) => (s < 400 ? 'Created account' : 'Sign-up rejected')],
  ['POST', /^\/auth\/google$/, () => 'Google sign-in'],
  ['POST', /^\/auth\/forgot$/, () => 'Asked for a password reset code'],
  ['POST', /^\/auth\/reset$/, (s) => (s < 400 ? 'Reset password' : 'Wrong reset code')],
  ['POST', /^\/auth\/change-password$/, (s) => (s < 400 ? 'Changed password' : 'Failed password change')],
  ['PUT', /^\/profile$/, () => 'Updated profile'],
  ['POST', /^\/emergency$/, () => 'Sent SOS'],
  ['POST', /^\/emergency\/[^/]+\/cancel$/, () => 'Cancelled SOS (marked safe)'],
  ['PATCH', /^\/emergency\/[^/]+$/, () => 'Updated an emergency'],
  ['POST', /^\/care\/checkins$/, () => 'Daily check-in'],
  ['POST', /^\/care\/notices$/, () => 'Sent a notice'],
  ['POST', /^\/care\/appointments$/, () => 'Requested an appointment'],
  ['PATCH', /^\/care\/appointments\/[^/]+$/, () => 'Updated an appointment'],
  ['POST', /^\/care\/requests$/, () => 'Sent a warden request'],
  ['PATCH', /^\/care\/requests\/[^/]+$/, () => 'Decided a warden request'],
  ['POST', /^\/claims$/, () => 'Started an insurance claim'],
  ['POST', /^\/claims\/[^/]+\/documents$/, () => 'Uploaded a claim document'],
  ['PATCH', /^\/claims\/[^/]+\/status$/, () => 'Moved a claim'],
  ['POST', /^\/insurance\/policy$/, () => 'Saved an insurance policy'],
  ['POST', /^\/insurance\/hospitals$/, () => 'Added a hospital'],
  ['DELETE', /^\/admin\/people\/[^/]+$/, () => 'Removed an account'],
  ['PATCH', /^\/doctors\/me$/, () => 'Updated own doctor listing'],
  ['POST', /^\/doctors$/, () => 'Added a doctor'],
  ['PATCH', /^\/doctors\/[^/]+$/, () => 'Edited a doctor'],
  ['DELETE', /^\/doctors\/[^/]+$/, () => 'Removed a doctor']
];
const SKIP = [/^\/email\/validate$/, /^\/events/];

function describe(method, path, status) {
  for (const [m, re, f] of RULES) if (m === method && re.test(path)) return f(status);
  return `${method} ${path}`;
}

module.exports = function activity(req, res, next) {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  res.on('finish', () => {
    try {
      const path = req.originalUrl.split('?')[0].replace(/^\/api/, '');
      if (SKIP.some((re) => re.test(path))) return;
      const db = loadDB();
      const actor = req.user ? req.user.email : (req.body && typeof req.body.email === 'string' ? req.body.email.toLowerCase().slice(0, 120) : '');
      db.activity.push({ id: genId('act'), at: new Date().toISOString(), action: describe(req.method, path, res.statusCode), actor: actor || '—', role: req.user ? req.user.role : '', method: req.method, path, status: res.statusCode, ok: res.statusCode < 400, ip: req.ip });
      if (db.activity.length > 1000) db.activity = db.activity.slice(-1000);
      saveDB(db);
    } catch (e) { /* logging must never break a request */ }
  });
  next();
};
