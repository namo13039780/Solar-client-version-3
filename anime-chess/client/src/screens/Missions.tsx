import { useCallback, useEffect, useState } from 'react';
import { useStore, type Profile } from '../store.tsx';
import { api } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Btn, Header, Panel, Coin, Spinner } from '../ui/kit.tsx';
import { REWARDS } from '../../../shared/progression.ts';
import { SFX } from '../audio/sfx.ts';

interface Mission { id: string; th: string; target: number; coins: number; xp: number; gems?: number; progress: number; claimed: boolean; day: string }

export function MissionsScreen() {
  const { user, setUser, toast } = useStore();
  const [ms, setMs] = useState<Mission[] | null>(null);
  const load = useCallback(() => api<Mission[]>('/me/missions').then(setMs).catch(() => setMs([])), []);
  useEffect(() => { void load(); }, [load]);
  if (!user) return null;
  const day = ms?.[0]?.day;
  const loginDone = !!day && user.lastLoginDay === day;
  const streak = loginDone ? user.loginStreak ?? 1 : (user.loginStreak ?? 0) + 1;
  const nextReward = REWARDS.dailyLogin + REWARDS.dailyLoginStreakBonus * (Math.min(streak, REWARDS.dailyLoginStreakCap) - 1);

  const claim = async (path: string, body: object) => {
    try {
      const r = await api<{ user: Profile; amount?: number; coins?: number }>(path, body);
      setUser(r.user); SFX.coins();
      toast(`${t('rewardReceived')} +${r.amount ?? r.coins} ${t('coins')}`, 'success');
      void load();
    } catch (e) { toast((e as Error).message, 'error'); }
  };

  return (
    <div className="screen missions">
      <Header title={t('missions')} />
      <Panel className="login-reward">
        <div>
          <h3>{t('dailyLogin')}</h3>
          <p className="muted">{t('streak')} {loginDone ? user.loginStreak : Math.max(0, (user.loginStreak ?? 0))} {t('days')} • +{REWARDS.dailyLoginStreakBonus}/{t('days')} (สูงสุด {REWARDS.dailyLoginStreakCap} {t('days')})</p>
        </div>
        {loginDone ? <span className="tag-on">{t('claimed')}</span> : <Btn variant="gold" onClick={() => claim('/me/daily-login', {})}>{t('claimLogin')} <Coin n={nextReward} /></Btn>}
      </Panel>
      <Panel title={t('dailyMissions')}>
        <p className="muted small">{t('resetsAt')}</p>
        {!ms ? <Spinner /> : ms.map((m) => (
          <div key={m.id} className={`mission ${m.claimed ? 'done' : ''}`}>
            <div className="m-info">
              <b>{m.th}</b>
              <div className="bar"><i style={{ width: `${(m.progress / m.target) * 100}%` }} /></div>
              <small>{m.progress}/{m.target} • <Coin n={m.coins} /> {m.gems ? <Coin n={m.gems} kind="gems" /> : null} +{m.xp} XP</small>
            </div>
            {m.claimed ? <span className="tag-on">{t('claimed')}</span>
              : <Btn variant={m.progress >= m.target ? 'gold' : 'ghost'} disabled={m.progress < m.target} onClick={() => claim('/me/missions/claim', { missionId: m.id })}>{t('claim')}</Btn>}
          </div>
        ))}
      </Panel>
    </div>
  );
}
