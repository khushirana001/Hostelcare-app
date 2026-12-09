const express = require('express');
const { authenticate } = require('../middleware/auth');
const rt = require('../services/realtime');

const router = express.Router();
router.post('/ticket', authenticate, (req, res) => res.json({ ticket: rt.issueTicket(req.user) }));
router.get('/', rt.connect);
module.exports = router;
