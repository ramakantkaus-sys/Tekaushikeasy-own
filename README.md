# Teckausigy — 100% Self-Hosted EdTech LMS, ERP & CRM Platform

Full self-hosted Node.js + Express + PostgreSQL 18 + SignalR backend paired with the Angular SPA frontend, OpenAPI-driven Universal CRUD Engine (`2,333` operations), full JWT + OTP + QR + RBAC authentication, and modular external service integrations.

## Stack & Integrations
- **Backend:** Node.js + Express (`backend/src/server.js`)
- **Database:** PostgreSQL 18 (`backend/src/db/schema.sql`, `initAndSeed.js`)
- **Realtime:** SignalR WebSocket Hub (`/hubs/chategy`)
- **AI Engine:** Groq (`openai/gpt-oss-120b` primary) with Gemini fallback
- **Object Storage:** Cloudflare R2 / S3-compatible (`backend/src/integrations/r2Storage.js`) or local disk
- **Payments:** Razorpay order creation & HMAC signature verification
- **Telemetry & Push:** Firebase Admin + Realtime Database (`database.rules.json`)
- **Communications:** Gmail/SMTP email (`nodemailer`), Meta WhatsApp Cloud API, Twilio SMS

## Quick Setup
1. Copy `backend/.env.example` to `backend/.env` and fill in your local PostgreSQL credentials and integration keys.
2. Place your Firebase Admin SDK JSON at `backend/config/firebase-service-account.json` (gitignored).
3. Install dependencies and start the server:
   ```bash
   cd backend
   npm install
   node src/server.js
   ```
4. Open `http://localhost:8080/app/` in your browser.
