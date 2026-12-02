// Server-authoritative chess game: rules via chess.js, clocks, draw offers, resign.
import { Chess, type Move } from 'chess.js';
import crypto from 'node:crypto';
import type { Loadout } from '../../../shared/catalog.ts';
import type { TimeControl } from '../../../shared/progression.ts';

export type Mode = 'ranked' | 'casual' | 'friendly';
export type Color = 'w' | 'b';
export type Result = '1-0' | '0-1' | '1/2-1/2' | 'aborted';

export interface PlayerInfo {
  id: number; username: string; rating: number; rank: string; avatar: string; loadout: Loadout; boardTheme: string;
}

export interface MoveEvent {
  ply: number; san: string; from: string; to: string; color: Color; piece: string;
  captured?: string; capturedSquare?: string; promotion?: string; flags: string;
  rookFrom?: string; rookTo?: string;
  fen: string; clocks: { w: number; b: number };
  check: boolean;
  /** Cosmetic info: which skins are involved. Purely visual. */
  fx?: { attacker: string; victim?: string };
}

const FIRST_MOVE_MS = Number(process.env.FIRST_MOVE_MS ?? 40_000);

export class Game {
  readonly id = crypto.randomBytes(9).toString('base64url');
  readonly chess = new Chess();
  readonly startedAt = Date.now();
  clocks: { w: number; b: number };
  private turnStart = Date.now();
  moves: MoveEvent[] = [];
  drawOffer: Color | null = null;
  ended = false;
  result: Result | null = null;
  reason: string | null = null;
  captures = { w: 0, b: 0 };
  private timer: NodeJS.Timeout | null = null;

  constructor(
    readonly mode: Mode,
    readonly tc: TimeControl,
    readonly white: PlayerInfo,
    readonly black: PlayerInfo,
    private readonly onEnd: (g: Game) => void,
  ) {
    this.clocks = { w: tc.base * 1000, b: tc.base * 1000 };
    this.schedule();
  }

  colorOf(userId: number): Color | null {
    if (userId === this.white.id) return 'w';
    if (userId === this.black.id) return 'b';
    return null;
  }
  player(c: Color) { return c === 'w' ? this.white : this.black; }
  get turn(): Color { return this.chess.turn(); }

