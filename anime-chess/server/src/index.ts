import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { apiRouter } from './http.ts';
import { Lobby } from './game/Lobby.ts';
import { closeOrphanMatches } from './game/results.ts';
import { mailConfigured } from './mail.ts';
import os from 'node:os';

const PORT = Number(process.env.PORT ?? 3001);
const PUBLIC_URL = process.env.PUBLIC_URL ?? `http://localhost:${process.env.NODE_ENV === 'production' ? PORT : 5173}`;

closeOrphanMatches();

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
// The Android app (Capacitor WebView) runs on its own origin. Auth uses a bearer
// token, not cookies, so allowing these origins does not expose session cookies.
const ALLOWED_ORIGINS = new Set([
  'https://localhost', 'http://localhost', 'capacitor://localhost',
  ...(process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
]);
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (req.method === 'OPTIONS') return void res.sendStatus(204);
  next();
});
app.use('/api', apiRouter(PUBLIC_URL));

// Serve the built client in production.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 16_000, pingInterval: 10_000, pingTimeout: 8_000,
  cors: { origin: (o, cb) => cb(null, !o || ALLOWED_ORIGINS.has(o)), methods: ['GET', 'POST'] },
});
new Lobby(io);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ANIME CHESS: AWAKENING server on :${PORT}`);
  // Show the LAN addresses a phone on the same Wi-Fi should type into the app.
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n!.address);
  if (ips.length) {
    console.log('\n=== กรอกที่อยู่นี้ในแอปบนมือถือ (หน้าเข้าสู่ระบบ → เซิร์ฟเวอร์) ===');
    for (const ip of ips) console.log(`    http://${ip}:${PORT}`);
    console.log('มือถือต้องต่อ Wi-Fi เดียวกับคอมเครื่องนี้ และอย่าปิดหน้าต่างนี้ระหว่างเล่น\n');
  }
  if (!mailConfigured) console.log('SMTP not configured: password reset links will be printed here (dev only).');
});
