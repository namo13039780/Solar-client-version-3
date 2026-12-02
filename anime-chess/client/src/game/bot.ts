// Offline practice bot: small alpha-beta search with material + piece-square evaluation.
// Clearly labelled as a bot in the UI; never used in online play.
import { Chess, type Move } from 'chess.js';

const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const CENTER = [0, 1, 2, 3, 3, 2, 1, 0];

function evaluate(c: Chess): number {
  if (c.isCheckmate()) return c.turn() === 'w' ? -100000 : 100000;
  if (c.isDraw()) return 0;
  let s = 0;
  const b = c.board();
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r][f];
    if (!p) continue;
    let v = VAL[p.type];
    if (p.type === 'n' || p.type === 'b') v += (CENTER[r] + CENTER[f]) * 6;
    if (p.type === 'p') v += (p.color === 'w' ? 6 - r : r - 1) * 8 + (CENTER[f] > 1 ? 6 : 0);
    s += p.color === 'w' ? v : -v;
  }
  return s;
}

function order(moves: Move[]) {
  return moves.sort((a, b) => (b.captured ? VAL[b.captured] - VAL[b.piece] / 10 : 0) - (a.captured ? VAL[a.captured] - VAL[a.piece] / 10 : 0));
}

function search(c: Chess, depth: number, alpha: number, beta: number): number {
  if (depth === 0 || c.isGameOver()) return evaluate(c);
  const max = c.turn() === 'w';
  for (const m of order(c.moves({ verbose: true }))) {
    c.move(m);
    const v = search(c, depth - 1, alpha, beta);
    c.undo();
    if (max) alpha = Math.max(alpha, v); else beta = Math.min(beta, v);
    if (beta <= alpha) break;
  }
  return max ? alpha : beta;
}

export function botMove(fen: string, level: 1 | 2 | 3 = 2): Move {
  const c = new Chess(fen);
  const moves = order(c.moves({ verbose: true }));
  const max = c.turn() === 'w';
  let best = moves[0], bestV = max ? -Infinity : Infinity;
  for (const m of moves) {
    c.move(m);
    const v = search(c, level - 1, -Infinity, Infinity) + (Math.random() - 0.5) * 30;
    c.undo();
    if (max ? v > bestV : v < bestV) { bestV = v; best = m; }
  }
  return best;
}
