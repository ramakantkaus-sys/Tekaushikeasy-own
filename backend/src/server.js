const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');

const config = require('./config/env');
const { pool, queryOne } = require('./db/pool');
const { initDatabase } = require('./db/initAndSeed');
const chategyHub = require('./realtime/chategyHub');
const { logJson, recordRequestMetric, getMetricsSnapshot } = require('./utils/logger');

const authRoutes = require('./routes/authRoutes');
const coreUtilityRoutes = require('./routes/coreUtilityRoutes');
const crmRoutes = require('./routes/crmRoutes');
const academicFinanceRoutes = require('./routes/academicFinanceRoutes');
const opsCommsRoutes = require('./routes/opsCommsRoutes');
const extendedErpRoutes = require('./routes/extendedErpRoutes');
const buildSwaggerUniversalRouter = require('./routes/swaggerUniversalRouter');

const FRONTEND_DIR = path.resolve(__dirname, '../../frontend');
const FRONTEND_COMPILED_DIR = path.resolve(__dirname, '../../frontend-compiled/browser');
const BUNDLES_DIR = path.join(FRONTEND_DIR, 'bundles');
const ASSETS_DIR = path.join(FRONTEND_DIR, 'static_assets');
const I18N_DIR = path.join(ASSETS_DIR, 'i18n');
const INDEX_HTML = path.join(FRONTEND_DIR, 'index.html');

