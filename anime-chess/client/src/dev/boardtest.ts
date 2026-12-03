// Dev tool: scripted game on the 3D board (board.html?w=dragon&b=frost&theme=dragon).
import { Chess } from 'chess.js';
import { BoardScene } from '../three/BoardScene.ts';
import { DEFAULT_SETTINGS } from '../settings.ts';
import { ROLES, type Loadout } from '../../../shared/catalog.ts';

const q = new URLSearchParams(location.search);
const lo = (c: string): Loadout => Object.fromEntries(ROLES.map((r) => [r, `${c}_${r}`])) as Loadout;
const scene = new BoardScene(document.getElementById('c')!, { ...DEFAULT_SETTINGS, cinematicCamera: q.get('cine') === '1' });
scene.setTheme(q.get('theme') ?? 'dragon');
// ?fx=<skinId> : play that skin's capture effect in a close-up (effect gallery)
const fxSkin = q.get('fx');
if (fxSkin) {
  const role = fxSkin.split('_')[1] as 'k';
  const w = { ...lo('arcane'), [role]: fxSkin };
  scene.setTheme(q.get('theme') ?? 'paper');
  scene.loadPieces([{ sq: 'd4', color: 'w', role }, { sq: 'd6', color: 'b', role: 'p' }], { w, b: lo('arcane') });
  scene.focusOn('d4', 3.6);
  setTimeout(async () => {
    await scene.playMove({ from: 'd4', to: 'd6', color: 'w', piece: role, captured: 'p', capturedSquare: 'd6' });
    (window as any).done = true;
  }, 400);
  throw new Error('fx mode');
}
const chess = new Chess();
scene.load(chess.fen(), { w: lo(q.get('w') ?? 'dragon'), b: lo(q.get('b') ?? 'frost') });
const moves = (q.get('moves') ?? 'e4 d5 exd5 Qxd5 Nc3 Qa5 Bc4 Nf6 Nf3 Bg4 O-O e6 Bxe6 fxe6').split(' ');
(window as any).scene = scene;
(async () => {
  await new Promise((r) => setTimeout(r, 300));
  for (const san of moves) {
    const mv = chess.move(san);
    await scene.playMove({ from: mv.from, to: mv.to, color: mv.color, piece: mv.piece, captured: mv.captured,
      capturedSquare: mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to, promotion: mv.promotion,
      rookFrom: mv.flags.includes('k') ? 'h' + mv.to[1] : mv.flags.includes('q') ? 'a' + mv.to[1] : undefined,
      rookTo: mv.flags.includes('k') ? 'f' + mv.to[1] : mv.flags.includes('q') ? 'd' + mv.to[1] : undefined,
      check: chess.inCheck() });
    scene.setHighlights({ lastMove: [mv.from, mv.to] });
    (window as any).ply = ((window as any).ply ?? 0) + 1;
  }
  (window as any).done = true;
})();
