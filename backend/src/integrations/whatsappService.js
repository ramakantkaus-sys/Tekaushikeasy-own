const axios = require('axios');
const config = require('../config/env');
const { query } = require('../db/pool');

async function sendTextMessage({ to, text, campusId }) {
  const cleanTo = String(to).replace(/[^\d]/g, '');
  let status = 'LoggedLocal';
  let providerResponse = {};
  let externalId = `local_wa_${Date.now()}`;

  if (config.whatsapp.accessToken && config.whatsapp.phoneNumberId) {
    try {
      const url = `https://graph.facebook.com/${config.whatsapp.apiVersion}/${config.whatsapp.phoneNumberId}/messages`;
      const res = await axios.post(url, {
        messaging_product: 'whatsapp',
        to: cleanTo,
        type: 'text',
        text: { body: text }
      }, {
        headers: { Authorization: `Bearer ${config.whatsapp.accessToken}` }
      });
      status = 'Sent';
      providerResponse = res.data;
      externalId = res.data?.messages?.[0]?.id || externalId;
    } catch (err) {
      status = 'Failed';
      providerResponse = err.response?.data || { error: err.message };
    }
  }

  await query(
    `INSERT INTO notification_logs (campus_id, channel, recipient, subject, body, status, provider_response)
     VALUES ($1, 'WhatsApp', $2, 'WhatsApp Message', $3, $4, $5::jsonb)`,
    [campusId || null, cleanTo, text, status, JSON.stringify(providerResponse)]
  );

  return { status, externalId, providerResponse };
}

async function fetchMetaTemplates() {
  if (!config.whatsapp.accessToken || !config.whatsapp.wabaId) return [];
  const url = `https://graph.facebook.com/${config.whatsapp.apiVersion}/${config.whatsapp.wabaId}/message_templates`;
  const res = await axios.get(url, {
    headers: { Authorization: `Bearer ${config.whatsapp.accessToken}` }
  });
  return res.data?.data || [];
}

module.exports = { sendTextMessage, fetchMetaTemplates };