async function start() {
  await initDatabase();

  const app = express();
  app.disable('x-powered-by');

  // Strict security response headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https:; font-src 'self' https: data:; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' ws: wss: https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'"
    );
    next();
  });

  app.use(cors({
    origin(origin, cb) {
      if (!origin || config.allowedOrigins.has(origin)) return cb(null, true);
      return cb(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Campus-Id', 'X-Request-Id', 'X-API-Key', 'x-razorpay-signature', 'Idempotency-Key'],
    credentials: true
  }));

  app.use(express.json({
    limit: '5mb',
    verify: (req, _res, buf) => { req.rawBody = buf.toString('utf8'); }
  }));
  app.use(express.urlencoded({ extended: true, limit: '5mb' }));

  // Request correlation ID & structured latency metrics
  app.use((req, res, next) => {
    const reqId = req.headers['x-request-id'] || crypto.randomUUID().slice(0, 12);
    const startMs = process.hrtime.bigint();
    res.setHeader('X-Request-Id', reqId);
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - startMs) / 1e6;
      recordRequestMetric(res.statusCode, ms);
      if (res.statusCode >= 500) {
        logJson('error', 'http_5xx', { reqId, method: req.method, path: req.originalUrl, status: res.statusCode, ms: Math.round(ms) });
      }
    });
    next();
  });

  // SignalR negotiate endpoint
  chategyHub.registerNegotiateRoute(app);

  // Public health (stripped of internal topology), DB readiness & metrics
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      platform: 'Teckausigy',
      version: '26.6.5-teckausigy',
      timestamp: new Date().toISOString()
    });
  });

  app.get('/readyz', async (_req, res) => {
    try {
      const ping = await queryOne('SELECT 1 AS ok');
      const migs = await queryOne('SELECT COUNT(*)::int AS c FROM schema_migrations').catch(() => ({ c: 0 }));
      if (!ping || ping.ok !== 1) return res.status(503).json({ ready: false });
      return res.json({ ready: true, db: 'postgresql', migrations_applied: migs?.c || 0 });
    } catch {
      return res.status(503).json({ ready: false, db: 'error' });
    }
  });

  app.get('/metrics', (_req, res) => {
    return res.json(getMetricsSnapshot());
  });

  // Core API Modules
  app.use(authRoutes);
  app.use(coreUtilityRoutes);
  app.use(crmRoutes);
  app.use(academicFinanceRoutes);
  app.use(opsCommsRoutes);
  app.use(extendedErpRoutes);

  // Swagger-Driven PostgreSQL Universal Fallback for all 2,333 OpenAPI endpoints
  app.use(buildSwaggerUniversalRouter());

  // Smart Transloco i18n handler: serve requested language or fall back cleanly to en.json (never 404!)
  app.get('/app/i18n/*', (req, res) => {
    const rel = req.path.replace(/^\/app\/i18n\//, '');
    const exact = path.join(I18N_DIR, rel);
    if (fs.existsSync(exact) && fs.statSync(exact).isFile()) {
      return res.sendFile(exact);
    }
    const dir = path.dirname(exact);
    const enFallback = path.join(dir, 'en.json');
    if (fs.existsSync(enFallback)) {
      return res.sendFile(enFallback);
    }
    const rootEn = path.join(I18N_DIR, 'en.json');
    if (fs.existsSync(rootEn)) {
      return res.sendFile(rootEn);
    }
    return res.json({});
  });

  // 100% Local Frontend Serving (/app/*) — Zero remote external calls!
  app.use('/tutorials', express.static(path.join(ASSETS_DIR, 'tutorials')));
  app.get(['/app/ngsw-worker.js', '/ngsw-worker.js', '/app/sw.js', '/sw.js'], (req, res) => {
    res.setHeader('Content-Type', 'application/javascript');
    res.send('self.addEventListener("install", () => self.skipWaiting()); self.addEventListener("activate", () => self.clients.claim());');
  });
  app.use('/app/images', express.static(path.join(ASSETS_DIR, 'images')));
  app.get('/app/images/flags/*', (req, res) => {
    const fallback = path.join(ASSETS_DIR, 'images/flags/in.svg');
    if (fs.existsSync(fallback)) return res.sendFile(fallback);
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="16"><rect width="24" height="16" fill="#e2e8f0"/></svg>');
  });
  app.use('/app/media', express.static(path.join(ASSETS_DIR, 'media')));
  app.use('/app/vendor', express.static(path.join(ASSETS_DIR, 'vendor')));
  app.use('/app', express.static(BUNDLES_DIR));
  app.use('/app', express.static(ASSETS_DIR));

  app.get('/', (req, res) => res.redirect(302, '/app/'));

  app.get(['/portal', '/command-center'], (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.sendFile(path.join(FRONTEND_DIR, 'portal.html'));
  });

  // Clean Raw-Compiled Angular 19 Production Build (/erp/*)
  if (fs.existsSync(FRONTEND_COMPILED_DIR)) {
    app.use('/erp', express.static(FRONTEND_COMPILED_DIR));
    app.get(['/erp', '/erp/*'], (req, res) => {
      if (path.extname(req.path)) return res.status(404).end();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.sendFile(path.join(FRONTEND_COMPILED_DIR, 'index.html'));
    });
  }

  app.get(['/app', '/app/*'], (req, res) => {
    if (path.extname(req.path)) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.sendFile(INDEX_HTML);
  });

  // Sanitized global error handler
  app.use((err, req, res, _next) => {
    logJson('error', 'unhandled_express_error', { path: req.originalUrl, error: err?.message });
    if (res.headersSent) return;
    res.status(err?.status || 500).json({
      status: 0,
      message: config.isProd ? 'Internal server error' : (err?.message || 'Internal server error')
    });
  });

  const server = http.createServer(app);
  chategyHub.attachSignalR(server);

  function gracefulShutdown(signal) {
    logJson('warn', 'shutdown_initiated', { signal });
    server.close(async () => {
      try { await pool.end(); } catch {}
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  }
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  server.listen(config.port, '0.0.0.0', () => {
    console.log('');
    console.log('===============================================================');
    console.log('  TECKAUSIGY — 100% SELF-HOSTED PLATFORM ONLINE');
    console.log(`  App (Patched):   http://localhost:${config.port}/app/`);
    console.log(`  ERP (Angular19): http://localhost:${config.port}/erp/`);
    console.log(`  Command Center:  http://localhost:${config.port}/portal`);
    console.log(`  CRM Portal:      http://localhost:${config.port}/erp/crm`);
    console.log(`  Logins:       admin/admin123 | teacher/teacher123 | parent/parent123 | student/student123`);
    console.log(`  Database:     PostgreSQL 18 (${config.pg.connectionString ? 'DATABASE_URL' : `${config.pg.host}:${config.pg.port}/${config.pg.database}`})`);
    console.log(`  Object Store: Cloudflare R2 (${config.storage.bucket})`);
    console.log(`  Firebase:     ${config.firebase.projectId} (${config.firebase.databaseURL})`);
    console.log(`  AI Engine:    Groq (${config.ai.groqModel})`);
    console.log(`  Payments:     Razorpay (${config.razorpay.keyId ? 'Live Test Keys' : 'Sandbox'})`);
    console.log(`  WhatsApp:     Cloud API ${config.whatsapp.apiVersion} (${config.whatsapp.phoneNumberId})`);
    console.log('===============================================================');
    console.log('');
  });
}

start().catch((err) => {
  console.error('[Startup Fatal]', err);
  process.exit(1);
});
