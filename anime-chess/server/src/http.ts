import express, { type Request, type Response, type NextFunction } from 'express';
import { db, getUser, getUserByName, type UserRow } from './db.ts';
import {
  hashPassword, verifyPassword, createSession, userFromToken, destroySession, destroyAllSessions,
  RateLimiter, USERNAME_RE, EMAIL_RE, validatePassword, HttpError, randomToken, sha256,
} from './security.ts';
import { buySkin, buySet, equip, claimDailyLogin, missionsFor, claimMission, transactions } from './economy.ts';
import { privateProfile, publicProfile, matchHistory, leaderboard } from './users.ts';
import { sendResetEmail } from './mail.ts';
import { DEFAULT_LOADOUT } from '../../shared/catalog.ts';

type AuthedReq = Request & { user: UserRow; token: string };

const authLimiter = new RateLimiter(10, 15 * 60_000);
const resetLimiter = new RateLimiter(5, 60 * 60_000);
const apiLimiter = new RateLimiter(120, 60_000);
const buyLimiter = new RateLimiter(20, 60_000);

const ip = (req: Request) => req.ip ?? 'unknown';
const wrap = (fn: (req: any, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};

function auth(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  const token = h?.startsWith('Bearer ') ? h.slice(7) : '';
  const u = userFromToken(token);
  if (!u) return next(new HttpError(401, 'กรุณาเข้าสู่ระบบ', 'UNAUTHORIZED'));
  (req as AuthedReq).user = u;
  (req as AuthedReq).token = token;
  if (!apiLimiter.allow(`u${u.id}`)) return next(new HttpError(429, 'ส่งคำขอถี่เกินไป'));
  next();
}

export function apiRouter(publicUrl: string) {
  const r = express.Router();
  r.use(express.json({ limit: '16kb' }));

  r.post('/auth/register', wrap(async (req, res) => {
    if (!authLimiter.allow(`reg:${ip(req)}`)) throw new HttpError(429, 'พยายามบ่อยเกินไป กรุณารอสักครู่');
    const { username, email, password } = req.body ?? {};
    if (typeof username !== 'string' || !USERNAME_RE.test(username)) throw new HttpError(400, 'ชื่อผู้ใช้ต้องยาว 3–20 ตัว (ไทย อังกฤษ ตัวเลข หรือ _)');
    if (typeof email !== 'string' || !EMAIL_RE.test(email)) throw new HttpError(400, 'อีเมลไม่ถูกต้อง');
    const pwErr = validatePassword(password);
    if (pwErr) throw new HttpError(400, pwErr);
    if (getUserByName(username)) throw new HttpError(409, 'ชื่อผู้ใช้นี้ถูกใช้แล้ว');
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'อีเมลนี้ถูกใช้แล้ว');
    const hash = await hashPassword(password);
    const info = db.prepare('INSERT INTO users (username, email, pass_hash, loadout, created_at) VALUES (?,?,?,?,?)')
      .run(username, email.toLowerCase(), hash, JSON.stringify(DEFAULT_LOADOUT), Date.now());
    const u = getUser(Number(info.lastInsertRowid))!;
    res.json({ token: createSession(u.id), user: privateProfile(u) });
  }));

  r.post('/auth/login', wrap(async (req, res) => {
    if (!authLimiter.allow(`login:${ip(req)}`)) throw new HttpError(429, 'พยายามเข้าสู่ระบบบ่อยเกินไป กรุณารอ 15 นาที');
    const { login, password } = req.body ?? {};
    if (typeof login !== 'string' || typeof password !== 'string' || login.length > 200 || password.length > 128) throw new HttpError(400, 'ข้อมูลไม่ครบ');
    const u = (login.includes('@')
      ? db.prepare('SELECT * FROM users WHERE email = ?').get(login.trim())
      : getUserByName(login.trim())) as UserRow | undefined;
    // Always run a hash to keep timing similar for unknown users.
    const ok = u ? await verifyPassword(password, u.pass_hash) : (await hashPassword(password), false);
    if (!u || !ok) throw new HttpError(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    res.json({ token: createSession(u.id), user: privateProfile(u) });
  }));

  r.post('/auth/logout', auth, wrap((req: AuthedReq, res) => {
    destroySession(req.token);
    res.json({ ok: true });
  }));

  r.post('/auth/forgot', wrap(async (req, res) => {
    if (!resetLimiter.allow(`reset:${ip(req)}`)) throw new HttpError(429, 'ขอรีเซ็ตบ่อยเกินไป กรุณารอ 1 ชั่วโมง');
    const { email } = req.body ?? {};
    if (typeof email !== 'string' || !EMAIL_RE.test(email)) throw new HttpError(400, 'อีเมลไม่ถูกต้อง');
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim()) as UserRow | undefined;
    if (u) {
      const token = randomToken();
      db.prepare('INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?,?,?)').run(sha256(token), u.id, Date.now() + 30 * 60_000);
      await sendResetEmail(u.email, u.username, `${publicUrl}/#reset=${token}`);
    }
    // Same answer whether or not the email exists (no account enumeration).
    res.json({ ok: true });
  }));

  r.post('/auth/reset', wrap(async (req, res) => {
    if (!resetLimiter.allow(`reset2:${ip(req)}`)) throw new HttpError(429, 'พยายามบ่อยเกินไป');
    const { token, password } = req.body ?? {};
    if (typeof token !== 'string' || token.length > 100) throw new HttpError(400, 'ลิงก์ไม่ถูกต้อง');
    const pwErr = validatePassword(password);
    if (pwErr) throw new HttpError(400, pwErr);
    const row = db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(sha256(token)) as
      { user_id: number; expires_at: number; used: number } | undefined;
    if (!row || row.used || row.expires_at < Date.now()) throw new HttpError(400, 'ลิงก์หมดอายุหรือถูกใช้ไปแล้ว');
    db.prepare('UPDATE password_resets SET used = 1 WHERE token_hash = ?').run(sha256(token));
    db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(await hashPassword(password), row.user_id);
    destroyAllSessions(row.user_id); // log out every device
    res.json({ ok: true });
  }));

  r.post('/auth/change-password', auth, wrap(async (req: AuthedReq, res) => {
    const { current, password } = req.body ?? {};
    if (typeof current !== 'string' || !(await verifyPassword(current, req.user.pass_hash))) throw new HttpError(401, 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
    const pwErr = validatePassword(password);
    if (pwErr) throw new HttpError(400, pwErr);
    db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(await hashPassword(password), req.user.id);
    destroyAllSessions(req.user.id);
    res.json({ token: createSession(req.user.id) });
  }));

  r.get('/me', auth, (req, res) => { res.json(privateProfile((req as AuthedReq).user)); });

  r.get('/users/:name', auth, (req, res) => {
    const u = getUserByName(String(req.params.name));
    if (!u) throw new HttpError(404, 'ไม่พบผู้เล่น');
    res.json({ ...publicProfile(u), history: matchHistory(u.id, 10) });
  });

  r.get('/me/history', auth, (req, res) => { res.json(matchHistory((req as AuthedReq).user.id, 30)); });
  r.get('/leaderboard', auth, (_req, res) => { res.json(leaderboard(50)); });
  r.get('/me/transactions', auth, (req, res) => { res.json(transactions((req as AuthedReq).user.id)); });
  r.get('/me/missions', auth, (req, res) => { res.json(missionsFor((req as AuthedReq).user.id)); });

  const fresh = (req: AuthedReq, res: Response, extra: object) => res.json({ ...extra, user: privateProfile(getUser(req.user.id)!) });

  r.post('/shop/buy-skin', auth, wrap((req: AuthedReq, res) => {
    if (!buyLimiter.allow(`u${req.user.id}`)) throw new HttpError(429, 'ซื้อถี่เกินไป');
    fresh(req, res, buySkin(req.user.id, req.body?.skinId, req.body?.currency, req.body?.idempotencyKey));
  }));
  r.post('/shop/buy-set', auth, wrap((req: AuthedReq, res) => {
    if (!buyLimiter.allow(`u${req.user.id}`)) throw new HttpError(429, 'ซื้อถี่เกินไป');
    fresh(req, res, buySet(req.user.id, req.body?.collectionId, req.body?.idempotencyKey));
  }));
  r.post('/me/equip', auth, wrap((req: AuthedReq, res) => { equip(req.user.id, req.body ?? {}); fresh(req, res, {}); }));
  r.post('/me/daily-login', auth, wrap((req: AuthedReq, res) => fresh(req, res, claimDailyLogin(req.user.id))));
  r.post('/me/missions/claim', auth, wrap((req: AuthedReq, res) => fresh(req, res, claimMission(req.user.id, req.body?.missionId))));

  r.use((_req, _res, next) => next(new HttpError(404, 'ไม่พบ API')));
  r.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if ((err as { type?: string }).type === 'entity.parse.failed') return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง' });
    console.error(err);
    res.status(500).json({ error: 'เกิดข้อผิดพลาดในเซิร์ฟเวอร์' });
  });
  return r;
}
