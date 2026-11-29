const axios = require('axios');
const config = require('../config/env');
const { query } = require('../db/pool');

async function sendSms({ to, message, campusId }) {
  let status = 'LoggedLocal';
  let providerResponse = {};
  const toClean = String(to).trim();

  if (config.twilio.accountSid && config.twilio.authToken && config.twilio.fromNumber) {
    try {
      const from = config.twilio.fromNumber.startsWith('+') ? config.twilio.fromNumber : `+${config.twilio.fromNumber}`;
      const toFormatted = toClean.startsWith('+') ? toClean : `+91${toClean}`;
      const auth = Buffer.from(`${config.twilio.accountSid}:${config.twilio.authToken}`).toString('base64');
      const params = new URLSearchParams({ To: toFormatted, From: from, Body: message });
      const res = await axios.post(
        `https://api.twilio.com/2010-04-01/Accounts/${config.twilio.accountSid}/Messages.json`,
        params.toString(),
        { headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' } }
      );
      status = 'Sent';
      providerResponse = { sid: res.data.sid, status: res.data.status };
    } catch (err) {
      status = 'LoggedFallback';
      providerResponse = err.response?.data || { error: err.message };
    }
  }

  await query(
    `INSERT INTO notification_logs (campus_id, channel, recipient, subject, body, status, provider_response)
     VALUES ($1, 'SMS', $2, 'SMS', $3, $4, $5::jsonb)`,
    [campusId || null, toClean, message, status, JSON.stringify(providerResponse)]
  );

  return { status, providerResponse };
}

module.exports = { sendSms };
