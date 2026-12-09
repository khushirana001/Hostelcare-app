/**
 * Realtime - pushes events to open browser tabs using Server-Sent Events (no extra packages).
 *
 * Browsers cannot attach an Authorization header to an EventSource, and putting the long-lived login token in a
 * URL would leak it into logs. So the page first asks for a one-time ticket (valid 30 s) and connects with that.
 */
const crypto = require('crypto');

const clients = new Set();           // { res, user }
const tickets = new Map();           // ticket -> { user, exp }

function issueTicket(user) {
  const now = Date.now();
  for (const [t, v] of tickets) if (v.exp < now) tickets.delete(t);
  const ticket = crypto.randomBytes(18).toString('hex');
  tickets.set(ticket, { user: { id: user.id, role: user.role, email: user.email }, exp: now + 30000 });
  return ticket;
}

function connect(req, res) {
  const t = tickets.get(String(req.query.ticket || ''));
  tickets.delete(String(req.query.ticket || '')); // single use
  if (!t || t.exp < Date.now()) return res.status(401).json({ error: 'Live connection ticket expired.' });
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\nevent: hello\ndata: {}\n\n');
  const client = { res, user: t.user };
  clients.add(client);
  const beat = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) { /* closed */ } }, 25000);
  req.on('close', () => { clearInterval(beat); clients.delete(client); });
}

/**
 * publish('sos_new', data, { roles: ['warden'], users: ['usr_1'] })
 * A client gets the event if its role is in `roles` OR its id is in `users`. With neither, everyone gets it.
 */
function publish(type, data, to = {}) {
  const msg = `event: ${type}\ndata: ${JSON.stringify({ ...data, at: new Date().toISOString() })}\n\n`;
  const everyone = !to.roles && !to.users;
  for (const c of clients) {
    if (everyone || (to.roles && to.roles.includes(c.user.role)) || (to.users && to.users.includes(c.user.id))) {
      try { c.res.write(msg); } catch (e) { clients.delete(c); }
    }
  }
}

const online = () => clients.size;
module.exports = { issueTicket, connect, publish, online };
