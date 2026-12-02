import { useEffect, useState } from 'react';
import { useStore, type Profile } from '../store.tsx';
import { api, setToken } from '../api.ts';
import { t, reasonText } from '../i18n/index.ts';
import { Btn, Header, Panel, Portrait, RankBadge, Coin, Spinner, Modal } from '../ui/kit.tsx';
import { ACHIEVEMENTS } from '../../../shared/progression.ts';
import { COLLECTION_BY_ID, ROLE_TH, SKIN_BY_ID, type Role } from '../../../shared/catalog.ts';

interface HistoryRow { id: string; mode: string; time_control: string; result: string; reason: string; started_at: number; white_id: number; black_id: number; white_name: string; black_name: string; white_delta: number; black_delta: number }
interface Tx { id: number; kind: string; currency: string; amount: number; balance_after: number; ref: string; created_at: number }

export function ProfileScreen({ username }: { username?: string }) {
  const { user, logout, toast, go } = useStore();
  const own = !username || username === user?.username;
  const [p, setP] = useState<(Profile & { history?: HistoryRow[] }) | null>(own ? user : null);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [txs, setTxs] = useState<Tx[] | null>(null);
  const [pw, setPw] = useState<{ current: string; password: string } | null>(null);

  useEffect(() => {
    if (own) {
      setP(user);
      api<HistoryRow[]>('/me/history').then(setHistory).catch(() => setHistory([]));
      api<Tx[]>('/me/transactions').then(setTxs).catch(() => setTxs([]));
    } else {
      api<Profile & { history: HistoryRow[] }>(`/users/${encodeURIComponent(username!)}`).then((r) => { setP(r); setHistory(r.history); }).catch((e) => toast(e.message, 'error'));
    }
  }, [own, username, user, toast]);

  if (!p) return <div className="screen"><Header title={t('profile')} /><Spinner /></div>;
  const fav = COLLECTION_BY_ID[p.favoriteCollection];

  return (
    <div className="screen profile">
      <Header title={t('profile')} />
      <Panel className="prof-head">
        <Portrait skin={p.avatar} size={110} />
        <div className="prof-main">
          <h2>{p.username} {!own && <span className={`dot ${p.online ? 'on' : ''}`} />}</h2>
          <div className="row"><RankBadge rank={p.rank} /> <span>{t('rating')} <b>{p.rating}</b> <small className="muted">({t('peak')} {p.peakRating})</small></span></div>
          {p.rankedGames < 5 && <p className="small muted">{t('placement')} {p.rankedGames}/5</p>}
          <div className="lvbar"><span>{t('level')} {p.level.level}</span><div className="bar"><i style={{ width: `${(p.level.into / p.level.need) * 100}%` }} /></div></div>
          {own && <div className="row"><Coin n={user?.coins} /> <Coin n={user?.gems} kind="gems" /></div>}
        </div>
      </Panel>
      <div className="stats">
        {[[t('games'), p.games], [t('wins'), p.wins], [t('losses'), p.losses], [t('draws'), p.draws], [t('winRate'), `${p.winRate}%`]].map(([k, v]) => (
          <div key={k as string} className="stat"><b>{v}</b><small>{k}</small></div>
        ))}
      </div>
      <div className="two-col">
        <Panel title={t('equippedCosmetics')}>
          <div className="loadout small">
            {(Object.keys(ROLE_TH) as Role[]).map((r) => (
              <div key={r} className="lo-slot"><Portrait skin={p.loadout[r]} size={48} /><small>{SKIN_BY_ID[p.loadout[r]]?.nameTh}</small></div>
            ))}
          </div>
          <p className="small">{t('favoriteCollection')}: <b>{fav?.nameTh}</b></p>
        </Panel>
        <Panel title={t('achievements')}>
          <div className="ach">
            {ACHIEVEMENTS.map((a) => (
              <div key={a.id} className={`ach-item ${p.achievements.includes(a.id) ? 'got' : ''}`}><b>{p.achievements.includes(a.id) ? '🏆' : '🔒'} {a.th}</b><small>{a.descTh}</small></div>
            ))}
          </div>
        </Panel>
      </div>
      <Panel title={t('matchHistory')}>
        {!history ? <Spinner /> : history.length === 0 ? <p className="muted">{t('noHistory')}</p> : (
          <div className="history">
            {history.map((h) => {
              const white = h.white_id === p.id;
              const oppName = white ? h.black_name : h.white_name;
              const res = h.result === 'aborted' ? t('aborted') : h.result === '1/2-1/2' ? t('draw') : (h.result === '1-0') === white ? t('victory') : t('defeat');
              const delta = white ? h.white_delta : h.black_delta;
              return (
                <div key={h.id} className={`hrow ${res === t('victory') ? 'win' : res === t('defeat') ? 'lose' : ''}`}>
                  <b>{res}</b>
                  <span>{t('vs')} <button className="link" onClick={() => go({ name: 'profile', username: oppName })}>{oppName}</button></span>
                  <small>{reasonText(h.reason)}</small>
                  <small>{h.mode === 'ranked' ? t('ranked') : h.mode === 'casual' ? t('casual') : t('challengeFriend')} {h.time_control}</small>
                  {h.mode === 'ranked' && <small className={delta >= 0 ? 'up' : 'down'}>{delta >= 0 ? '+' : ''}{delta}</small>}
                  <small className="muted">{new Date(h.started_at).toLocaleString('th-TH')}</small>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      {own && (
        <Panel title={t('transactions')}>
          {!txs ? <Spinner /> : txs.length === 0 ? <p className="muted">—</p> : (
            <div className="history">
              {txs.map((x) => (
                <div key={x.id} className="hrow">
                  <b>{(t as (k: string) => string)(`tx_${x.kind}`) ?? x.kind}</b>
                  <small>{x.ref && (SKIN_BY_ID[x.ref]?.nameTh ?? COLLECTION_BY_ID[x.ref]?.nameTh ?? '')}</small>
                  <span className={x.amount >= 0 ? 'up' : 'down'}>{x.amount >= 0 ? '+' : ''}{x.amount} {x.currency === 'coins' ? t('coins') : t('gems')}</span>
                  <small className="muted">{new Date(x.created_at).toLocaleString('th-TH')}</small>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
      {own && (
        <div className="row center">
          <Btn variant="ghost" onClick={() => setPw({ current: '', password: '' })}>{t('changePassword')}</Btn>
          <Btn variant="danger" onClick={() => void logout()}>{t('logout')}</Btn>
        </div>
      )}
      {pw && (
        <Modal title={t('changePassword')} onClose={() => setPw(null)}>
          <form className="form" onSubmit={async (e) => {
            e.preventDefault();
            try { const r = await api<{ token: string }>('/auth/change-password', pw); setToken(r.token); toast('เปลี่ยนรหัสผ่านแล้ว อุปกรณ์อื่นถูกออกจากระบบ', 'success'); setPw(null); }
            catch (er) { toast((er as Error).message, 'error'); }
          }}>
            <label>{t('currentPassword')}<input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></label>
            <label>{t('newPassword')}<input type="password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} required minLength={8} /><small>{t('pwHint')}</small></label>
            <Btn type="submit" variant="gold">{t('confirm')}</Btn>
          </form>
        </Modal>
      )}
    </div>
  );
}
