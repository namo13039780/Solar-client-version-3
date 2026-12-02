// Ranks, Elo, missions and time controls — shared rules (server is authoritative).

export interface RankDef { id: string; nameTh: string; min: number; color: string }

export const RANKS: RankDef[] = [
  { id: 'beginner', nameTh: 'มือใหม่', min: -Infinity, color: '#9fb4c7' },
  { id: 'bronze', nameTh: 'บรอนซ์', min: 800, color: '#c27a4a' },
  { id: 'silver', nameTh: 'ซิลเวอร์', min: 1000, color: '#c9d3dd' },
  { id: 'gold', nameTh: 'โกลด์', min: 1200, color: '#ffcf4a' },
  { id: 'platinum', nameTh: 'แพลทินัม', min: 1400, color: '#5ee0c8' },
  { id: 'diamond', nameTh: 'ไดมอนด์', min: 1600, color: '#6ab8ff' },
  { id: 'master', nameTh: 'มาสเตอร์', min: 1800, color: '#c06bff' },
  { id: 'grandmaster', nameTh: 'แกรนด์มาสเตอร์', min: 2000, color: '#ff4f7b' },
];

/** Players stay "Beginner" until they finish placement games. */
export const PLACEMENT_GAMES = 5;
export const START_RATING = 1000;

export function rankOf(rating: number, rankedGames: number): RankDef {
  if (rankedGames < PLACEMENT_GAMES) return RANKS[0];
  let r = RANKS[1];
  for (const k of RANKS.slice(1)) if (rating >= k.min) r = k;
  return r;
}

/** Standard Elo; K is higher during placement for faster convergence. */
export function eloDelta(rating: number, opp: number, score: 0 | 0.5 | 1, games: number): number {
  const k = games < PLACEMENT_GAMES ? 40 : rating >= 2000 ? 16 : 24;
  const expected = 1 / (1 + Math.pow(10, (opp - rating) / 400));
  return Math.round(k * (score - expected));
}

export interface TimeControl { id: string; base: number; inc: number; nameTh: string }
export const TIME_CONTROLS: TimeControl[] = [
  { id: '3+2', base: 180, inc: 2, nameTh: 'บลิตซ์ 3+2' },
  { id: '5+0', base: 300, inc: 0, nameTh: 'บลิตซ์ 5 นาที' },
  { id: '10+0', base: 600, inc: 0, nameTh: 'แรพิด 10 นาที' },
  { id: '15+10', base: 900, inc: 10, nameTh: 'แรพิด 15+10' },
];
export const TC_BY_ID = Object.fromEntries(TIME_CONTROLS.map((t) => [t.id, t]));

export type MissionEvent = 'play' | 'win' | 'capture' | 'winStreak' | 'friendly';
export interface MissionDef { id: string; th: string; event: MissionEvent; target: number; coins: number; xp: number; gems?: number }

export const DAILY_MISSIONS: MissionDef[] = [
  { id: 'play3', th: 'เล่นให้ครบ 3 เกม', event: 'play', target: 3, coins: 120, xp: 60 },
  { id: 'win1', th: 'ชนะ 1 เกม', event: 'win', target: 1, coins: 100, xp: 50 },
  { id: 'cap10', th: 'จับกินหมาก 10 ตัว', event: 'capture', target: 10, coins: 80, xp: 40 },
  { id: 'streak3', th: 'ชนะติดต่อกัน 3 เกม', event: 'winStreak', target: 3, coins: 250, xp: 120, gems: 10 },
  { id: 'friend1', th: 'เล่นกับเพื่อน 1 เกม (ท้าดวล / ห้องส่วนตัว)', event: 'friendly', target: 1, coins: 100, xp: 50 },
];

export const REWARDS = {
  win: 60, draw: 30, loss: 15, rankedBonus: 20,
  dailyLogin: 100, dailyLoginStreakBonus: 20, // +20 per streak day, capped
  dailyLoginStreakCap: 7,
};

export function levelFromXp(xp: number): { level: number; into: number; need: number } {
  let level = 1, need = 100, rest = xp;
  while (rest >= need) { rest -= need; level++; need = 100 + (level - 1) * 40; }
  return { level, into: rest, need };
}

export interface AchievementDef { id: string; th: string; descTh: string }
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_win', th: 'ชัยชนะแรก', descTh: 'ชนะเกมออนไลน์ครั้งแรก' },
  { id: 'ten_wins', th: 'นักรบผู้ตื่นรู้', descTh: 'ชนะครบ 10 เกม' },
  { id: 'fifty_games', th: 'ผู้ไม่ยอมแพ้', descTh: 'เล่นครบ 50 เกม' },
  { id: 'collector', th: 'นักสะสม', descTh: 'มีสกินครบ 1 ชุดเซ็ต (ไม่นับชุดเริ่มต้น)' },
  { id: 'gold_rank', th: 'ทองคำบริสุทธิ์', descTh: 'ไต่แรงก์ถึงโกลด์' },
];

export const SEASON = { id: 'S1', nameTh: 'ซีซัน 1: การตื่นรู้ของมังกร', endsAt: '2027-03-01T00:00:00Z' };
export const SEASON_REWARDS: { rank: string; th: string }[] = [
  { rank: 'bronze', th: '300 เหรียญ' },
  { rank: 'silver', th: '600 เหรียญ' },
  { rank: 'gold', th: '1,000 เหรียญ + 20 เพชร' },
  { rank: 'platinum', th: '1,500 เหรียญ + 40 เพชร' },
  { rank: 'diamond', th: '2,500 เหรียญ + 80 เพชร' },
  { rank: 'master', th: '4,000 เหรียญ + 150 เพชร' },
  { rank: 'grandmaster', th: '6,000 เหรียญ + 250 เพชร' },
];
