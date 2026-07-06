import './instrument';
import express from 'express';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import * as Sentry from '@sentry/node';
import { createServer } from 'http';
import { Server } from 'socket.io';
import type { DefaultEventsMap } from 'socket.io';
import type { ServerToClientEvents, ClientToServerEvents, SocketData } from '@shared/types';
import { registerSocketHandlers } from './socket/handlers';
import { isAuthEnforced, verifyToken } from './auth/firebaseAdmin';
import { requireAuth } from './auth/requireAuth';
import { query } from './db/client';
import { MIGRATION_SQL } from './db/migrations';
import lobbyRouter from './routes/lobby';
import ratingsRouter from './routes/ratings';
import logger from './logger';

async function runMigrations() {
  try {
    await query(MIGRATION_SQL);
    logger.info('Migrations applied');
  } catch (err) {
    logger.error({ err }, 'Migration error');
  }
}
runMigrations();

const IS_PROD = process.env.NODE_ENV === 'production';

// Fail closed: never run in production without token verification. A missing or
// malformed FIREBASE_SERVICE_ACCOUNT would otherwise silently disable all auth.
if (IS_PROD && !isAuthEnforced()) {
  logger.fatal('Auth not enforced in production (FIREBASE_SERVICE_ACCOUNT missing/invalid) — refusing to start.');
  process.exit(1);
}

const allowedOrigins = IS_PROD
  ? (process.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean)
  : ['http://localhost:3001', 'http://localhost:8081'];

const app = express();
// Railway forwards through TWO proxy hops (edge node → internal LB), so the
// X-Forwarded-For chain is "client, edge-node". trust proxy must be 2 to
// resolve req.ip to the real client; with 1 it resolves to the edge node,
// so all users share a handful of per-edge rate-limit buckets (verified via
// /health ip/xff echo: ip was the edge address, not the client).
app.set('trust proxy', 2);
const httpServer = createServer(app);

// Socket.IO: keep permissive for mobile (React Native WebSocket doesn't send
// browser-style Origin headers; restricting here risks blocking the app itself).
const io = new Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>(httpServer, {
  cors: { origin: '*' },
  pingTimeout: 60000,
  pingInterval: 25000,
});

// Authenticate every socket connection. In legacy mode (no service account
// configured) this is a no-op and handlers fall back to client-supplied userId.
io.use(async (socket, next) => {
  if (!isAuthEnforced()) {
    next();
    return;
  }
  const token = socket.handshake.auth?.token as string | undefined;
  const uid = await verifyToken(token);
  if (!uid) {
    next(new Error('UNAUTHENTICATED'));
    return;
  }
  socket.data.userId = uid;
  next();
});

// REST CORS: block untrusted web origins from calling the API.
// Mobile clients aren't affected — they don't enforce CORS.
app.use(cors({
  origin: IS_PROD ? allowedOrigins : true,
  methods: ['GET', 'POST'],
}));

// General rate limit — per IP. Generous on purpose: mobile carriers put
// hundreds of users behind one CGNAT IP, so a per-IP bucket is effectively
// shared by strangers. This is a DoS backstop, not a usage quota.
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
});

// Lobby creation cap — also a DoS backstop only. Real spam protection is in
// roomManager (idempotent create reuses the host's unstarted room + MAX_ROOMS
// cap), so repeated creates by one user don't mint new rooms anyway.
const lobbyCreateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many rooms created, please try again later.' },
});

// Unauthenticated, unlimited liveness probe — lets Railway health-check the
// service (zero-downtime deploy swaps) and lets us distinguish "server down"
// from "client can't reach the server" when debugging connectivity reports.
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    // Diagnostic: the IP the rate limiter keys on, plus the raw forwarded
    // chain. If `ip` is a Railway-internal/edge address rather than the real
    // client IP, trust proxy is misconfigured and users share limit buckets.
    ip: req.ip,
    xff: req.headers['x-forwarded-for'] ?? null,
  });
});

// Minimal request log: there was previously NO logging of a request simply
// arriving (only deep error-path logger.error calls), so Railway's logs could
// never answer "did the client's request even reach the server?" — the exact
// question needed to diagnose intermittent client-side "network request
// failed" reports. Logs on completion (not just errors) so a request that
// arrives and succeeds is visible too, not just failures.
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info(
      { method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - start, ip: req.ip },
      'request',
    );
  });
  next();
});

app.use(express.json());
app.use(generalLimiter);
app.use('/lobby/create', lobbyCreateLimiter);
app.use('/lobby', requireAuth, lobbyRouter);
app.use('/ratings', requireAuth, ratingsRouter);

Sentry.setupExpressErrorHandler(app);

io.on('connection', (socket) => {
  registerSocketHandlers(io, socket);
});

const PORT = process.env.PORT ?? 3001;
httpServer.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`);
});
