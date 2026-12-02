// Persists authoritative game results: ratings, stats, rewards, missions, history.
import { db, tx, getUser, today } from '../db.ts';
import { credit, bumpMission } from '../economy.ts';
import { eloDelta, REWARDS } from '../../../shared/progression.ts';
import type { Game, Color } from './Game.ts';

/** Games shorter than this many plies give no coins/XP (prevents instant-resign farming). */
const MIN_PLIES_FOR_REWARD = 10;
/** Max rewarded games per player per day. */
const DAILY_REWARD_CAP = 20;

export function recordStart(g: Game) {
  db.prepare('INSERT INTO matches (id, white_id, black_id, mode, time_control, started_at) VALUES (?,?,?,?,?,?)')
    .run(g.id, g.white.id, g.black.id, g.mode, g.tc.id, g.startedAt);
}

export interface SideOutcome { ratingDelta: number; newRating: number; coins: number; xp: number }

export function finalize(g: Game): { w: SideOutcome; b: SideOutcome } | null {
  return tx(() => {
    const now = Date.now();
    if (g.result === 'aborted') {
      db.prepare('UPDATE matches SET result=?, reason=?, ended_at=? WHERE id=?').run('aborted', g.reason, now, g.id);
      return null;
    }
    const score: Record<Color, 0 | 0.5 | 1> = g.result === '1-0' ? { w: 1, b: 0 } : g.result === '0-1' ? { w: 0, b: 1 } : { w: 0.5, b: 0.5 };
    const wu = getUser(g.white.id)!, bu = getUser(g.black.id)!;
    const out = {} as Record<Color, SideOutcome>;
    const ranked = g.mode === 'ranked';
    const d = today();

    for (const c of ['w', 'b'] as Color[]) {
      const me = c === 'w' ? wu : bu, opp = c === 'w' ? bu : wu;
      const s = score[c];
      const delta = ranked ? eloDelta(me.rating, opp.rating, s, me.ranked_games) : 0;
      const newRating = Math.max(100, me.rating + delta);
      const win = s === 1, loss = s === 0;
      const streak = win ? me.win_streak + 1 : s === 0.5 ? me.win_streak : 0;
      const caps = g.captures[c];

      db.prepare(`UPDATE users SET rating=?, peak_rating=MAX(peak_rating, ?), ranked_games=ranked_games+?, games=games+1,
        wins=wins+?, losses=losses+?, draws=draws+?, win_streak=?, captures=captures+? WHERE id=?`)
        .run(newRating, newRating, ranked ? 1 : 0, win ? 1 : 0, loss ? 1 : 0, s === 0.5 ? 1 : 0, streak, caps, me.id);

      let coins = 0, xp = 0;
      const rewardedToday = (db.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE user_id=? AND kind='match' AND idem_key LIKE ?`)
        .get(me.id, `match-${d}-%`) as { n: number }).n;
      if (g.moves.length >= MIN_PLIES_FOR_REWARD && rewardedToday < DAILY_REWARD_CAP) {
        coins = win ? REWARDS.win + (ranked ? REWARDS.rankedBonus : 0) : s === 0.5 ? REWARDS.draw : REWARDS.loss;
        xp = win ? 40 : s === 0.5 ? 25 : 15;
        credit(me.id, 'coins', coins, 'match', g.id, `match-${d}-${g.id}`);
        db.prepare('UPDATE users SET xp = xp + ? WHERE id = ?').run(xp, me.id);
      }

      bumpMission(me.id, 'play', 1);
      if (win) bumpMission(me.id, 'win', 1);
      if (caps) bumpMission(me.id, 'capture', caps);
      bumpMission(me.id, 'winStreak', streak, 'set');
      if (g.mode === 'friendly') bumpMission(me.id, 'friendly', 1);
      out[c] = { ratingDelta: newRating - me.rating, newRating, coins, xp };
    }

    db.prepare('UPDATE matches SET result=?, reason=?, pgn=?, white_delta=?, black_delta=?, ended_at=? WHERE id=?')
      .run(g.result, g.reason, g.pgn(), out.w.ratingDelta, out.b.ratingDelta, now, g.id);
    return out;
  });
}

/** On boot, any match left without result (server crash) is closed as aborted. */
export function closeOrphanMatches() {
  db.prepare("UPDATE matches SET result='aborted', reason='serverRestart', ended_at=? WHERE result IS NULL").run(Date.now());
}
