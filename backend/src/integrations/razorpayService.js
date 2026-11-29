const crypto = require('crypto');
const Razorpay = require('razorpay');
const config = require('../config/env');

let client = null;
function getRazorpay() {
  if (!client && config.razorpay.keyId && config.razorpay.keySecret) {
    client = new Razorpay({
      key_id: config.razorpay.keyId,
      key_secret: config.razorpay.keySecret
    });
  }
  return client;
}

async function createOrder({ amountInr, receipt, notes = {} }) {
  const rzp = getRazorpay();
  const amountPaise = Math.round(Number(amountInr) * 100);
  if (!rzp) {
    return {
      id: `order_local_${Date.now()}`,
      amount: amountPaise,
      currency: 'INR',
      receipt,
      status: 'created',
      mock: true
    };
  }
  return rzp.orders.create({
    amount: amountPaise,
    currency: 'INR',
    receipt: String(receipt).slice(0, 40),
    notes
  });
}

function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!config.razorpay.keySecret) return true; // sandbox mode
  const expected = crypto
    .createHmac('sha256', config.razorpay.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return expected === signature;
}

function verifyWebhookSignature(rawBody, signature) {
  if (!config.razorpay.webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', config.razorpay.webhookSecret)
    .update(rawBody)
    .digest('hex');
  return expected === signature;
}

module.exports = { createOrder, verifyPaymentSignature, verifyWebhookSignature };
