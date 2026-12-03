import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { useStore, type GameStart, type PlayerInfo } from '../store.tsx';
import { connectSocket, emit } from '../api.ts';
import { t, reasonText } from '../i18n/index.ts';
import { Btn, Modal, Portrait, RankBadge, fmtClock } from '../ui/kit.tsx';
import { BoardScene, type MoveAnim, type Side } from '../three/BoardScene.ts';
import { SFX, startMusic } from '../audio/sfx.ts';
import { botMove } from '../game/bot.ts';
import { SKIN_BY_ID, DEFAULT_LOADOUT, ROLES, COLLECTIONS, type Loadout, type Role } from '../../../shared/catalog.ts';

const BOARD_THEME_OF: Record<string, string> = Object.fromEntries(COLLECTIONS.map((c) => [c.id, c.boardTheme]));

interface Outcome { ratingDelta: number; newRating: number; coins: number; xp: number }
interface EndInfo { result: string; reason: string; outcomes?: Record<Side, Outcome> | null }

const PIECE_GLYPH: Record<string, string> = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const START_COUNT: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };

function capturedBy(fen: string, side: Side): string[] {
  // pieces of the *other* colour that are missing from the board
  const other = side === 'w' ? 'b' : 'w';
  const count: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  for (const row of new Chess(fen).board()) for (const c of row) if (c && c.color === other && c.type !== 'k') count[c.type]++;
  const out: string[] = [];
  for (const k of ['q', 'r', 'b', 'n', 'p']) for (let i = count[k]; i < START_COUNT[k]; i++) out.push(k);
  return out;
}

const setLoadout = (c: string) => Object.fromEntries(ROLES.map((r) => [r, `${c}_${r}`])) as Loadout;
const makeBot = (avoid: string): PlayerInfo => {
  const c = avoid === 'frost' ? 'shadow' : 'frost';
  return { id: -1, username: 'บอทฝึกซ้อม', rating: 0, rank: 'beginner', avatar: `${c}_p`, boardTheme: c, loadout: setLoadout(c) };
};

