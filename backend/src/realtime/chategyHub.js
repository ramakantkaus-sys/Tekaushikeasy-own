const crypto = require('crypto');
const url = require('url');
const { WebSocketServer } = require('ws');
const { verifyJwtToken } = require('../middleware/auth');

const SEP = '\x1e';
const activeClients = new Map(); // ws -> { userId, connectionId }
const qrSessionSubscribers = new Map(); // sessionId -> Set<ws>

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

function emitQrEvent(sessionId, target, payload) {
  const set = qrSessionSubscribers.get(sessionId);
  if (!set) return;
  for (const ws of set) {
    sendSignalR(ws, { type: 1, target, arguments: payload === undefined ? [] : [payload] });
  }
}

function registerNegotiateRoute(app) {
  app.post(['/hubs/chategy/negotiate', '/hubs/auth/negotiate'], (req, res) => {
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
  const wssChategy = new WebSocketServer({ noServer: true });
  const wssAuth = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (request, socket, head) => {
    const parsed = url.parse(request.url, true);
    if (parsed.pathname === '/hubs/chategy') {
      try {
        const authHdr = request.headers.authorization || '';
        const token = parsed.query?.access_token || (authHdr.startsWith('Bearer ') ? authHdr.slice(7).trim() : '');
        const verified = await verifyJwtToken(token);
        if (!verified) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
        wssChategy.handleUpgrade(request, socket, head, (ws) => {
          wssChategy.emit('connection', ws, request, parsed.query, verified.ud);
        });
      } catch {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
      }
      return;
    }

    if (parsed.pathname === '/hubs/auth') {
      wssAuth.handleUpgrade(request, socket, head, (ws) => {
        wssAuth.emit('connection', ws, request, parsed.query);
      });
      return;
    }

    socket.destroy();
  });

  wssChategy.on('connection', (ws, request, q = {}, authUd) => {
    const userId = authUd.UserId;
    activeClients.set(ws, { userId, connectionId: q.id || crypto.randomBytes(8).toString('hex') });

    ws.on('message', (raw) => {
      const frames = raw.toString('utf8').split(SEP).filter(Boolean);
      for (const frameStr of frames) {
        try {
          const msg = JSON.parse(frameStr);
          if (msg.protocol === 'json') {
            ws.send(`{}${SEP}`);
            broadcastOnlineUsers();
          } else if (msg.type === 6) {
            sendSignalR(ws, { type: 6 });
          } else if (msg.type === 1 && msg.target) {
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

  wssAuth.on('connection', (ws) => {
    let joinedSession = null;
    ws.on('message', (raw) => {
      const frames = raw.toString('utf8').split(SEP).filter(Boolean);
      for (const frameStr of frames) {
        try {
          const msg = JSON.parse(frameStr);
          if (msg.protocol === 'json') {
            ws.send(`{}${SEP}`);
          } else if (msg.type === 6) {
            sendSignalR(ws, { type: 6 });
          } else if (msg.type === 1 && msg.target === 'JoinQrSession' && msg.arguments?.[0]) {
            joinedSession = String(msg.arguments[0]);
            if (!qrSessionSubscribers.has(joinedSession)) qrSessionSubscribers.set(joinedSession, new Set());
            qrSessionSubscribers.get(joinedSession).add(ws);
            if (msg.invocationId) sendSignalR(ws, { type: 3, invocationId: msg.invocationId, result: null });
          }
        } catch {}
      }
    });

    ws.on('close', () => {
      if (joinedSession && qrSessionSubscribers.has(joinedSession)) {
        qrSessionSubscribers.get(joinedSession).delete(ws);
        if (qrSessionSubscribers.get(joinedSession).size === 0) qrSessionSubscribers.delete(joinedSession);
      }
    });
  });
}

module.exports = { registerNegotiateRoute, attachSignalR, broadcastEvent, emitQrEvent };
