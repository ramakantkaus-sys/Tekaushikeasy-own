const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const isProd = (process.env.NODE_ENV || 'development') === 'production';
const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
if (isProd && (!rawJwtSecret || rawJwtSecret === 'teckausigy-local-jwt-secret')) {
  throw new Error('FATAL: JWT_SECRET must be set to a strong secret in NODE_ENV=production');
}

function parseDatabaseUrl(raw) {
  const u = new URL(raw);
  const sslMode = u.searchParams.get('sslmode');
  const strictSsl = process.env.PGSSL_STRICT === 'true';
  const useSsl = process.env.PGSSL === 'false' ? false : sslMode === 'disable' ? false : { rejectUnauthorized: strictSsl };
  return {
    host: u.hostname,
    port: Number(u.port || 5432),
    database: u.pathname.replace(/^\//, '') || 'postgres',
    user: decodeURIComponent(u.username || ''),
    password: decodeURIComponent(u.password || ''),
    ssl: useSsl,
    max: 20,
    idleTimeoutMillis: 30000
  };
}

const port = Number(process.env.PORT || 8080);
const appBaseUrl = (process.env.APP_BASE_URL || `http://localhost:${port}`).replace(/\/$/, '');
const allowedOrigins = new Set([
  `http://localhost:${port}`,
  `http://127.0.0.1:${port}`,
  'http://localhost:4200',
  appBaseUrl,
  ...String(process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
]);

module.exports = {
  port,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  appBaseUrl,
  allowedOrigins,
  jwtSecret: rawJwtSecret || 'teckausigy-local-jwt-secret',
  jwtExpiresIn: Number(process.env.JWT_EXPIRES_IN || 86400),
  refreshTokenDays: Number(process.env.REFRESH_TOKEN_EXPIRES_DAYS || 7),
  crmWebhookApiKey: (process.env.CRM_WEBHOOK_API_KEY || (isProd ? '' : 'local_crm_webhook_key')).trim(),

  pg: process.env.DATABASE_URL
    ? parseDatabaseUrl(process.env.DATABASE_URL)
    : {
        host: process.env.PGHOST || '127.0.0.1',
        port: Number(process.env.PGPORT || 5433),
        database: process.env.PGDATABASE || 'teckausigy_own',
        user: process.env.PGUSER || 'classegy_admin',
        password: process.env.PGPASSWORD || '',
        ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false,
        max: 20,
        idleTimeoutMillis: 30000
      },

  ai: {
    groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
    groqModel: (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim()
  },

  razorpay: {
    keyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
    keySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
    webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET || (isProd ? '' : 'local_webhook_secret')).trim(),
    merchantName: (process.env.RAZORPAY_MERCHANT_NAME || 'Teckausigy Campus').trim()
  },

  firebase: {
    apiKey: (process.env.FIREBASE_API_KEY || '').trim(),
    authDomain: (process.env.FIREBASE_AUTH_DOMAIN || '').trim(),
    databaseURL: (process.env.FIREBASE_DATABASE_URL || '').trim(),
    projectId: (process.env.FIREBASE_PROJECT_ID || '').trim(),
    storageBucket: (process.env.FIREBASE_STORAGE_BUCKET || '').trim(),
    messagingSenderId: (process.env.FIREBASE_MESSAGING_SENDER_ID || '').trim(),
    appId: (process.env.FIREBASE_APP_ID || '').trim(),
    vapidKey: (process.env.FIREBASE_VAPID_KEY || '').trim(),
    serviceAccountJson: (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim(),
    serviceAccountPath: path.resolve(__dirname, '../..', process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './config/firebase-service-account.json')
  },

  smtp: {
    host: (process.env.SMTP_HOST || '').trim(),
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false') === 'true',
    user: (process.env.SMTP_USER || '').trim(),
    pass: (process.env.SMTP_PASS || '').trim(),
    fromName: (process.env.SMTP_FROM_NAME || 'Teckausigy Campus').trim(),
    fromEmail: (process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || '').trim()
  },

  whatsapp: {
    wabaId: (process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim(),
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim(),
    accessToken: (process.env.WHATSAPP_ACCESS_TOKEN || '').trim(),
    verifyToken: (process.env.WHATSAPP_VERIFY_TOKEN || 'teckausigy_wa_verify').trim(),
    apiVersion: (process.env.WHATSAPP_API_VERSION || 'v25.0').trim()
  },

  twilio: {
    accountSid: (process.env.TWILIO_ACCOUNT_SID || '').trim(),
    authToken: (process.env.TWILIO_AUTH_TOKEN || '').trim(),
    fromNumber: (process.env.TWILIO_FROM_NUMBER || '').trim()
  },

  storage: {
    provider: (process.env.STORAGE_PROVIDER || 'local').trim(),
    localDir: path.resolve(__dirname, '../..', process.env.LOCAL_STORAGE_DIR || './uploads'),
    endpoint: (process.env.S3_ENDPOINT || '').trim(),
    region: (process.env.S3_REGION || 'auto').trim(),
    bucket: (process.env.S3_BUCKET || '').trim(),
    accessKey: (process.env.S3_ACCESS_KEY || '').trim(),
    secretKey: (process.env.S3_SECRET_KEY || '').trim()
  }
};
