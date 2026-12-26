import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { teamOf } from '../src/engine/cards';
import type { Suit } from '../src/engine/types';
import { scorecard, type ProfilePatch } from '../src/online/account';
import { AccountStore, cleanScores } from './accounts';
import { RoomManager } from './rooms';

const here = fileURLToPath(new URL('.', import.meta.url));
const distDir = resolve(here, '..', 'dist');
const dataFile = process.env.DATA_FILE || resolve(here, '..', 'data', 'belot-db.json');
const requestedPort = Number(process.env.PORT);
// Render (and most hosts) injects PORT at runtime; keep 8787 for local development.
const port = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort <= 65535
  ? requestedPort
  : 8787;
const host = process.env.HOST || '0.0.0.0';
const accounts = new AccountStore(dataFile);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

function sendText(res: ServerResponse, status: number, body: string, type = 'text/plain; charset=utf-8'): void {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

function serveStatic(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed');
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/healthz') {
    sendText(res, 200, JSON.stringify({ ok: true, service: 'belot-online' }), 'application/json; charset=utf-8');
    return;
  }
  if (!existsSync(join(distDir, 'index.html'))) {
    sendText(
      res,
      503,
      'Frontend is not built yet. Run "npm run build" first, then start the server again.',
    );
    return;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  const requested = normalize(join(distDir, pathname));
  if (requested !== distDir && !requested.startsWith(distDir + sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  let filePath: string | null = null;
  if (existsSync(requested) && statSync(requested).isFile()) {
    filePath = requested;
  } else if (!extname(requested)) {
    filePath = join(distDir, 'index.html');
  }
  if (!filePath) {
    sendText(res, 404, 'Not found');
    return;
  }

  const body = readFileSync(filePath);
  const type = MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': body.length,
    'Cache-Control': filePath.endsWith('index.html') ? 'no-store' : 'public, max-age=3600',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  return new Promise((resolvePromise) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let finished = false;
    const finish = (value: Record<string, unknown> | null) => {
      if (finished) return;
      finished = true;
      resolvePromise(value);
    };
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 32 * 1024) {
        finish(null);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        finish(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null);
      } catch {
        finish(null);
      }
    });
    req.on('error', () => finish(null));
  });
}

function bearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header || !header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  const pathname = url.pathname;
  const method = req.method ?? 'GET';

  if (method === 'GET' && pathname === '/api/leaderboard') {
    const viewer = accounts.authenticate(bearerToken(req));
    const mode = url.searchParams.get('mode') === 'local' ? 'local' : 'online';
    sendJson(res, 200, { entries: accounts.leaderboard(mode, viewer?.id) });
    return;
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = await readJsonBody(req);
    if (!body) {
      sendJson(res, 400, { error: 'invalid_input' });
      return;
    }
    const result = accounts.register(body.username, body.password, {
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      email: typeof body.email === 'string' ? body.email : undefined,
      avatar: typeof body.avatar === 'string' ? body.avatar : undefined,
      favoriteSuit:
        typeof body.favoriteSuit === 'string'
          ? (body.favoriteSuit as Suit)
          : body.favoriteSuit === null
            ? null
            : undefined,
    });
    if (!result.ok) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    sendJson(res, 201, { token: result.token, profile: result.profile });
    return;
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = await readJsonBody(req);
    if (!body) {
      sendJson(res, 400, { error: 'invalid_input' });
      return;
    }
    const result = accounts.login(body.username, body.password);
    if (!result.ok) {
      sendJson(res, 401, { error: result.error });
      return;
    }
    sendJson(res, 200, { token: result.token, profile: result.profile });
    return;
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const profile = accounts.authenticate(bearerToken(req));
    if (!profile) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
    sendJson(res, 200, { profile });
    return;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    accounts.logout(bearerToken(req));
    sendJson(res, 200, { ok: true });
    return;
  }

  if (method === 'POST' && pathname === '/api/account/local-result') {
    const profile = accounts.authenticate(bearerToken(req));
    if (!profile) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
    const body = await readJsonBody(req);
    if (!body) {
      sendJson(res, 400, { error: 'invalid_input' });
      return;
    }
    const result = accounts.recordGame(profile.id, {
      at: new Date().toISOString(),
      mode: 'local',
      won: !!body.won,
      teamScore: Number(body.teamScore) || 0,
      opponentScore: Number(body.opponentScore) || 0,
      deals: Number(body.deals) || 0,
      scores: cleanScores(body.scores),
    });
    if (!result.ok) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    sendJson(res, 200, { profile: result.profile });
    return;
  }

  if (method === 'POST' && pathname === '/api/account/profile') {
    const profile = accounts.authenticate(bearerToken(req));
    if (!profile) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
    const body = await readJsonBody(req);
    if (!body) {
      sendJson(res, 400, { error: 'invalid_input' });
      return;
    }
    for (const key of ['displayName', 'email', 'avatar', 'favoriteSuit'] as const) {
      const value = body[key];
      if (value !== undefined && value !== null && typeof value !== 'string') {
        sendJson(res, 400, { error: 'invalid_input' });
        return;
      }
    }
    const patch: ProfilePatch = {};
    if ('displayName' in body && typeof body.displayName === 'string') {
      patch.displayName = body.displayName;
    }
    if ('email' in body) {
      patch.email = typeof body.email === 'string' ? body.email : null;
    }
    if ('avatar' in body && typeof body.avatar === 'string') {
      patch.avatar = body.avatar;
    }
    if ('favoriteSuit' in body) {
      patch.favoriteSuit =
        typeof body.favoriteSuit === 'string' ? (body.favoriteSuit as Suit) : null;
    }
    const result = accounts.updateProfile(profile.id, patch);
    if (!result.ok) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    sendJson(res, 200, { profile: result.profile });
    return;
  }

  if (method === 'POST' && pathname === '/api/account/password') {
    const profile = accounts.authenticate(bearerToken(req));
    if (!profile) {
      sendJson(res, 401, { error: 'unauthorized' });
      return;
    }
    const body = await readJsonBody(req);
    if (!body) {
      sendJson(res, 400, { error: 'invalid_input' });
      return;
    }
    const result = accounts.changePassword(profile.id, body.currentPassword, body.newPassword);
    if (!result.ok) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    sendJson(res, 200, { profile: result.profile });
    return;
  }

  sendJson(res, 404, { error: 'not_found' });
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    void handleApi(req, res, url).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: 'generic' });
    });
    return;
  }
  serveStatic(req, res);
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
const sockets = new Map<string, WebSocket>();

const manager = new RoomManager(
  (clientId, message) => {
    const socket = sockets.get(clientId);
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  },
  {
    resolveAccount: (token) => {
      const profile = accounts.authenticate(token);
      return profile ? { id: profile.id, displayName: profile.displayName } : null;
    },
    onGameFinished: (summary) => {
      const at = new Date().toISOString();
      for (const player of summary.players) {
        const team = teamOf(player.seat);
        accounts.recordGame(player.userId, {
          at,
          mode: 'online',
          won: team === summary.winner,
          teamScore: summary.scores[team],
          opponentScore: summary.scores[1 - team],
          deals: summary.deals,
          scores: scorecard(summary.history, team),
        });
      }
    },
  },
);

wss.on('connection', (socket) => {
  const clientId = randomUUID();
  sockets.set(clientId, socket);

  socket.on('message', (data) => {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(String(data));
    } catch {
      manager.handle(clientId, null);
      return;
    }
    manager.handle(clientId, parsed);
  });
  socket.on('close', () => {
    manager.disconnect(clientId);
    sockets.delete(clientId);
  });
  socket.on('error', () => {
    // След грешка връзката се затваря и 'close' почиства сесията.
  });
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Set PORT to another port and try again.`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  console.log(`Server running on port ${port} (http://${host}:${port}, WebSocket at /ws)`);
  console.log(`Accounts file: ${dataFile}`);
  if (existsSync(join(distDir, 'index.html'))) {
    console.log(`Serving built client from ${distDir}`);
  } else {
    console.log('Frontend dist/ not found yet — run "npm run build" to serve the game from here.');
  }
});

let shuttingDown = false;
function shutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  manager.dispose();
  for (const socket of wss.clients) socket.terminate();
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
