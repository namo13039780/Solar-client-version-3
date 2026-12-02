import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, type PlayerInfo } from '../src/game/Game.ts';
import { DEFAULT_LOADOUT } from '../../shared/catalog.ts';
import { TC_BY_ID, eloDelta, rankOf } from '../../shared/progression.ts';

const P = (id: number): PlayerInfo => ({ id, username: 'p' + id, rating: 1000, rank: 'silver', avatar: 'arcane_p', loadout: { ...DEFAULT_LOADOUT }, boardTheme: 'classic' });
const mk = (tc = '5+0', onEnd: (g: Game) => void = () => {}) => new Game('casual', TC_BY_ID[tc], P(1), P(2), onEnd);
const play = (g: Game, moves: string[]) => moves.map((m, i) => g.move(i % 2 === 0 ? 1 : 2, m.slice(0, 2), m.slice(2, 4), m[4]));

test('castling reports rook movement', () => {
  const g = mk();
  const ev = play(g, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'e1g1']).at(-1)!;
  assert.equal(ev.san, 'O-O');
  assert.equal(ev.rookFrom, 'h1');
  assert.equal(ev.rookTo, 'f1');
  g.finish('aborted', 'test');
});

test('en passant captures the pawn on the correct square', () => {
  const g = mk();
  const ev = play(g, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']).at(-1)!;
  assert.equal(ev.captured, 'p');
  assert.equal(ev.capturedSquare, 'd5');
  assert.ok(ev.flags.includes('e'));
  g.finish('aborted', 'test');
});

test('promotion with chosen piece; illegal promotion rejected', () => {
  const g = mk();
  play(g, ['h2h4', 'g7g5', 'h4g5', 'h7h6', 'g5h6', 'f8g7', 'h6h7', 'a7a6']);
  const ev = g.move(1, 'h7', 'g8', 'n');
  assert.equal(ev.promotion, 'n');
  assert.equal(ev.captured, 'n');
  assert.throws(() => g.move(1, 'a2', 'a3', undefined), /ยังไม่ถึงตา/);
  g.finish('aborted', 'test');
});

test('stalemate ends in a draw', async () => {
  let ended: Game | null = null;
  const g = mk('5+0', (x: Game) => { ended = x; });
  g.chess.load('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1');
  g.moves.push({} as any, {} as any); // pretend opening moves done
  g.move(1, 'f1', 'f7', undefined);
  assert.equal(g.result, '1/2-1/2');
  assert.equal(g.reason, 'stalemate');
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(ended);
});

test('clock flag: timeout win, increment applied', async () => {
  const g = new Game('casual', { id: 't', base: 1, inc: 0, nameTh: '' }, P(1), P(2), () => {});
  play(g, ['e2e4', 'e7e5']);
  await new Promise((r) => setTimeout(r, 1200));
  assert.equal(g.ended, true);
  assert.equal(g.result, '0-1');
  assert.equal(g.reason, 'timeout');

  const h = mk('3+2');
  play(h, ['e2e4', 'e7e5', 'g1f3']);
  assert.ok(h.clocks.w > 180_000, 'increment added');
  h.finish('aborted', 'test');
});

test('draw offer / accept, resign before 2 plies aborts', () => {
  const g = mk();
  assert.throws(() => g.offerDraw(1));
  g.resign(1);
  assert.equal(g.result, 'aborted');
  const h = mk();
  play(h, ['e2e4', 'e7e5']);
  assert.equal(h.offerDraw(1), 'offered');
  h.respondDraw(2, true);
  assert.equal(h.reason, 'agreement');
});

test('elo & ranks', () => {
  assert.equal(eloDelta(1000, 1000, 1, 10), 12);
  assert.equal(eloDelta(1000, 1000, 0, 0), -20);
  assert.equal(rankOf(1500, 2).id, 'beginner');
  assert.equal(rankOf(1500, 10).id, 'platinum');
  assert.equal(rankOf(2100, 10).id, 'grandmaster');
  assert.equal(rankOf(500, 10).id, 'bronze');
});