  /** Remaining time for each side right now. */
  liveClocks(now = Date.now()) {
    const c = { ...this.clocks };
    if (!this.ended && this.moves.length >= 2) c[this.turn] = Math.max(0, c[this.turn] - (now - this.turnStart));
    return c;
  }

  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    if (this.ended) return;
    // Before both sides made their first move, clocks don't run; instead a first-move window aborts the game.
    const ms = this.moves.length < 2 ? FIRST_MOVE_MS : this.liveClocks()[this.turn];
    this.timer = setTimeout(() => this.checkTime(), ms + 50);
  }

  checkTime() {
    if (this.ended) return;
    const now = Date.now();
    if (this.moves.length < 2) {
      if (now - this.turnStart >= FIRST_MOVE_MS) this.finish('aborted', 'firstMoveTimeout');
      else this.schedule();
      return;
    }
    const left = this.liveClocks(now)[this.turn];
    if (left > 0) return this.schedule();
    this.clocks[this.turn] = 0;
    const winner: Color = this.turn === 'w' ? 'b' : 'w';
    // FIDE: if the side with time left cannot possibly mate, it's a draw.
    if (!this.canMate(winner)) this.finish('1/2-1/2', 'timeoutVsInsufficient');
    else this.finish(winner === 'w' ? '1-0' : '0-1', 'timeout');
  }

  private canMate(c: Color): boolean {
    const pieces = this.chess.board().flat().filter((p) => p && p.color === c).map((p) => p!.type);
    if (pieces.some((t) => t === 'q' || t === 'r' || t === 'p')) return true;
    const minors = pieces.filter((t) => t === 'b' || t === 'n').length;
    return minors >= 2;
  }

  move(userId: number, from: unknown, to: unknown, promotion: unknown): MoveEvent {
    if (this.ended) throw new Error('เกมจบแล้ว');
    const color = this.colorOf(userId);
    if (!color) throw new Error('คุณไม่ได้อยู่ในเกมนี้');
    if (color !== this.turn) throw new Error('ยังไม่ถึงตาของคุณ');
    const sq = /^[a-h][1-8]$/;
    if (typeof from !== 'string' || typeof to !== 'string' || !sq.test(from) || !sq.test(to)) throw new Error('ตาเดินไม่ถูกต้อง');
    const promo = typeof promotion === 'string' && ['q', 'r', 'b', 'n'].includes(promotion) ? promotion : undefined;

    const now = Date.now();
    if (this.moves.length >= 2) {
      const left = this.clocks[color] - (now - this.turnStart);
      if (left <= 0) { this.checkTime(); throw new Error('หมดเวลา'); }
    }

    let mv: Move;
    try {
      mv = this.chess.move({ from, to, promotion: promo });
    } catch {
      throw new Error('ตาเดินผิดกติกา');
    }

    if (this.moves.length >= 2) {
      this.clocks[color] = this.clocks[color] - (now - this.turnStart) + this.tc.inc * 1000;
    }
    this.turnStart = now;
    if (this.drawOffer && this.drawOffer !== color) this.drawOffer = null; // moving declines a pending offer

    const loadout = this.player(color).loadout;
    const oppLoadout = this.player(color === 'w' ? 'b' : 'w').loadout;
    const ev: MoveEvent = {
      ply: this.moves.length + 1, san: mv.san, from: mv.from, to: mv.to, color, piece: mv.piece, flags: mv.flags,
      fen: this.chess.fen(), clocks: { ...this.clocks }, check: this.chess.inCheck(),
      fx: { attacker: loadout[mv.piece as keyof Loadout] },
    };
    if (mv.captured) {
      ev.captured = mv.captured;
      ev.capturedSquare = mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to;
      ev.fx!.victim = oppLoadout[mv.captured as keyof Loadout];
      this.captures[color]++;
    }
    if (mv.promotion) ev.promotion = mv.promotion;
    if (mv.flags.includes('k') || mv.flags.includes('q')) {
      const rank = color === 'w' ? '1' : '8';
      ev.rookFrom = (mv.flags.includes('k') ? 'h' : 'a') + rank;
      ev.rookTo = (mv.flags.includes('k') ? 'f' : 'd') + rank;
    }
    this.moves.push(ev);

    if (this.chess.isCheckmate()) this.finish(color === 'w' ? '1-0' : '0-1', 'checkmate');
    else if (this.chess.isStalemate()) this.finish('1/2-1/2', 'stalemate');
    else if (this.chess.isInsufficientMaterial()) this.finish('1/2-1/2', 'insufficient');
    else if (this.chess.isThreefoldRepetition()) this.finish('1/2-1/2', 'repetition');
    else if (this.chess.isDraw()) this.finish('1/2-1/2', 'fiftyMove');
    else this.schedule();
    return ev;
  }

  resign(userId: number) {
    const c = this.colorOf(userId);
    if (!c || this.ended) throw new Error('ไม่สามารถยอมแพ้ได้');
    if (this.moves.length < 2) this.finish('aborted', 'abortedByPlayer');
    else this.finish(c === 'w' ? '0-1' : '1-0', 'resign');
  }

  offerDraw(userId: number) {
    const c = this.colorOf(userId);
    if (!c || this.ended) throw new Error('ไม่สามารถขอเสมอได้');
    if (this.moves.length < 2) throw new Error('ต้องเดินอย่างน้อยคนละ 1 ตาก่อนขอเสมอ');
    if (this.drawOffer === c) throw new Error('คุณขอเสมอไปแล้ว');
    if (this.drawOffer && this.drawOffer !== c) { this.finish('1/2-1/2', 'agreement'); return 'accepted' as const; }
    this.drawOffer = c;
    return 'offered' as const;
  }

  respondDraw(userId: number, accept: boolean) {
    const c = this.colorOf(userId);
    if (!c || this.ended || !this.drawOffer || this.drawOffer === c) throw new Error('ไม่มีคำขอเสมอ');
    if (accept) this.finish('1/2-1/2', 'agreement');
    else this.drawOffer = null;
  }

  finish(result: Result, reason: string) {
    if (this.ended) return;
    if (this.moves.length >= 2) this.clocks = this.liveClocks();
    this.ended = true;
    this.result = result;
    this.reason = reason;
    if (this.timer) clearTimeout(this.timer);
    // Deferred so that the final move event is broadcast before the result.
    queueMicrotask(() => this.onEnd(this));
  }

  pgn(): string {
    this.chess.setHeader('Event', `Anime Chess ${this.mode}`);
    this.chess.setHeader('White', this.white.username);
    this.chess.setHeader('Black', this.black.username);
    if (this.result && this.result !== 'aborted') this.chess.setHeader('Result', this.result);
    return this.chess.pgn();
  }

  snapshot() {
    return {
      id: this.id, mode: this.mode, tc: this.tc,
      white: this.white, black: this.black,
      fen: this.chess.fen(), moves: this.moves.map((m) => ({ san: m.san, from: m.from, to: m.to, color: m.color })),
      clocks: this.liveClocks(), clocksRunning: !this.ended && this.moves.length >= 2,
      turn: this.turn, drawOffer: this.drawOffer,
      ended: this.ended, result: this.result, reason: this.reason, serverTime: Date.now(),
    };
  }
}
