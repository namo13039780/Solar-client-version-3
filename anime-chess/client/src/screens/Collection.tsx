import { useState } from 'react';
import { useStore, type Profile } from '../store.tsx';
import { api } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Btn, Header, Panel, Portrait, RarityTag, Modal } from '../ui/kit.tsx';
import { SkinPreview } from '../ui/SkinPreview.tsx';
import { COLLECTIONS, skinsOf, ROLE_TH, BOARD_THEMES, SKIN_BY_ID, type Loadout } from '../../../shared/catalog.ts';

export function CollectionScreen() {
  const { user, setUser, toast, go } = useStore();
  const [view, setView] = useState<string | null>(null);
  if (!user) return null;
  const owned = new Set(user.owned ?? []);

  async function equip(body: object) {
    try {
      const r = await api<{ user: Profile }>('/me/equip', body);
      setUser(r.user);
      toast('บันทึกแล้ว', 'success');
    } catch (e) { toast((e as Error).message, 'error'); }
  }

  return (
    <div className="screen collection">
      <Header title={t('collection')} />
      <Panel title={t('equippedCosmetics')}>
        <div className="loadout">
          {(Object.keys(ROLE_TH) as (keyof Loadout)[]).map((r) => (
            <button key={r} className="lo-slot" onClick={() => setView(user.loadout[r])}>
              <Portrait skin={user.loadout[r]} size={64} />
              <small>{ROLE_TH[r]}</small>
              <b>{SKIN_BY_ID[user.loadout[r]]?.nameTh}</b>
            </button>
          ))}
        </div>
      </Panel>

      {COLLECTIONS.map((c) => {
        const skins = skinsOf(c.id);
        const have = skins.filter((s) => owned.has(s.id)).length;
        const pct = Math.round((have / skins.length) * 100);
        return (
          <Panel key={c.id} className="col-panel">
            <div className="col-head" style={{ '--c1': c.palette[1], '--c2': c.palette[2] } as React.CSSProperties}>
              <div>
                <h3>{c.nameTh} <small>{c.nameEn}</small></h3>
                <p className="muted small">{t('setBonus')}: {c.setBonusTh}</p>
              </div>
              <div className="completion">
                <div className="bar"><i style={{ width: `${pct}%` }} /></div>
                <span>{t('setCompletion')} {pct}%</span>
              </div>
              {have === skins.length
                ? <Btn variant="gold" onClick={() => equip({ skins: Object.fromEntries(skins.map((s) => [s.role, s.id])) })}>{t('equipSet')}</Btn>
                : <Btn variant="ghost" onClick={() => go({ name: 'shop', collection: c.id })}>{t('shop')} →</Btn>}
            </div>
            <div className="skin-row">
              {skins.map((s) => {
                const has = owned.has(s.id);
                const on = user.loadout[s.role] === s.id;
                return (
                  <div key={s.id} className={`skin-card ${has ? '' : 'locked'} ${on ? 'on' : ''}`}>
                    <button className="sc-img" onClick={() => setView(s.id)}><Portrait skin={s.id} kind="full" size={110} /></button>
                    <RarityTag rarity={s.rarity} />
                    <b>{s.nameTh}</b>
                    <small>{ROLE_TH[s.role]}</small>
                    {has ? (on ? <span className="tag-on">{t('equipped')}</span> : <Btn variant="ghost" onClick={() => equip({ skins: { [s.role]: s.id } })}>{t('equip')}</Btn>)
                      : <span className="tag-lock">🔒 {t('locked')}</span>}
                  </div>
                );
              })}
            </div>
          </Panel>
        );
      })}

      <Panel title={t('boardThemes')}>
        <div className="themes">
          {Object.entries(BOARD_THEMES).map(([id, th]) => {
            const ok = !th.requires || skinsOf(th.requires).every((s) => owned.has(s.id));
            return (
              <button key={id} className={`theme ${user.boardTheme === id ? 'on' : ''} ${ok ? '' : 'locked'}`} disabled={!ok} onClick={() => equip({ boardTheme: id })}>
                <span className="sw" style={{ background: `repeating-conic-gradient(${th.light} 0 25%, ${th.dark} 0 50%) 0 0/24px 24px`, borderColor: th.glow }} />
                <b>{th.nameTh}</b>
                <small>{ok ? (user.boardTheme === id ? t('equipped') : t('equip')) : `🔒 ${t('setBonus')}`}</small>
              </button>
            );
          })}
        </div>
      </Panel>

      {view && (
        <Modal wide onClose={() => setView(null)} title={SKIN_BY_ID[view].nameTh}>
          <SkinPreview skinId={view} />
          <p className="center">{SKIN_BY_ID[view].descTh}</p>
          {owned.has(view) && (
            <div className="row center">
              {user.loadout[SKIN_BY_ID[view].role] !== view && <Btn onClick={() => equip({ skins: { [SKIN_BY_ID[view].role]: view } })}>{t('equip')}</Btn>}
              {user.avatar !== view && <Btn variant="ghost" onClick={() => equip({ avatar: view })}>{t('setAvatar')}</Btn>}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
