const express = require('express');
const { validateEmail } = require('../services/emailValidator');

const router = express.Router();

// tiny in-memory limiter: 30 checks per minute per IP, so this endpoint can't be used to probe addresses in bulk
const hits = new Map();
function limit(req, res, next) {
  const now = Date.now(), k = req.ip;
  const h = (hits.get(k) || []).filter((t) => now - t < 60000);
  if (h.length >= 30) return res.status(429).json({ error: 'Too many checks. Wait a minute and try again.' });
  h.push(now); hits.set(k, h); next();
}

// POST /api/email/validate  { email }  ->  { valid, email, reason?, message?, suggestion?, warning?, checks }
router.post('/validate', limit, async (req, res) => {
  const result = await validateEmail((req.body || {}).email);
  res.json(result);
});

module.exports = router;
