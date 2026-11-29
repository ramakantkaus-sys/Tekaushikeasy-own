const http = require('http');
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

const config = require('./config/env');
const { initDatabase } = require('./db/initAndSeed');
const chategyHub = require('./realtime/chategyHub');

const authRoutes = require('./routes/authRoutes');
const coreUtilityRoutes = require('./routes/coreUtilityRoutes');
const crmRoutes = require('./routes/crmRoutes');
const academicFinanceRoutes = require('./routes/academicFinanceRoutes');
const opsCommsRoutes = require('./routes/opsCommsRoutes');
const buildSwaggerUniversalRouter = require('./routes/swaggerUniversalRouter');

const FRONTEND_DIR = path.resolve(__dirname, '../../frontend');
const BUNDLES_DIR = path.join(FRONTEND_DIR, 'bundles');
const ASSETS_DIR = path.join(FRONTEND_DIR, 'static_assets');
const I18N_DIR = path.join(ASSETS_DIR, 'i18n');
const INDEX_HTML = path.join(FRONTEND_DIR, 'index.html');

async function start() {
  await initDatabase();

  const app = express();
  app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: '*' }));
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // Compact API logger for debugging any failing endpoints
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/hubs/')) {
      res.on('finish', () => {
        if (res.statusCode >= 400) {
          console.warn(`[API ${res.statusCode}] ${req.method} ${req.originalUrl}`);
        }
      });
    }
    next();
  });

  // SignalR negotiate endpoint
  chategyHub.registerNegotiateRoute(app);

  // Local health summary endpoint
  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      mode: '100%-self-hosted',
      database: `postgresql://${config.pg.host}:${config.pg.port}/${config.pg.database}`,
      storage: config.storage.provider,
      firebase: config.firebase.projectId,
      whatsappPhoneId: config.whatsapp.phoneNumberId,
      aiModel: config.ai.groqModel
    });
  });

  // Core API Modules
  app.use(authRoutes);
  app.use(coreUtilityRoutes);
  app.use(crmRoutes);
  app.use(academicFinanceRoutes);
  app.use(opsCommsRoutes);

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

  // 100% Local Frontend Serving (/app/*) — Zero remote demo.classegy.com calls!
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

  app.get(['/app', '/app/*'], (req, res) => {
    if (path.extname(req.path)) {
      return res.status(404).end();
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.sendFile(INDEX_HTML);
  });

  const server = http.createServer(app);
  chategyHub.attachSignalR(server);

  server.listen(config.port, '0.0.0.0', () => {
    console.log('');
    console.log('===============================================================');
    console.log('  CLASSEGY OWN — 100% SELF-HOSTED PLATFORM ONLINE');
    console.log(`  App URL:      http://localhost:${config.port}/app/`);
    console.log(`  CRM Portal:   http://localhost:${config.port}/app/crm`);
    console.log(`  Login:        admin / admin123`);
    console.log(`  Database:     PostgreSQL 18 (${config.pg.host}:${config.pg.port}/${config.pg.database})`);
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
