import { db, type UserRow } from './db.ts';
import { ownedSkins, parseLoadout } from './economy.ts';
import { rankOf, levelFromXp } from '../../shared/progression.ts';
import { COLLECTIONS, skinsOf, SKIN_BY_ID } from '../../shared/catalog.ts';

export const online = new Map<number, number>(); // userId -> socket count

export function achievementsOf(u: UserRow, owned: Set<string>): string[] {
  const a: string[] = [];
  if (u.wins >= 1) a.push('first_win');
  if (u.wins >= 10) a.push('ten_wins');
  if (u.games >= 50) a.push('fifty_games');
  if (COLLECTIONS.some((c) => !c.starter && skinsOf(c.id).every((s) => owned.has(s.id)))) a.push('collector');
  if (u.ranked_games >= 5 && u.peak_rating >= 1200) a.push('gold_rank');
  return a;
}

function favoriteCollection(loadout: Record<string, string>): string {
  const count = new Map<string, number>();
  for (const id of Object.values(loadout)) {
    const c = SKIN_BY_ID[id]?.collectionId;
    if (c) count.set(c, (count.get(c) ?? 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'arcane';
}

export function publicProfile(u: UserRow) {
  const owned = ownedSkins(u.id);
  const loadout = parseLoadout(u);
  const rank = rankOf(u.rating, u.ranked_games);
  return {
    id: u.id,
    username: u.username,
    avatar: u.avatar,
    rating: u.rating,
    peakRating: u.peak_rating,
    rank: rank.id,
    rankedGames: u.ranked_games,
    games: u.games, wins: u.wins, losses: u.losses, draws: u.draws,
    winRate: u.games ? Math.round((u.wins / u.games) * 100) : 0,
    winStreak: u.win_streak,
    level: levelFromXp(u.xp),
    loadout,
    boardTheme: u.board_theme,
    favoriteCollection: favoriteCollection(loadout),
    achievements: achievementsOf(u, owned),
    online: (online.get(u.id) ?? 0) > 0,
    createdAt: u.created_at,
  };
}

export function privateProfile(u: UserRow) {
  return {
    ...publicProfile(u),
    email: u.email,
    coins: u.coins,
    gems: u.gems,
    xp: u.xp,
    owned: [...ownedSkins(u.id)],
    lastLoginDay: u.last_login_day,
    loginStreak: u.login_streak,
  };
}

export function matchHistory(userId: number, limit = 20) {
  return db.prepare(`
    SELECT m.id, m.mode, m.time_control, m.result, m.reason, m.started_at, m.ended_at,
      m.white_id, m.black_id, m.white_delta, m.black_delta,
      w.username AS white_name, b.username AS black_name
    FROM matches m JOIN users w ON w.id = m.white_id JOIN users b ON b.id = m.black_id
    WHERE (m.white_id = ? OR m.black_id = ?) AND m.result IS NOT NULL
    ORDER BY m.started_at DESC LIMIT ?`).all(userId, userId, limit);
}

export function leaderboard(limit = 50) {
  const rows = db.prepare(`SELECT * FROM users WHERE ranked_games >= 1 ORDER BY rating DESC, wins DESC LIMIT ?`).all(limit) as unknown as UserRow[];
  return rows.map((u, i) => ({
    place: i + 1, id: u.id, username: u.username, avatar: u.avatar, rating: u.rating,
    rank: rankOf(u.rating, u.ranked_games).id, wins: u.wins, games: u.games,
    online: (online.get(u.id) ?? 0) > 0,
  }));
}
