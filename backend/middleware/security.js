// Basic security headers. (No Content-Security-Policy: the pages use inline scripts and CDN assets.)
module.exports = function security(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()'
  });
  next();
};
