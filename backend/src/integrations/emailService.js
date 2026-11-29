const nodemailer = require('nodemailer');
const config = require('../config/env');
const { query } = require('../db/pool');

let transporter = null;
function getTransporter() {
  if (!transporter && config.smtp.host && config.smtp.user && config.smtp.pass) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: { user: config.smtp.user, pass: config.smtp.pass }
    });
  }
  return transporter;
}

async function sendEmail({ to, cc, bcc, subject, htmlBody, textBody, campusId }) {
  const tr = getTransporter();
  let status = 'LoggedLocal';
  let providerResponse = {};

  if (tr) {
    try {
      const info = await tr.sendMail({
        from: `"${config.smtp.fromName}" <${config.smtp.fromEmail}>`,
        to,
        cc: cc || undefined,
        bcc: bcc || undefined,
        subject,
        html: htmlBody || undefined,
        text: textBody || undefined
      });
      status = 'Sent';
      providerResponse = { messageId: info.messageId, accepted: info.accepted };
    } catch (err) {
      status = 'Failed';
      providerResponse = { error: err.message };
    }
  }

  await query(
    `INSERT INTO notification_logs (campus_id, channel, recipient, subject, body, status, provider_response)
     VALUES ($1, 'Email', $2, $3, $4, $5, $6::jsonb)`,
    [campusId || null, String(to), subject || '', htmlBody || textBody || '', status, JSON.stringify(providerResponse)]
  );

  return { status, providerResponse };
}

module.exports = { sendEmail };
