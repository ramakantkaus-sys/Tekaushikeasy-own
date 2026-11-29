const crypto = require('crypto');
const url = require('url');
const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

const SEP = '\x1e';
const activeClients = new Map(); // ws -> { userId, connectionId }

function sendSignalR(ws, payloadObj) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payloadObj) + SEP);
  }
}

function getOnlineUserIds() {
  const ids = new Set();
  for (const info of activeClients.values()) {
    if (info.userId) ids.add(info.userId);
  }
  return [...ids];
}

function broadcastOnlineUsers() {
  const online = getOnlineUserIds();
  for (const ws of activeClients.keys()) {
    sendSignalR(ws, { type: 1, target: 'OnlineUsersList', arguments: [online] });
  }
}

function broadcastEvent(target, args) {
  for (const ws of activeClients.keys()) {
    sendSignalR(ws, { type: 1, target, arguments: Array.isArray(args) ? args : [args] });
  }
}

function registerNegotiateRoute(app) {
  app.post('/hubs/chategy/negotiate', (req, res) => {
    const connectionId = crypto.randomBytes(16).toString('base64url');
    const connectionToken = crypto.randomBytes(16).toString('base64url');
    res.json({
      negotiateVersion: 1,
      connectionId,
      connectionToken,
      availableTransports: [
        { transport: 'WebSockets', transferFormats: ['Text', 'Binary'] },
        { transport: 'ServerSentEvents', transferFormats: ['Text'] },
        { transport: 'LongPolling', transferFormats: ['Text', 'Binary'] }
      ]
    });
  });
}

function attachSignalR(server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const parsed = url.parse(request.url, true);
    if (parsed.pathname === '/hubs/chategy') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, parsed.query);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, request, q = {}) => {
    let userId = '00000000-0000-0000-0000-000000000002';
    try {
      const token = q.access_token || '';
      if (token) {
        const decoded = jwt.verify(token, config.jwtSecret);
        const ud = typeof decoded.UserData === 'string' ? JSON.parse(decoded.UserData) : decoded.UserData;
        if (ud?.UserId) userId = ud.UserId;
      }
    } catch {}

    activeClients.set(ws, { userId, connectionId: q.id || crypto.randomBytes(8).toString('hex') });

    ws.on('message', (raw) => {
      const text = raw.toString('utf8');
      const frames = text.split(SEP).filter(Boolean);
      for (const frameStr of frames) {
        try {
          const msg = JSON.parse(frameStr);
          if (msg.protocol === 'json') {
            // SignalR handshake response + initial OnlineUsersList
            ws.send(`{}${SEP}`);
            broadcastOnlineUsers();
          } else if (msg.type === 6) {
            sendSignalR(ws, { type: 6 });
          } else if (msg.type === 1 && msg.target) {
            // Relay SignalR invocation (e.g. Typing, SendMessage)
            broadcastEvent(msg.target, msg.arguments || []);
          }
        } catch {}
      }
    });

    ws.on('close', () => {
      activeClients.delete(ws);
      broadcastOnlineUsers();
    });
  });
}

module.exports = { registerNegotiateRoute, attachSignalR, broadcastEvent };
