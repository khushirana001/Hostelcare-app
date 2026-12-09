/**
 * Email validation - decides whether an address is real enough to accept.
 *
 * Layers (cheapest first, stops at the first failure):
 *   1. Format        - proper user@domain.tld shape and length limits
 *   2. Typo check    - "name@gmial.com" is rejected with a "did you mean gmail.com?" hint
 *   3. Disposable    - throwaway inbox providers (mailinator, 10minutemail ...) are rejected
 *   4. DNS / MX      - the domain must exist and be able to receive mail
 *   5. Email API     - OPTIONAL. If EMAIL_API_KEY is set, Abstract API also checks the
 *                      mailbox itself (SMTP check), catching addresses like nobody123@gmail.com
 *
 * Env:
 *   EMAIL_API_KEY         Abstract Email Validation API key (https://www.abstractapi.com/api/email-verification-validation-api)
 *   EMAIL_STRICT=true     reject when a check could not be completed (default: accept with a warning,
 *                         so signup keeps working if the server is offline)
 *   EMAIL_ALLOW_DOMAINS   comma list of domains that skip the DNS/API checks (e.g. your college domain)
 */
const dns = require('dns').promises;

const DISPOSABLE = new Set([
  'mailinator.com', '10minutemail.com', '10minutemail.net', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org',
  'sharklasers.com', 'grr.la', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmail.net', 'throwawaymail.com',
  'yopmail.com', 'yopmail.net', 'trashmail.com', 'trashmail.net', 'getnada.com', 'nada.email', 'maildrop.cc',
  'dispostable.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'mailnesia.com', 'mytemp.email',
  'tempinbox.com', 'spambox.us', 'spam4.me', 'burnermail.io', 'discard.email', 'discardmail.com', 'moakt.com',
  'tempr.email', 'mail.tm', 'inboxkitten.com', 'emailfake.com', 'fakemail.net', 'tmpmail.org', 'tmpmail.net',
  'mailcatch.com', 'mailforspam.com', 'trbvm.com', 'harakirimail.com', 'jetable.org', 'tempail.com', 'anonaddy.me',
  'owlymail.com', 'luxusmail.org', 'crazymailing.com', 'spamgourmet.com', 'getairmail.com', 'dropmail.me', 'minuteinbox.com'
]);

const COMMON_DOMAINS = ['gmail.com', 'yahoo.com', 'yahoo.in', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com', 'rediffmail.com', 'protonmail.com', 'proton.me'];
const KNOWN_TYPOS = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmal.com': 'gmail.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yhoo.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlok.com': 'outlook.com',
  'outlook.con': 'outlook.com', 'icloud.con': 'icloud.com', 'rediffmail.con': 'rediffmail.com'
};

// RFC 5322 "practical" subset: no spaces, no consecutive dots, labels not starting/ending with "-".
const LOCAL_RE = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const LABEL_RE = /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

const cache = new Map(); // email -> { at, result }
const CACHE_MS = 10 * 60 * 1000;

function allowedDomains() {
  return String(process.env.EMAIL_ALLOW_DOMAINS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function checkFormat(raw) {
  const email = String(raw || '').trim();
  if (!email) return { ok: false, reason: 'empty', message: 'Enter your email address.' };
  if (email.length > 254) return { ok: false, reason: 'format', message: 'That email address is too long.' };
  const at = email.lastIndexOf('@');
  if (at < 1 || at !== email.indexOf('@')) return { ok: false, reason: 'format', message: 'An email address needs exactly one "@", like name@example.com.' };
  const local = email.slice(0, at), domain = email.slice(at + 1).toLowerCase();
  if (local.length > 64 || !LOCAL_RE.test(local)) return { ok: false, reason: 'format', message: 'The part before the "@" contains characters an email address cannot have.' };
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every((l) => LABEL_RE.test(l))) return { ok: false, reason: 'format', message: 'The part after the "@" is not a valid domain (for example gmail.com).' };
  const tld = labels[labels.length - 1];
  if (!/^[a-z]{2,24}$/.test(tld) && !/^xn--[a-z0-9-]{2,}$/.test(tld)) return { ok: false, reason: 'format', message: 'The domain ending (like .com or .in) is not valid.' };
  return { ok: true, email: `${local}@${domain}`, local, domain };
}

function suggest(domain, { fuzzy = false } = {}) {
  if (KNOWN_TYPOS[domain]) return KNOWN_TYPOS[domain];
  // one-edit-away from a very common provider - only used once the domain has already failed DNS
  if (fuzzy) for (const c of COMMON_DOMAINS) if (c !== domain && editDistance(domain, c) === 1) return c;
  return null;
}
function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), ms))]);

// If DNS itself is down or filtered (school networks, offline laptop), every domain would look "non-existent".
// So before trusting a "no", confirm DNS can resolve a domain that certainly exists.
let canary = { at: 0, ok: true };
async function dnsIsWorking(resolver) {
  if (Date.now() - canary.at < 60000) return canary.ok;
  let ok = false;
  for (const d of ['google.com', 'cloudflare.com']) {
    try { const r = await withTimeout(resolver.resolveMx(d), 4000); if (r && r.length) { ok = true; break; } } catch (e) { /* try next */ }
  }
  canary = { at: Date.now(), ok };
  return ok;
}

