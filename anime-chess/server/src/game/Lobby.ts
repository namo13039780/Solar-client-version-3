// Real-time layer: presence, matchmaking, challenges, private rooms, live games.
import type { Server, Socket } from 'socket.io';
import crypto from 'node:crypto';
import { Game, type Mode, type PlayerInfo, type Color } from './Game.ts';
import { recordStart, finalize } from './results.ts';
import { getUser, getUserByName, type UserRow } from '../db.ts';
import { userFromToken, RateLimiter } from '../security.ts';
import { parseLoadout } from '../economy.ts';
import { online } from '../users.ts';
import { rankOf, TC_BY_ID, TIME_CONTROLS, type TimeControl } from '../../../shared/progression.ts';

type Ack = (res: { ok: true; [k: string]: unknown } | { ok: false; error: string }) => void;

interface QueueEntry { userId: number; mode: 'ranked' | 'casual'; tc: TimeControl; rating: number; since: number }
interface Challenge { id: string; from: number; to: number; tc: TimeControl; expires: number }
interface PrivateRoom { code: string; host: number; tc: TimeControl; expires: number }

const ABANDON_MS = 60_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class Lobby {
  games = new Map<string, Game>();
  activeGameOf = new Map<number, string>();
  queue: QueueEntry[] = [];
  challenges = new Map<string, Challenge>();
  rooms = new Map<string, PrivateRoom>();
  private abandonTimers = new Map<number, NodeJS.Timeout>();
  private generalLimiter = new RateLimiter(40, 5_000);
  private actionLimiter = new RateLimiter(12, 60_000);

  constructor(private io: Server) {
    io.use((socket, next) => {
      const u = userFromToken(socket.handshake.auth?.token);
      if (!u) return next(new Error('UNAUTHORIZED'));
      socket.data.userId = u.id;
      next();
    });
    io.on('connection', (s) => this.onConnect(s));
    setInterval(() => this.matchmake(), 1000).unref();
    setInterval(() => this.expire(), 5000).unref();
  }

  private info(u: UserRow): PlayerInfo {
    return {
      id: u.id, username: u.username, rating: u.rating, rank: rankOf(u.rating, u.ranked_games).id,
      avatar: u.avatar, loadout: parseLoadout(u), boardTheme: u.board_theme,
    };
  }

  private emitUser(userId: number, ev: string, data: unknown) { this.io.to(`user:${userId}`).emit(ev, data); }
  private busy(userId: number) { return this.activeGameOf.has(userId); }

  private onConnect(s: Socket) {
    const uid: number = s.data.userId;
    s.join(`user:${uid}`);
    online.set(uid, (online.get(uid) ?? 0) + 1);
    this.io.emit('online:count', this.onlineCount());

    // Reconnection: resume the active game.
    const gid = this.activeGameOf.get(uid);
    if (gid) {
      const g = this.games.get(gid)!;
      s.join(`game:${gid}`);
      s.emit('game:start', { ...g.snapshot(), you: g.colorOf(uid), resumed: true });
      const t = this.abandonTimers.get(uid);
      if (t) { clearTimeout(t); this.abandonTimers.delete(uid); }
      this.io.to(`game:${gid}`).emit('game:presence', { userId: uid, online: true });
    }
    const q = this.queue.find((e) => e.userId === uid);
    if (q) s.emit('queue:status', { searching: true, mode: q.mode, tc: q.tc.id, since: q.since });

    const guard = (name: string, fn: (data: any, ack: Ack) => void, strict = false) => {
      s.on(name, (data: unknown, ack: unknown) => {
        const reply: Ack = typeof ack === 'function' ? (ack as Ack) : () => {};
        if (!this.generalLimiter.allow(`u${uid}`) || (strict && !this.actionLimiter.allow(`u${uid}:${name}`))) {
          return reply({ ok: false, error: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่' });
        }
        try { fn(data ?? {}, reply); } catch (e) { reply({ ok: false, error: (e as Error).message }); }
      });
    };

    guard('queue:join', (d, ack) => {
      const mode = d.mode === 'ranked' ? 'ranked' : 'casual';
      const tc = TC_BY_ID[d.tc] ?? TIME_CONTROLS[1];
      if (this.busy(uid)) throw new Error('คุณกำลังอยู่ในเกม');
      this.leaveQueue(uid);
      const u = getUser(uid)!;
      const e: QueueEntry = { userId: uid, mode, tc, rating: u.rating, since: Date.now() };
      this.queue.push(e);
      this.emitUser(uid, 'queue:status', { searching: true, mode, tc: tc.id, since: e.since });
      ack({ ok: true });
      this.matchmake();
    }, true);

    guard('queue:leave', (_d, ack) => { this.leaveQueue(uid); ack({ ok: true }); });

    guard('challenge:send', (d, ack) => {
      const target = typeof d.username === 'string' ? getUserByName(d.username.trim()) : undefined;
      if (!target) throw new Error('ไม่พบผู้เล่นชื่อนี้');
      if (target.id === uid) throw new Error('ท้าดวลตัวเองไม่ได้');
      if (!(online.get(target.id) ?? 0)) throw new Error('ผู้เล่นนี้ออฟไลน์อยู่');
      if (this.busy(uid)) throw new Error('คุณกำลังอยู่ในเกม');
      if (this.busy(target.id)) throw new Error('ผู้เล่นนี้กำลังอยู่ในเกม');
      const mine = [...this.challenges.values()].filter((c) => c.from === uid);
      if (mine.length >= 3) throw new Error('คุณมีคำท้าค้างอยู่มากเกินไป');
      if (mine.some((c) => c.to === target.id)) throw new Error('คุณท้าผู้เล่นนี้ไปแล้ว');
      const tc = TC_BY_ID[d.tc] ?? TIME_CONTROLS[2];
      const c: Challenge = { id: crypto.randomBytes(6).toString('hex'), from: uid, to: target.id, tc, expires: Date.now() + 60_000 };
      this.challenges.set(c.id, c);
      const me = getUser(uid)!;
      this.emitUser(target.id, 'challenge:incoming', { id: c.id, from: this.info(me), tc: tc.id, expires: c.expires });
      ack({ ok: true, id: c.id, to: target.username, expires: c.expires });
    }, true);

    guard('challenge:respond', (d, ack) => {
      const c = this.challenges.get(d.id);
      if (!c || c.to !== uid) throw new Error('คำท้านี้หมดอายุแล้ว');
      this.challenges.delete(c.id);
      if (!d.accept) {
        this.emitUser(c.from, 'challenge:update', { id: c.id, status: 'declined' });
        return ack({ ok: true });
      }
      if (this.busy(uid) || this.busy(c.from)) throw new Error('ผู้เล่นคนใดคนหนึ่งกำลังอยู่ในเกม');
      if (!(online.get(c.from) ?? 0)) throw new Error('ผู้ท้าออฟไลน์ไปแล้ว');
      this.emitUser(c.from, 'challenge:update', { id: c.id, status: 'accepted' });
      ack({ ok: true });
      this.startGame('friendly', c.tc, c.from, uid);
    });

    guard('challenge:cancel', (d, ack) => {
      const c = this.challenges.get(d.id);
      if (c && c.from === uid) {
        this.challenges.delete(c.id);
        this.emitUser(c.to, 'challenge:update', { id: c.id, status: 'cancelled' });
      }
      ack({ ok: true });
    });

    guard('room:create', (d, ack) => {
      if (this.busy(uid)) throw new Error('คุณกำลังอยู่ในเกม');
      for (const [code, r] of this.rooms) if (r.host === uid) this.rooms.delete(code);
      let code = '';
      do { code = Array.from(crypto.randomBytes(6), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join(''); } while (this.rooms.has(code));
      const tc = TC_BY_ID[d.tc] ?? TIME_CONTROLS[2];
      this.rooms.set(code, { code, host: uid, tc, expires: Date.now() + 15 * 60_000 });
      ack({ ok: true, code, tc: tc.id });
    }, true);

    guard('room:join', (d, ack) => {
      const code = typeof d.code === 'string' ? d.code.trim().toUpperCase() : '';
      const r = this.rooms.get(code);
      if (!r) throw new Error('ไม่พบห้องนี้ หรือห้องหมดอายุแล้ว');
      if (r.host === uid) throw new Error('นี่คือห้องของคุณเอง รอเพื่อนเข้าร่วม');
      if (this.busy(uid) || this.busy(r.host)) throw new Error('ผู้เล่นคนใดคนหนึ่งกำลังอยู่ในเกม');
      if (!(online.get(r.host) ?? 0)) throw new Error('เจ้าของห้องออฟไลน์ไปแล้ว');
      this.rooms.delete(code);
      ack({ ok: true });
      this.startGame('friendly', r.tc, r.host, uid);
    }, true);

    guard('room:close', (_d, ack) => {
      for (const [code, r] of this.rooms) if (r.host === uid) this.rooms.delete(code);
      ack({ ok: true });
    });

    const gameOf = (d: any): Game => {
      const g = this.games.get(d.gameId);
      if (!g || g.colorOf(uid) === null) throw new Error('ไม่พบเกม');
      return g;
    };

    guard('game:move', (d, ack) => {
      const g = gameOf(d);
      const ev = g.move(uid, d.from, d.to, d.promotion);
      this.io.to(`game:${g.id}`).emit('game:move', { gameId: g.id, ...ev, serverTime: Date.now(), drawOffer: g.drawOffer });
      ack({ ok: true });
    });

    guard('game:resign', (d, ack) => { gameOf(d).resign(uid); ack({ ok: true }); });

    guard('game:draw', (d, ack) => {
      const g = gameOf(d);
      if (d.action === 'offer') {
        const r = g.offerDraw(uid);
        if (r === 'offered') this.io.to(`game:${g.id}`).emit('game:draw', { gameId: g.id, by: g.colorOf(uid) });
      } else {
        g.respondDraw(uid, d.action === 'accept');
        if (d.action !== 'accept') this.io.to(`game:${g.id}`).emit('game:draw', { gameId: g.id, by: null });
      }
      ack({ ok: true });
    }, true);

    guard('game:sync', (d, ack) => {
      const g = gameOf(d);
      ack({ ok: true, game: { ...g.snapshot(), you: g.colorOf(uid) } });
    });

    guard('presence:query', (d, ack) => {
      const u = typeof d.username === 'string' ? getUserByName(d.username.trim()) : undefined;
      if (!u) throw new Error('ไม่พบผู้เล่นชื่อนี้');
      ack({ ok: true, username: u.username, online: (online.get(u.id) ?? 0) > 0, inGame: this.busy(u.id) });
    });

    s.on('disconnect', () => {
      const n = (online.get(uid) ?? 1) - 1;
      if (n <= 0) {
        online.delete(uid);
        this.leaveQueue(uid);
        for (const [code, r] of this.rooms) if (r.host === uid) this.rooms.delete(code);
        for (const c of this.challenges.values()) if (c.from === uid || c.to === uid) {
          this.challenges.delete(c.id);
          this.emitUser(c.from === uid ? c.to : c.from, 'challenge:update', { id: c.id, status: 'cancelled' });
        }
        const gid = this.activeGameOf.get(uid);
        if (gid) {
          this.io.to(`game:${gid}`).emit('game:presence', { userId: uid, online: false, abandonAt: Date.now() + ABANDON_MS });
          this.abandonTimers.set(uid, setTimeout(() => {
            this.abandonTimers.delete(uid);
            const g = this.games.get(gid);
            if (!g || g.ended || (online.get(uid) ?? 0) > 0) return;
            const c = g.colorOf(uid)!;
            if (g.moves.length < 2) g.finish('aborted', 'abandon');
            else g.finish(c === 'w' ? '0-1' : '1-0', 'abandon');
          }, ABANDON_MS));
        }
      } else online.set(uid, n);
      this.io.emit('online:count', this.onlineCount());
    });
  }

  onlineCount() { return online.size; }

  leaveQueue(uid: number) {
    const before = this.queue.length;
    this.queue = this.queue.filter((e) => e.userId !== uid);
    if (before !== this.queue.length) this.emitUser(uid, 'queue:status', { searching: false });
  }

  /** Pair queued players with the same mode/time control. Ranked widens the rating window over time. */
  matchmake() {
    const now = Date.now();
    const used = new Set<number>();
    const sorted = [...this.queue].sort((a, b) => a.since - b.since);
    for (const a of sorted) {
      if (used.has(a.userId)) continue;
      const window = (e: QueueEntry) => 100 + 25 * ((now - e.since) / 1000);
      let best: QueueEntry | null = null;
      for (const b of sorted) {
        if (b === a || used.has(b.userId) || b.mode !== a.mode || b.tc.id !== a.tc.id) continue;
        const diff = Math.abs(a.rating - b.rating);
        if (a.mode === 'ranked' && diff > Math.min(window(a), window(b), 700)) continue;
        if (!best || diff < Math.abs(a.rating - best.rating)) best = b;
      }
      if (best) {
        used.add(a.userId); used.add(best.userId);
        this.leaveQueue(a.userId); this.leaveQueue(best.userId);
        this.startGame(a.mode, a.tc, a.userId, best.userId);
      }
    }
  }

  private expire() {
    const now = Date.now();
    for (const c of this.challenges.values()) if (c.expires < now) {
      this.challenges.delete(c.id);
      this.emitUser(c.from, 'challenge:update', { id: c.id, status: 'expired' });
      this.emitUser(c.to, 'challenge:update', { id: c.id, status: 'expired' });
    }
    for (const [code, r] of this.rooms) if (r.expires < now) this.rooms.delete(code);
  }

  startGame(mode: Mode, tc: TimeControl, a: number, b: number): Game {
    const ua = getUser(a)!, ub = getUser(b)!;
    const aWhite = crypto.randomInt(2) === 0;
    const [w, bl] = aWhite ? [ua, ub] : [ub, ua];
    const g = new Game(mode, tc, this.info(w), this.info(bl), (game) => this.onEnd(game));
    this.games.set(g.id, g);
    this.activeGameOf.set(w.id, g.id);
    this.activeGameOf.set(bl.id, g.id);
    for (const uid of [w.id, bl.id]) {
      this.leaveQueue(uid);
      for (const [code, r] of this.rooms) if (r.host === uid) this.rooms.delete(code);
    }
    recordStart(g);
    for (const uid of [w.id, bl.id]) {
      this.io.in(`user:${uid}`).socketsJoin(`game:${g.id}`);
      this.emitUser(uid, 'game:start', { ...g.snapshot(), you: g.colorOf(uid) as Color });
    }
    return g;
  }

  private onEnd(g: Game) {
    let outcomes = null;
    try { outcomes = finalize(g); } catch (e) { console.error('finalize failed', e); }
    this.io.to(`game:${g.id}`).emit('game:end', {
      gameId: g.id, result: g.result, reason: g.reason, outcomes, clocks: g.clocks, fen: g.chess.fen(),
    });
    for (const p of [g.white, g.black]) {
      if (this.activeGameOf.get(p.id) === g.id) this.activeGameOf.delete(p.id);
      const t = this.abandonTimers.get(p.id);
      if (t) { clearTimeout(t); this.abandonTimers.delete(p.id); }
    }
    this.io.in(`game:${g.id}`).socketsLeave(`game:${g.id}`);
    setTimeout(() => this.games.delete(g.id), 60_000).unref();
  }
}
