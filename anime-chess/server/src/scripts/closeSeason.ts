// Pays season rewards once per player based on rank. Run after the season ends:
//   npm run season:close --workspace server
import { db, tx, type UserRow } from '../db.ts';
import { credit } from '../economy.ts';
import { rankOf, SEASON } from '../../../shared/progression.ts';

const PAY: Record<string, { coins: number; gems: number }> = {
  bronze: { coins: 300, gems: 0 }, silver: { coins: 600, gems: 0 }, gold: { coins: 1000, gems: 20 },
  platinum: { coins: 1500, gems: 40 }, diamond: { coins: 2500, gems: 80 }, master: { coins: 4000, gems: 150 },
  grandmaster: { coins: 6000, gems: 250 },
};

if (Date.now() < Date.parse(SEASON.endsAt) && !process.argv.includes('--force')) {
  console.error(`Season ${SEASON.id} ends ${SEASON.endsAt}. Use --force to pay early.`);
  process.exit(1);
}
const users = db.prepare('SELECT * FROM users WHERE ranked_games > 0').all() as unknown as UserRow[];
let paid = 0;
for (const u of users) {
  const rank = rankOf(u.rating, u.ranked_games).id;
  const p = PAY[rank];
  if (!p) continue;
  tx(() => {
    if (db.prepare('SELECT 1 FROM season_payouts WHERE season_id=? AND user_id=?').get(SEASON.id, u.id)) return;
    db.prepare('INSERT INTO season_payouts (season_id, user_id, rank, paid_at) VALUES (?,?,?,?)').run(SEASON.id, u.id, rank, Date.now());
    credit(u.id, 'coins', p.coins, 'season', SEASON.id, `season-${SEASON.id}`);
    if (p.gems) credit(u.id, 'gems', p.gems, 'season', SEASON.id, `season-${SEASON.id}`);
    paid++;
  });
}
console.log(`Paid ${paid} players for ${SEASON.id}`);
