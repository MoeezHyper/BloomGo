// Sends email through SMTP when SMTP_HOST, SMTP_USER and SMTP_PASS are set in
// backend/.env (for Gmail use an App Password). Without them nothing is sent and
// callers fall back to showing codes in development.
const nodemailer = require('nodemailer');
const { APP_NAME, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = require('../config');

const configured = !!(SMTP_HOST && SMTP_USER && SMTP_PASS);

const transport = configured
  ? nodemailer.createTransport({ host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } })
  : null;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function resetCodeEmail({ name, code }) {
  const first = String(name || '').split(' ')[0] || 'there';
  const text = `Hi ${first},\n\nYour ${APP_NAME} password reset code is ${code}.\nIt expires in 15 minutes.\n\nIf you didn't ask to reset your password, you can ignore this email.`;
  const html = `<!doctype html><html><body style="margin:0;background:#FAF7F2;font-family:Arial,Helvetica,sans-serif;color:#15241C">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF7F2;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#ffffff;border:1px solid #E7E0D3;border-radius:20px;padding:28px 26px">
<tr><td style="font-size:11px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#28543B">${esc(APP_NAME)}</td></tr>
<tr><td style="padding-top:14px;font-size:22px;font-family:Georgia,serif">Your password reset code</td></tr>
<tr><td style="padding-top:10px;font-size:14px;line-height:21px;color:#4A5A50">Hi ${esc(first)}, use this code in the app to choose a new password. It expires in 15 minutes.</td></tr>
<tr><td align="center" style="padding:22px 0"><div style="display:inline-block;background:#EEF4EC;border-radius:14px;padding:14px 22px;font-size:32px;letter-spacing:8px;font-weight:bold;color:#183B27">${esc(code)}</div></td></tr>
<tr><td style="font-size:12px;line-height:18px;color:#76857C">If you didn't ask to reset your password, you can ignore this email. Your password stays the same.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: `${code} is your ${APP_NAME} reset code`, text, html };
}

async function sendResetCode({ to, name, code }) {
  if (!transport) return false;
  const msg = resetCodeEmail({ name, code });
  await transport.sendMail({ from: MAIL_FROM || `"${APP_NAME}" <${SMTP_USER}>`, to, ...msg });
  return true;
}

module.exports = { mailConfigured: configured, sendResetCode };
