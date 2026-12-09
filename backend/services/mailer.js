/**
 * Mailer - sends real email through any SMTP provider (Gmail app password, Brevo, Mailgun, SendGrid SMTP ...).
 * With no SMTP settings it falls back to printing the message in the server terminal, so local dev still works.
 * Every attempt is written to db.emailLog so an admin can see it in the Database viewer.
 *
 * Env: SMTP_HOST, SMTP_PORT (587), SMTP_SECURE (true for 465), SMTP_USER, SMTP_PASS, MAIL_FROM
 */
const nodemailer = require('nodemailer');
const { loadDB, saveDB, genId } = require('../db');

let transport = null;
const configured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

function getTransport() {
  if (!transport && configured()) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
  }
  return transport;
}

function logMail(entry) {
  try { const db = loadDB(); db.emailLog.push({ id: genId('mail'), at: new Date().toISOString(), ...entry }); db.emailLog = db.emailLog.slice(-500); saveDB(db); } catch (e) { /* logging must never break a request */ }
}

/** @returns {Promise<{delivery:'email'|'console'|'failed'}>} */
async function sendMail({ to, subject, text, html, kind = 'general' }) {
  const from = process.env.MAIL_FROM || `HostelCare <${process.env.SMTP_USER || 'no-reply@hostelcare.local'}>`;
  const t = getTransport();
  if (!t) {
    console.log(`\n[HostelCare mail - SMTP not configured] To: ${to}\nSubject: ${subject}\n${text}\n`);
    logMail({ to, subject, kind, status: 'console' });
    return { delivery: 'console' };
  }
  try {
    await t.sendMail({ from, to, subject, text, html });
    logMail({ to, subject, kind, status: 'sent' });
    return { delivery: 'email' };
  } catch (e) {
    console.error('[HostelCare mail] send failed:', e.message);
    logMail({ to, subject, kind, status: 'failed', error: e.message });
    return { delivery: 'failed' };
  }
}

const wrap = (title, body) => `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #e3e8ef;border-radius:12px"><h2 style="color:#0A6F73;margin-top:0">${title}</h2>${body}<p style="color:#8a94a6;font-size:12px;margin-top:24px">HostelCare - campus care and emergency response</p></div>`;

const sendResetCode = (to, code) => sendMail({
  to, kind: 'password_reset', subject: 'Your HostelCare password reset code',
  text: `Your HostelCare reset code is ${code}. It is valid for 10 minutes. If you did not ask for it, ignore this email.`,
  html: wrap('Password reset', `<p>Your reset code is</p><p style="font-size:32px;letter-spacing:6px;font-weight:700;margin:8px 0">${code}</p><p>It is valid for 10 minutes. If you did not ask for it, you can ignore this email.</p>`)
});

const sendWelcome = (to, name, role) => sendMail({
  to, kind: 'welcome', subject: 'Welcome to HostelCare',
  text: `Hi ${name || 'there'}, your HostelCare ${role} account is ready. You can sign in any time.`,
  html: wrap('Welcome to HostelCare', `<p>Hi ${String(name || 'there').replace(/[<>&]/g, '')},</p><p>Your <b>${role}</b> account is ready. Sign in any time to use HostelCare.</p>`)
});

module.exports = { sendMail, sendResetCode, sendWelcome, configured };
