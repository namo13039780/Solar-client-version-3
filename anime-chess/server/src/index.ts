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
app.use('/api', apiRouter(PUBLIC_URL));

// Serve the built client in production.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 16_000, pingInterval: 10_000, pingTimeout: 8_000 });
new Lobby(io);

server.listen(PORT, () => {
  console.log(`ANIME CHESS: AWAKENING server on :${PORT}`);
  if (!mailConfigured) console.log('SMTP not configured: password reset links will be printed here (dev only).');
});
