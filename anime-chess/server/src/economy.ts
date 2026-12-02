// Wallet, shop, loadout, missions. Every balance change goes through credit()
// inside a DB transaction, with a CHECK(coins>=0) constraint as the last line of defence.

import { db, tx, getUser, today, type UserRow } from './db.ts';
import { HttpError } from './security.ts';
import {
  SKIN_BY_ID, COLLECTION_BY_ID, ROLES, skinsOf, setPrice, isPurchasable, STARTER_SKINS, BOARD_THEMES,
  type Loadout, type Role,
} from '../../shared/catalog.ts';
import { DAILY_MISSIONS, REWARDS, type MissionEvent } from '../../shared/progression.ts';

export type Currency = 'coins' | 'gems';

/** Change a balance and record it. Throws if the balance would go negative or idemKey was already used. */
export function credit(userId: number, currency: Currency, amount: number, kind: string, ref: string | null, idemKey: string | null) {
  if (!Number.isInteger(amount) || amount === 0) return;
  if (idemKey) {
    const dup = db.prepare('SELECT 1 FROM transactions WHERE user_id = ? AND idem_key = ? AND currency = ?').get(userId, idemKey, currency);
    if (dup) throw new HttpError(409, 'รายการนี้ถูกดำเนินการไปแล้ว', 'DUPLICATE');
  }
  const u = getUser(userId)!;
  const after = u[currency] + amount;
  if (after < 0) throw new HttpError(400, currency === 'coins' ? 'เหรียญไม่เพียงพอ' : 'เพชรไม่เพียงพอ', 'INSUFFICIENT');
  db.prepare(`UPDATE users SET ${currency} = ? WHERE id = ?`).run(after, userId);
  db.prepare('INSERT INTO transactions (user_id, kind, currency, amount, balance_after, ref, idem_key, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(userId, kind, currency, amount, after, ref, idemKey, Date.now());
}

export function ownedSkins(userId: number): Set<string> {
  const rows = db.prepare('SELECT skin_id FROM owned_skins WHERE user_id = ?').all(userId) as { skin_id: string }[];
  return new Set([...STARTER_SKINS, ...rows.map((r) => r.skin_id)]);
}

function grantSkin(userId: number, skinId: string) {
  db.prepare('INSERT OR IGNORE INTO owned_skins (user_id, skin_id, acquired_at) VALUES (?,?,?)').run(userId, skinId, Date.now());
}

const IDEM_RE = /^[A-Za-z0-9_-]{8,64}$/;
function checkIdem(k: unknown): string {
  if (typeof k !== 'string' || !IDEM_RE.test(k)) throw new HttpError(400, 'คำขอไม่ถูกต้อง');
  return k;
}

export function buySkin(userId: number, skinId: unknown, currency: unknown, idemKey: unknown) {
  const key = checkIdem(idemKey);
  const skin = typeof skinId === 'string' ? SKIN_BY_ID[skinId] : undefined;
  if (!skin) throw new HttpError(404, 'ไม่พบสกินนี้');
  const col = COLLECTION_BY_ID[skin.collectionId];
  if (!isPurchasable(col)) throw new HttpError(400, 'สกินนี้ไม่ได้วางขายแล้ว');
  const cur: Currency = currency === 'gems' ? 'gems' : 'coins';
  const price = skin.price[cur];
  if (price == null) throw new HttpError(400, cur === 'gems' ? 'สกินนี้ซื้อด้วยเพชรไม่ได้' : 'สกินนี้ซื้อด้วยเหรียญไม่ได้');
  return tx(() => {
    if (ownedSkins(userId).has(skin.id)) throw new HttpError(409, 'คุณมีสกินนี้อยู่แล้ว', 'OWNED');
    credit(userId, cur, -price, 'buy_skin', skin.id, key);
    grantSkin(userId, skin.id);
    return { skinId: skin.id };
  });
}

export function buySet(userId: number, collectionId: unknown, idemKey: unknown) {
  const key = checkIdem(idemKey);
  const col = typeof collectionId === 'string' ? COLLECTION_BY_ID[collectionId] : undefined;
  if (!col) throw new HttpError(404, 'ไม่พบชุดเซ็ตนี้');
  if (!isPurchasable(col)) throw new HttpError(400, 'ชุดนี้ไม่ได้วางขายแล้ว');
  return tx(() => {
    const owned = ownedSkins(userId);
    const missing = skinsOf(col.id).filter((s) => !owned.has(s.id));
    if (missing.length === 0) throw new HttpError(409, 'คุณมีครบทั้งชุดแล้ว', 'OWNED');
    const price = setPrice(col.id, owned);
    if (price.coins) credit(userId, 'coins', -price.coins, 'buy_set', col.id, key);
    if (price.gems) credit(userId, 'gems', -price.gems, 'buy_set', col.id, key);
    for (const s of missing) grantSkin(userId, s.id);
    return { granted: missing.map((s) => s.id) };
  });
}

export function parseLoadout(u: UserRow): Loadout {
  return JSON.parse(u.loadout) as Loadout;
}

export function equip(userId: number, body: { skins?: unknown; boardTheme?: unknown; avatar?: unknown }) {
  const u = getUser(userId)!;
  const owned = ownedSkins(userId);
  const loadout = parseLoadout(u);
  if (body.skins && typeof body.skins === 'object') {
    for (const [role, id] of Object.entries(body.skins as Record<string, unknown>)) {
      if (!ROLES.includes(role as Role)) throw new HttpError(400, 'ตำแหน่งหมากไม่ถูกต้อง');
      const skin = typeof id === 'string' ? SKIN_BY_ID[id] : undefined;
      if (!skin || skin.role !== role) throw new HttpError(400, 'สกินไม่ตรงกับตำแหน่งหมาก');
      if (!owned.has(skin.id)) throw new HttpError(403, 'คุณยังไม่มีสกินนี้');
      loadout[role as Role] = skin.id;
    }
  }
  let theme = u.board_theme;
  if (body.boardTheme !== undefined) {
    const t = typeof body.boardTheme === 'string' ? BOARD_THEMES[body.boardTheme] : undefined;
    if (!t) throw new HttpError(400, 'ไม่พบธีมกระดาน');
    if (t.requires && !skinsOf(t.requires).every((s) => owned.has(s.id))) throw new HttpError(403, 'ต้องสะสมชุดเซ็ตให้ครบก่อนจึงจะใช้กระดานนี้ได้');
    theme = body.boardTheme as string;
  }
  let avatar = u.avatar;
  if (body.avatar !== undefined) {
    if (typeof body.avatar !== 'string' || !owned.has(body.avatar)) throw new HttpError(400, 'ใช้รูปโปรไฟล์นี้ไม่ได้');
    avatar = body.avatar;
  }
  db.prepare('UPDATE users SET loadout = ?, board_theme = ?, avatar = ? WHERE id = ?').run(JSON.stringify(loadout), theme, avatar, userId);
}

/** Daily login reward, once per Bangkok day. Streak grows by consecutive days. */
export function claimDailyLogin(userId: number) {
  return tx(() => {
    const u = getUser(userId)!;
    const d = today();
    if (u.last_login_day === d) throw new HttpError(409, 'รับรางวัลเข้าสู่ระบบวันนี้ไปแล้ว', 'CLAIMED');
    const yesterday = today(Date.now() - 86400_000);
    const streak = u.last_login_day === yesterday ? u.login_streak + 1 : 1;
    const amount = REWARDS.dailyLogin + REWARDS.dailyLoginStreakBonus * (Math.min(streak, REWARDS.dailyLoginStreakCap) - 1);
    db.prepare('UPDATE users SET last_login_day = ?, login_streak = ? WHERE id = ?').run(d, streak, userId);
    credit(userId, 'coins', amount, 'daily_login', d, `login-${d}`);
    return { amount, streak };
  });
}

export function missionsFor(userId: number) {
  const d = today();
  const rows = db.prepare('SELECT mission_id, progress, claimed FROM mission_progress WHERE user_id = ? AND day = ?').all(userId, d) as
    { mission_id: string; progress: number; claimed: number }[];
  const map = new Map(rows.map((r) => [r.mission_id, r]));
  return DAILY_MISSIONS.map((m) => {
    const r = map.get(m.id);
    return { ...m, progress: Math.min(r?.progress ?? 0, m.target), claimed: !!r?.claimed, day: d };
  });
}

/** Called only by the server game engine after an authoritative result. */
export function bumpMission(userId: number, event: MissionEvent, value: number, mode: 'set' | 'add' = 'add') {
  const d = today();
  for (const m of DAILY_MISSIONS.filter((x) => x.event === event)) {
    db.prepare('INSERT OR IGNORE INTO mission_progress (user_id, day, mission_id) VALUES (?,?,?)').run(userId, d, m.id);
    if (mode === 'add') db.prepare('UPDATE mission_progress SET progress = progress + ? WHERE user_id=? AND day=? AND mission_id=?').run(value, userId, d, m.id);
    else db.prepare('UPDATE mission_progress SET progress = MAX(progress, ?) WHERE user_id=? AND day=? AND mission_id=?').run(value, userId, d, m.id);
  }
}

export function claimMission(userId: number, missionId: unknown) {
  const m = DAILY_MISSIONS.find((x) => x.id === missionId);
  if (!m) throw new HttpError(404, 'ไม่พบภารกิจ');
  const d = today();
  return tx(() => {
    const r = db.prepare('SELECT progress, claimed FROM mission_progress WHERE user_id=? AND day=? AND mission_id=?').get(userId, d, m.id) as
      { progress: number; claimed: number } | undefined;
    if (!r || r.progress < m.target) throw new HttpError(400, 'ภารกิจยังไม่สำเร็จ');
    if (r.claimed) throw new HttpError(409, 'รับรางวัลไปแล้ว', 'CLAIMED');
    db.prepare('UPDATE mission_progress SET claimed = 1 WHERE user_id=? AND day=? AND mission_id=?').run(userId, d, m.id);
    credit(userId, 'coins', m.coins, 'mission', m.id, `mission-${d}-${m.id}`);
    if (m.gems) credit(userId, 'gems', m.gems, 'mission', m.id, `mission-${d}-${m.id}`);
    db.prepare('UPDATE users SET xp = xp + ? WHERE id = ?').run(m.xp, userId);
    return { coins: m.coins, gems: m.gems ?? 0, xp: m.xp };
  });
}

export function transactions(userId: number) {
  return db.prepare('SELECT id, kind, currency, amount, balance_after, ref, created_at FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 50').all(userId);
}
