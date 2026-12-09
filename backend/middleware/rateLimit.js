// Small in-memory rate limiter (per process). rateLimit({ windowMs, max, key?, message? })
function rateLimit({ windowMs, max, key = (req) => req.ip, message }) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k); }, Math.max(windowMs, 60000)).unref();
  return (req, res, next) => {
    const k = key(req); if (!k) return next();
    const now = Date.now(), arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) {
      res.set('Retry-After', String(Math.ceil((arr[0] + windowMs - now) / 1000)));
      return res.status(429).json({ error: message || 'Too many requests. Please wait a moment and try again.' });
    }
    arr.push(now); hits.set(k, arr); next();
  };
}
module.exports = { rateLimit };
