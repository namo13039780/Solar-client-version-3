import { useEffect, useState } from 'react';
import { useStore } from '../store.tsx';
import { api } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Header, Panel, Portrait, RankBadge, Spinner } from '../ui/kit.tsx';
import { SEASON, SEASON_REWARDS } from '../../../shared/progression.ts';

interface Row { place: number; id: number; username: string; avatar: string; rating: number; rank: string; wins: number; games: number; online: boolean }

export function LeaderboardScreen() {
  const { go, user } = useStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => { api<Row[]>('/leaderboard').then(setRows).catch(() => setRows([])); }, []);
  const days = Math.max(0, Math.ceil((Date.parse(SEASON.endsAt) - Date.now()) / 86400_000));
  return (
    <div className="screen leaderboard">
      <Header title={t('leaderboard')} />
      <Panel className="season">
        <h3>{SEASON.nameTh}</h3>
        <p className="muted">{t('seasonEnds')} {new Date(SEASON.endsAt).toLocaleDateString('th-TH')} ({days} {t('days')})</p>
        <h4>{t('seasonRewards')}</h4>
        <div className="season-rewards">{SEASON_REWARDS.map((r) => <div key={r.rank}><RankBadge rank={r.rank} small /><small>{r.th}</small></div>)}</div>
      </Panel>
      <Panel>
        {!rows ? <Spinner /> : rows.length === 0 ? <p className="muted center">{t('emptyBoard')}</p> : (
          <table className="lb">
            <thead><tr><th>{t('place')}</th><th>{t('player')}</th><th>{t('rank')}</th><th>{t('rating')}</th><th>{t('wins')}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`${r.place <= 3 ? `top${r.place}` : ''} ${r.id === user?.id ? 'me' : ''}`} onClick={() => go({ name: 'profile', username: r.username })}>
                  <td>{r.place <= 3 ? ['🥇', '🥈', '🥉'][r.place - 1] : r.place}</td>
                  <td className="lb-name"><Portrait skin={r.avatar} size={32} /> {r.username} {r.online && <span className="dot on" />}</td>
                  <td><RankBadge rank={r.rank} small /></td>
                  <td><b>{r.rating}</b></td>
                  <td>{r.wins}/{r.games}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