/** Returns 'yes' | 'no' | 'unknown' - can this domain receive mail? */
async function domainReceivesMail(domain, resolver = dns) {
  const r = await lookupDomain(domain, resolver);
  if (r === 'no' && !(await dnsIsWorking(resolver))) return 'unknown';
  return r;
}

async function lookupDomain(domain, resolver) {
  try {
    const mx = await withTimeout(resolver.resolveMx(domain), 4000);
    if (mx && mx.length) {
      // "null MX" (a single "." exchange) means the domain explicitly accepts no mail
      return mx.every((r) => !r.exchange || r.exchange === '.') ? 'no' : 'yes';
    }
  } catch (e) {
    if (!['ENODATA', 'ENOTFOUND'].includes(e.code)) return 'unknown';
  }
  // RFC 5321: with no MX record, mail falls back to the domain's A/AAAA record
  try { const a = await withTimeout(resolver.resolve4(domain), 4000); if (a && a.length) return 'yes'; } catch (e) { if (!['ENODATA', 'ENOTFOUND'].includes(e.code)) return 'unknown'; }
  try { const a = await withTimeout(resolver.resolve6(domain), 4000); if (a && a.length) return 'yes'; } catch (e) { if (!['ENODATA', 'ENOTFOUND'].includes(e.code)) return 'unknown'; }
  return 'no';
}

/** Optional mailbox-level check through Abstract's Email Validation API. */
async function apiCheck(email) {
  const key = process.env.EMAIL_API_KEY;
  if (!key) return { used: false };
  try {
    const r = await withTimeout(fetch(`https://emailvalidation.abstractapi.com/v1/?api_key=${encodeURIComponent(key)}&email=${encodeURIComponent(email)}`), 8000);
    if (!r.ok) return { used: true, status: 'unknown', error: `API answered ${r.status}` };
    const d = await r.json();
    const val = (x) => (x && typeof x === 'object' ? x.value : x);
    return {
      used: true,
      status: String(d.deliverability || 'UNKNOWN').toUpperCase(), // DELIVERABLE | UNDELIVERABLE | RISKY | UNKNOWN
      validFormat: val(d.is_valid_format), disposable: val(d.is_disposable_email), mxFound: val(d.is_mx_found),
      smtpValid: val(d.is_smtp_valid), score: d.quality_score != null ? Number(d.quality_score) : null, autocorrect: d.autocorrect || ''
    };
  } catch (e) {
    return { used: true, status: 'unknown', error: e.message };
  }
}

/**
 * validateEmail(email, { resolver, skipApi })
 * -> { valid, email, reason, message, suggestion, warning, checks }
 * reason: empty | format | typo | disposable | domain | mailbox
 */
async function validateEmail(raw, opts = {}) {
  const f = checkFormat(raw);
  if (!f.ok) return { valid: false, email: String(raw || '').trim(), reason: f.reason, message: f.message, checks: { format: false } };
  const { email, domain } = f;
  const checks = { format: true };
  const strict = String(process.env.EMAIL_STRICT || '').toLowerCase() === 'true';

  if (!opts.skipCache) { const hit = cache.get(email); if (hit && Date.now() - hit.at < CACHE_MS) return hit.result; }
  const done = (result) => { cache.set(email, { at: Date.now(), result }); return result; };

  if (allowedDomains().includes(domain)) return done({ valid: true, email, checks: { ...checks, allowListed: true } });

  const sug = suggest(domain);
  if (sug) return { valid: false, email, reason: 'typo', message: `Did you mean ${f.local}@${sug}?`, suggestion: `${f.local}@${sug}`, checks }; // not cached: user will retype

  checks.disposable = DISPOSABLE.has(domain) || [...DISPOSABLE].some((d) => domain.endsWith('.' + d));
  if (checks.disposable) return done({ valid: false, email, reason: 'disposable', message: 'Temporary or disposable email addresses are not accepted. Use your real email.', checks });

  const dnsResult = await domainReceivesMail(domain, opts.resolver);
  checks.domain = dnsResult;
  if (dnsResult === 'no') {
    const fz = suggest(domain, { fuzzy: true });
    if (fz) return { valid: false, email, reason: 'typo', message: `Did you mean ${f.local}@${fz}?`, suggestion: `${f.local}@${fz}`, checks };
    return done({ valid: false, email, reason: 'domain', message: `"${domain}" does not exist or cannot receive email. Check the spelling after the "@".`, checks });
  }

  let warning = '';
  if (dnsResult === 'unknown') {
    if (strict) return { valid: false, email, reason: 'domain', message: 'We could not verify this email domain right now. Try again in a moment.', checks };
    warning = 'The domain could not be checked right now.';
  }

  if (!opts.skipApi) {
    const api = await apiCheck(email);
    if (api.used) {
      checks.api = api.status;
      if (api.status === 'UNDELIVERABLE' || api.disposable === true || api.validFormat === false) {
        return done({ valid: false, email, reason: api.disposable ? 'disposable' : 'mailbox', message: api.disposable ? 'Temporary or disposable email addresses are not accepted.' : 'This mailbox does not exist. Check the address and try again.', suggestion: api.autocorrect || undefined, checks });
      }
      if (api.status === 'UNKNOWN' && strict) return { valid: false, email, reason: 'mailbox', message: 'We could not confirm this mailbox exists. Try again or use a different address.', checks };
    }
  }

  return done({ valid: true, email, warning: warning || undefined, checks });
}

module.exports = { validateEmail, checkFormat, domainReceivesMail, suggest };
