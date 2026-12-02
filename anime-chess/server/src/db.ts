import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

const file = process.env.DB_FILE ?? path.resolve(process.cwd(), 'anime-chess.db');
export const db = new DatabaseSync(file);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'arcane_p',
  rating INTEGER NOT NULL DEFAULT 1000,
  peak_rating INTEGER NOT NULL DEFAULT 1000,
  ranked_games INTEGER NOT NULL DEFAULT 0,
  games INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  win_streak INTEGER NOT NULL DEFAULT 0,
  captures INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 500 CHECK (coins >= 0),
  gems INTEGER NOT NULL DEFAULT 20 CHECK (gems >= 0),
  xp INTEGER NOT NULL DEFAULT 0,
  loadout TEXT NOT NULL,
  board_theme TEXT NOT NULL DEFAULT 'classic',
  last_login_day TEXT,
  login_streak INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS owned_skins (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skin_id TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, skin_id)
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  ref TEXT,
  idem_key TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, idem_key, currency)
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  white_id INTEGER NOT NULL REFERENCES users(id),
  black_id INTEGER NOT NULL REFERENCES users(id),
  mode TEXT NOT NULL,
  time_control TEXT NOT NULL,
  result TEXT,
  reason TEXT,
  pgn TEXT,
  white_delta INTEGER NOT NULL DEFAULT 0,
  black_delta INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS matches_white ON matches(white_id, started_at);
CREATE INDEX IF NOT EXISTS matches_black ON matches(black_id, started_at);

CREATE TABLE IF NOT EXISTS mission_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, mission_id)
);

CREATE TABLE IF NOT EXISTS season_payouts (
  season_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rank TEXT NOT NULL,
  paid_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, user_id)
);
`);

/** Run fn atomically. node:sqlite is synchronous, so no other JS runs in between. */
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export interface UserRow {
  id: number; username: string; email: string; pass_hash: string; avatar: string;
  rating: number; peak_rating: number; ranked_games: number; games: number; wins: number; losses: number; draws: number;
  win_streak: number; captures: number; coins: number; gems: number; xp: number; loadout: string; board_theme: string;
  last_login_day: string | null; login_streak: number; created_at: number;
}

export function getUser(id: number): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}
export function getUserByName(name: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(name) as UserRow | undefined;
}

/** Bangkok calendar day; daily missions and login rewards reset at local midnight. */
export function today(now = Date.now()): string {
  return new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
}