export function GameScreen({ practice }: { practice?: boolean }) {
  const store = useStore();
  const { user, settings, toast, go, refreshUser, connected } = store;

  const initial: GameStart = useMemo(() => practice ? {
    id: 'practice', mode: 'practice', tc: { id: '∞', base: 0, inc: 0, nameTh: 'ฝึกซ้อม' },
    white: user
      ? { id: user.id, username: user.username, rating: user.rating, rank: user.rank, avatar: user.avatar, loadout: user.loadout ?? DEFAULT_LOADOUT, boardTheme: user.boardTheme }
      : { id: 0, username: 'ผู้เล่น (ออฟไลน์)', rating: 0, rank: 'beginner', avatar: `${store.guestSet}_q`, loadout: setLoadout(store.guestSet), boardTheme: BOARD_THEME_OF[store.guestSet] ?? 'classic' },
    black: makeBot(user ? (SKIN_BY_ID[user.loadout.k]?.collectionId ?? 'arcane') : store.guestSet), fen: new Chess().fen(), moves: [], clocks: { w: 0, b: 0 }, clocksRunning: false, turn: 'w', drawOffer: null,
    ended: false, result: null, reason: null, serverTime: Date.now(), you: 'w',
  } : store.activeGame!, [practice, store.activeGame, user, store.guestSet]);

  const g = initial;
  const you = g.you;
  const opp: Side = you === 'w' ? 'b' : 'w';
  const me = you === 'w' ? g.white : g.black;
  const them = you === 'w' ? g.black : g.white;

  const chess = useRef(new Chess(g.fen));
  const sceneEl = useRef<HTMLDivElement>(null);
  const scene = useRef<BoardScene | null>(null);
  const [fen, setFen] = useState(g.fen);
  const [moves, setMoves] = useState(g.moves.map((m) => m.san));
  const [selected, setSelected] = useState<string | null>(null);
  const [lastMove, setLastMove] = useState<[string, string] | null>(g.moves.length ? [g.moves.at(-1)!.from, g.moves.at(-1)!.to] : null);
  const [clocks, setClocks] = useState({ ...g.clocks, at: Date.now(), running: g.clocksRunning });
  const [drawOffer, setDrawOffer] = useState<Side | null>(g.drawOffer);
  const [end, setEnd] = useState<EndInfo | null>(g.ended ? { result: g.result!, reason: g.reason! } : null);
  const [showEnd, setShowEnd] = useState(false);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [oppAway, setOppAway] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [pending, setPending] = useState(false);
  const gameId = g.id;
  const leave = () => { if (store.guest) store.setGuest(false); else go({ name: 'menu' }); };

  // 3D scene lifecycle
  useEffect(() => {
    const s = new BoardScene(sceneEl.current!, settings);
    scene.current = s;
    if (import.meta.env.DEV) (window as unknown as { __board: BoardScene }).__board = s;
    s.setTheme(me.boardTheme);
    s.setOrientation(settings.autoFlip ? you : 'w', false);
    s.load(g.fen, { w: g.white.loadout, b: g.black.loadout });
    startMusic('battle');
    return () => { s.dispose(); scene.current = null; startMusic('menu'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);
  useEffect(() => { scene.current?.updateSettings(settings); }, [settings]);

  // reconnect / resume: the server re-sent the full state
  useEffect(() => {
    if (practice || !store.activeGame || store.activeGame.id !== gameId || !store.activeGame.resumed) return;
    const s = store.activeGame;
    chess.current.load(s.fen);
    setFen(s.fen); setMoves(s.moves.map((m) => m.san)); setDrawOffer(s.drawOffer);
    setClocks({ ...s.clocks, at: Date.now(), running: s.clocksRunning });
    if (s.ended) setEnd({ result: s.result!, reason: s.reason! });
    scene.current?.sync(s.fen);
  }, [store.activeGame, gameId, practice]);

  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(i); }, []);

  const turn = chess.current.turn() as Side;
  const myTurn = !end && turn === you;

  const applyMove = useCallback((ev: MoveAnim & { fen: string; san: string; clocks?: { w: number; b: number }; ply?: number }) => {
    try {
      chess.current.move({ from: ev.from, to: ev.to, promotion: ev.promotion });
    } catch { /* fall through to fen */ }
    if (chess.current.fen() !== ev.fen) chess.current.load(ev.fen);
    setFen(ev.fen);
    setMoves((m) => [...m, ev.san]);
    setLastMove([ev.from, ev.to]);
    setSelected(null);
    if (ev.clocks) setClocks({ ...ev.clocks, at: Date.now(), running: (ev.ply ?? 0) >= 2 });
    void scene.current?.playMove(ev).then(() => scene.current?.sync(ev.fen));
  }, []);

  const finish = useCallback((info: EndInfo) => {
    setEnd(info);
    setClocks((c) => ({ ...c, running: false }));
    const winner: Side | null = info.result === '1-0' ? 'w' : info.result === '0-1' ? 'b' : null;
    const matedKing = info.reason === 'checkmate' ? (() => {
      const c = new Chess(chess.current.fen());
      for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color !== winner) return p.square;
      return null;
    })() : null;
    void scene.current?.celebrate(winner, matedKing).then(() => {
      if (info.result === 'aborted') SFX.draw();
      else if (!winner) SFX.draw();
      else if (winner === you) SFX.victory(); else SFX.defeat();
      setShowEnd(true);
    });
    if (!practice) void refreshUser();
  }, [you, practice, refreshUser]);

  // online events
  useEffect(() => {
    if (practice) return;
    const s = connectSocket();
    const onMove = (ev: any) => { if (ev.gameId !== gameId) return; applyMove(ev); setDrawOffer(ev.drawOffer ?? null); setPending(false); };
    const onEnd = (ev: any) => { if (ev.gameId !== gameId) return; finish(ev); store.setActiveGame({ ...g, ended: true, result: ev.result, reason: ev.reason }); };
    const onDraw = (ev: any) => {
      if (ev.gameId !== gameId) return;
      setDrawOffer(ev.by);
      if (ev.by === opp) SFX.notify();
      if (ev.by === null) toast('ข้อเสนอเสมอถูกปฏิเสธ');
    };
    const onPresence = (ev: any) => { if (ev.userId === them.id) setOppAway(ev.online ? null : ev.abandonAt); };
    s.on('game:move', onMove); s.on('game:end', onEnd); s.on('game:draw', onDraw); s.on('game:presence', onPresence);
    return () => { s.off('game:move', onMove); s.off('game:end', onEnd); s.off('game:draw', onDraw); s.off('game:presence', onPresence); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, practice]);

  // practice bot
  useEffect(() => {
    if (!practice || end || turn !== 'b') return;
    const id = setTimeout(() => {
      const mv = botMove(chess.current.fen(), 2);
      localMove(mv.from, mv.to, mv.promotion);
    }, 500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fen, practice, end]);

  function localMove(from: string, to: string, promotion?: string) {
    const c = new Chess(chess.current.fen());
    const mv = c.move({ from, to, promotion });
    const color = mv.color as Side;
    const lo = color === 'w' ? g.white.loadout : g.black.loadout;
    const olo = color === 'w' ? g.black.loadout : g.white.loadout;
    const ev = {
      from: mv.from, to: mv.to, color, piece: mv.piece, captured: mv.captured, promotion: mv.promotion, san: mv.san, fen: c.fen(), check: c.inCheck(),
      capturedSquare: mv.captured ? (mv.flags.includes('e') ? mv.to[0] + mv.from[1] : mv.to) : undefined,
      rookFrom: mv.flags.includes('k') ? 'h' + mv.to[1] : mv.flags.includes('q') ? 'a' + mv.to[1] : undefined,
      rookTo: mv.flags.includes('k') ? 'f' + mv.to[1] : mv.flags.includes('q') ? 'd' + mv.to[1] : undefined,
      fx: { attacker: lo[mv.piece as Role], victim: mv.captured ? olo[mv.captured as Role] : undefined },
    };
    applyMove(ev);
    if (c.isGameOver()) {
      const reason = c.isCheckmate() ? 'checkmate' : c.isStalemate() ? 'stalemate' : c.isInsufficientMaterial() ? 'insufficient' : c.isThreefoldRepetition() ? 'repetition' : 'fiftyMove';
      finish({ result: c.isCheckmate() ? (color === 'w' ? '1-0' : '0-1') : '1/2-1/2', reason });
    }
  }

  const sendMove = useCallback(async (from: string, to: string, promotion?: string) => {
    setSelected(null);
    if (practice) return localMove(from, to, promotion);
    setPending(true);
    try { await emit('game:move', { gameId, from, to, promotion }); }
    catch (e) { setPending(false); toast((e as Error).message, 'error'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, practice]);

  // board input
  const legalFrom = useCallback((sq: string) => chess.current.moves({ square: sq as Square, verbose: true }), []);
  useEffect(() => {
    if (!scene.current) return;
    scene.current.onSquare = (sq, alt) => {
      if (!myTurn || pending) return;
      const cands = [sq, alt].filter(Boolean) as string[];
      // 1) a legal destination wins (even if a character stands visually in front of it)
      if (selected) {
        const legal = legalFrom(selected);
        for (const c of cands) {
          const mv = legal.find((m) => m.to === c);
          if (mv) {
            if (mv.promotion) return setPromo({ from: selected, to: c });
            return void sendMove(selected, c);
          }
        }
      }
      // 2) otherwise select one of my pieces: the square under the pointer first, then the character hit
      for (const c of cands) {
        const piece = chess.current.get(c as Square);
        if (piece && piece.color === you) { SFX.select(); setSelected(c === selected ? null : c); return; }
      }
      setSelected(null);
    };
  }, [myTurn, selected, you, pending, legalFrom, sendMove]);

  // highlights
  useEffect(() => {
    const legal = selected ? legalFrom(selected) : [];
    let check: string | null = null;
    if (chess.current.inCheck()) {
      for (const row of chess.current.board()) for (const p of row) if (p && p.type === 'k' && p.color === chess.current.turn()) check = p.square;
    }
    scene.current?.setHighlights({
      selected, lastMove, check,
      legal: legal.filter((m) => !m.captured).map((m) => m.to),
      captures: legal.filter((m) => m.captured).map((m) => m.to),
    });
  }, [selected, lastMove, fen, legalFrom]);

  // clocks
  const clockOf = (side: Side) => {
    if (practice) return null;
    const base = clocks[side];
    return clocks.running && !end && turn === side ? base - (now - clocks.at) : base;
  };
  const myClock = clockOf(you);
  useEffect(() => { if (myClock !== null && myTurn && myClock < 10_000 && myClock > 0 && Math.floor(myClock / 1000) !== Math.floor((myClock + 200) / 1000)) SFX.lowTime(); }, [myClock, myTurn]);

  async function action(ev: string, data: object) {
    try { await emit(ev, { gameId, ...data }); } catch (e) { toast((e as Error).message, 'error'); }
  }

  const resultTitle = !end ? '' : end.result === 'aborted' ? t('aborted') : end.result === '1/2-1/2' ? t('draw')
    : (end.result === '1-0') === (you === 'w') ? t('victory') : t('defeat');
  const outcome = end?.outcomes?.[you];

  const playerCard = (p: PlayerInfo, side: Side, clock: number | null, mine: boolean) => (
    <div className={`pcard ${turn === side && !end ? 'active' : ''} ${mine ? 'mine' : ''}`}>
      <Portrait skin={p.avatar} size={46} />
      <div className="pinfo">
        <b>{p.username}{mine && <em> ({t('you')})</em>}</b>
        <div className="psub">{p.id > 0 && p.rating > 0 ? <><RankBadge rank={p.rank} small /> {p.rating}</> : <span className="muted">{t('practiceNote')}</span>}</div>
        <div className="caps">{capturedBy(fen, side).map((c, i) => <span key={i}>{PIECE_GLYPH[c]}</span>)}</div>
      </div>
      {clock !== null && <div className={`clock ${clock < 20_000 ? 'low' : ''} ${turn === side && clocks.running && !end ? 'run' : ''}`}>{fmtClock(clock)}</div>}
    </div>
  );

  const promoSkins: Role[] = ['q', 'r', 'b', 'n'];

  return (
    <div className="game">
      <div className="board3d" ref={sceneEl} />
      <div className="hud-top">
        <button className="back" onClick={leave}>‹ {t('toMenu')}</button>
        <span className="mode-chip">{practice ? t('practice') : `${g.mode === 'ranked' ? t('ranked') : g.mode === 'casual' ? t('casual') : t('challengeFriend')} • ${g.tc.id}`}</span>
        {!practice && !connected && <span className="mode-chip warn">{t('reconnecting')}</span>}
      </div>
      <div className="hud-opp">{playerCard(them, opp, clockOf(opp), false)}</div>
      <div className="hud-me">{playerCard(me, you, myClock, true)}</div>

      <aside className="hud-side">
        <div className="turn-ind">{end ? resultTitle : myTurn ? `✦ ${t('yourTurn')}` : t('theirTurn')}{!end && chess.current.inCheck() && <b className="check-tag"> {t('check')}</b>}</div>
        {!end && moves.length < 2 && !practice && <p className="muted small">{t('firstMove')}</p>}
        <div className="movelist" aria-label={t('moves')}>
          {Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => (
            <div key={i} className="mv"><span>{i + 1}.</span><b>{moves[i * 2]}</b><b>{moves[i * 2 + 1] ?? ''}</b></div>
          ))}
        </div>
        {oppAway && !end && <div className="banner warn">{t('opponentLeft')} {Math.max(0, Math.ceil((oppAway - now) / 1000))}s</div>}
        {drawOffer === opp && !end && (
          <div className="draw-offer">
            <p>{t('opponentOffersDraw')}</p>
            <div className="row"><Btn onClick={() => action('game:draw', { action: 'accept' })}>{t('acceptDraw')}</Btn><Btn variant="ghost" onClick={() => action('game:draw', { action: 'decline' })}>{t('declineDraw')}</Btn></div>
          </div>
        )}
        {!end && (
          <div className="game-actions">
            {!practice && <Btn variant="ghost" disabled={drawOffer === you || moves.length < 2} onClick={() => action('game:draw', { action: 'offer' })}>{drawOffer === you ? t('drawOffered') : `½ ${t('offerDraw')}`}</Btn>}
            <Btn variant="danger" onClick={() => setConfirmResign(true)}>⚑ {moves.length < 2 && !practice ? t('abort') : t('resign')}</Btn>
          </div>
        )}
        {end && !showEnd && <Btn onClick={() => setShowEnd(true)}>{resultTitle}</Btn>}
      </aside>

      {promo && (
        <Modal title={t('promoteTo')} onClose={() => setPromo(null)}>
          <div className="promo">
            {promoSkins.map((r) => (
              <button key={r} onClick={() => { const p = promo; setPromo(null); void sendMove(p.from, p.to, r); }}>
                <Portrait skin={me.loadout[r]} size={72} />
                <span>{PIECE_GLYPH[r]} {SKIN_BY_ID[me.loadout[r]]?.nameTh}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {confirmResign && (
        <Modal title={t('confirmResign')} onClose={() => setConfirmResign(false)}>
          <div className="row center">
            <Btn variant="danger" onClick={() => {
              setConfirmResign(false);
              if (practice) finish({ result: you === 'w' ? '0-1' : '1-0', reason: 'resign' });
              else void action('game:resign', {});
            }}>{t('resign')}</Btn>
            <Btn variant="ghost" onClick={() => setConfirmResign(false)}>{t('cancel')}</Btn>
          </div>
        </Modal>
      )}

      {end && showEnd && (
        <Modal onClose={() => setShowEnd(false)}>
          <div className={`result ${resultTitle === t('victory') ? 'win' : resultTitle === t('defeat') ? 'lose' : ''}`}>
            <h2>{resultTitle}</h2>
            <p>{reasonText(end.reason)}</p>
            {outcome && (
              <div className="rewards">
                {g.mode === 'ranked' && <div><small>{t('ratingChange')}</small><b className={outcome.ratingDelta >= 0 ? 'up' : 'down'}>{outcome.ratingDelta >= 0 ? '+' : ''}{outcome.ratingDelta}</b><small>→ {outcome.newRating}</small></div>}
                <div><small>{t('coinsEarned')}</small><b>+{outcome.coins}</b></div>
                <div><small>{t('xpEarned')}</small><b>+{outcome.xp}</b></div>
              </div>
            )}
            {outcome && outcome.coins === 0 && <p className="muted small">{t('noRewardShort')}</p>}
            {practice && <p className="muted small">{t('practiceNote')}</p>}
            <div className="row center">
              <Btn variant="gold" onClick={() => { store.setActiveGame(null); if (practice) leave(); else go({ name: 'play', tab: 'quick' }); }}>{practice ? t('toMenu') : t('playAgain')}</Btn>
              {!practice && <Btn variant="ghost" onClick={() => { store.setActiveGame(null); go({ name: 'menu' }); }}>{t('toMenu')}</Btn>}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
