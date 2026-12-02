FROM node:22-alpine

WORKDIR /app

# Install backend production dependencies first for better layer caching
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

# Copy backend source, Swagger specs, and both compiled frontend builds (/app, /erp, /portal)
COPY backend ./backend
COPY frontend ./frontend
COPY frontend-compiled ./frontend-compiled

# Create non-root uploads dir and drop root privileges for container security
RUN mkdir -p /app/backend/uploads && chown -R node:node /app
USER node

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/readyz || exit 1

WORKDIR /app/backend
CMD ["node", "src/server.js"]
