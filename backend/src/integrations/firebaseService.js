const fs = require('fs');
const admin = require('firebase-admin');
const config = require('../config/env');

let initialized = false;

function getFirebaseAdmin() {
  if (initialized) return admin;
  let sa = null;
  if (config.firebase.serviceAccountJson) {
    try {
      sa = JSON.parse(config.firebase.serviceAccountJson);
    } catch {}
  }
  if (!sa && fs.existsSync(config.firebase.serviceAccountPath)) {
    sa = require(config.firebase.serviceAccountPath);
  }
  if (sa) {
    admin.initializeApp({
      credential: admin.credential.cert(sa),
      databaseURL: config.firebase.databaseURL || undefined
    });
    initialized = true;
  }
  return initialized ? admin : null;
}

async function createCustomToken(uid, claims = {}) {
  const fb = getFirebaseAdmin();
  if (!fb) throw new Error('Firebase Service Account not configured');
  return fb.auth().createCustomToken(String(uid), claims);
}

async function setFleetTelemetry(tripId, payload) {
  const fb = getFirebaseAdmin();
  if (!fb || !config.firebase.databaseURL) return false;
  await fb.database().ref(`fleet/trips/${tripId}`).set({
    ...payload,
    updatedAt: Date.now()
  });
  return true;
}

module.exports = { getFirebaseAdmin, createCustomToken, setFleetTelemetry };
