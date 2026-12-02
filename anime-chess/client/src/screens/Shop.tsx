import { useMemo, useState } from 'react';
import { useStore, type Profile } from '../store.tsx';
import { api, idemKey } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Btn, Header, Panel, Portrait, RarityTag, Modal, Coin, Tabs } from '../ui/kit.tsx';
import { SkinPreview } from '../ui/SkinPreview.tsx';
import { SFX } from '../audio/sfx.ts';
import {
  COLLECTIONS, SKINS, SKIN_BY_ID, COLLECTION_BY_ID, ROLE_TH, RARITY_INFO, skinsOf, setPrice, isPurchasable, type Role, type SkinDef,
} from '../../../shared/catalog.ts';

type Cat = 'all' | 'new' | 'popular' | 'legendary' | 'mythic' | 'sets' | 'single';

export function ShopScreen({ collection }: { collection?: string }) {
  const { user, setUser, toast } = useStore();
  const [cat, setCat] = useState<Cat>(collection ? 'sets' : 'all');
  const [q, setQ] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [view, setView] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'skin' | 'set'; id: string; currency: 'coins' | 'gems'; price: number; gems?: number; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const owned = useMemo(() => new Set(user?.owned ?? []), [user?.owned]);
  if (!user) return null;

  const shopCols = COLLECTIONS.filter((c) => isPurchasable(c));
  const list = SKINS.filter((s) => {
    const c = COLLECTION_BY_ID[s.collectionId];
    if (!isPurchasable(c)) return false;
    if (cat === 'new' && !c.tags.includes('new')) return false;
    if (cat === 'popular' && !c.tags.includes('popular')) return false;
    if (cat === 'legendary' && s.rarity !== 'legendary') return false;
    if (cat === 'mythic' && s.rarity !== 'mythic') return false;
    if (role && s.role !== role) return false;
    const needle = q.trim().toLowerCase();
    if (needle && !(s.nameTh + s.nameEn + s.titleTh + c.nameTh + c.nameEn).toLowerCase().includes(needle)) return false;
    return true;
  }).sort((a, b) => RARITY_INFO[b.rarity].order - RARITY_INFO[a.rarity].order);

  async function buy() {
    if (!confirm) return;
    setBusy(true);
    try {
      const r = confirm.kind === 'skin'
        ? await api<{ user: Profile }>('/shop/buy-skin', { skinId: confirm.id, currency: confirm.currency, idempotencyKey: confirm.key })
        : await api<{ user: Profile }>('/shop/buy-set', { collectionId: confirm.id, idempotencyKey: confirm.key });
      setUser(r.user);
      SFX.coins();
      toast(t('purchaseDone'), 'success');
      setConfirm(null);
    } catch (e) { toast((e as Error).message, 'error'); }
    finally { setBusy(false); }
  }

  const priceTag = (s: SkinDef) => s.price.gems != null ? <Coin n={s.price.gems} kind="gems" /> : <Coin n={s.price.coins} />;
  const askSkin = (s: SkinDef) => setConfirm({ kind: 'skin', id: s.id, currency: s.price.gems != null ? 'gems' : 'coins', price: s.price.gems ?? s.price.coins ?? 0, key: idemKey() });

  return (
    <div className="screen shop">
      <Header title={t('shop')} />
      <div className="featured">
        {shopCols.map((c) => {
          const p = setPrice(c.id, owned);
          const done = skinsOf(c.id).every((s) => owned.has(s.id));
          const king = skinsOf(c.id).find((s) => s.role === 'k')!;
          return (
            <div key={c.id} className="feat-card" style={{ '--c0': c.palette[0], '--c1': c.palette[1], '--c2': c.palette[2] } as React.CSSProperties}>
              <Portrait skin={king.id} kind="full" size={120} />
              <div className="feat-info">
                {c.tags.includes('featured') && <span className="chip gold">★ {t('featured')}</span>}
                {c.limitedUntil && <span className="chip red">⏳ {t('limited')} {t('until')} {new Date(c.limitedUntil).toLocaleDateString('th-TH')}</span>}
                <h3>{c.nameTh}</h3>
                <p className="small">{c.descTh}</p>
                <p className="small muted">{t('setBonus')}: {c.setBonusTh}</p>
                {done ? <span className="tag-on">{t('owned')}</span> : (
                  <Btn variant="gold" onClick={() => setConfirm({ kind: 'set', id: c.id, currency: 'coins', price: p.coins ?? 0, gems: p.gems, key: idemKey() })}>
                    {t('buySet')} {p.coins ? <Coin n={p.coins} /> : null} {p.gems ? <Coin n={p.gems} kind="gems" /> : null}
                  </Btn>
                )}
                {!done && <small className="muted">{t('setDiscount')}</small>}
              </div>
            </div>
          );
        })}
      </div>

      <Tabs value={cat} onChange={setCat} items={(['all', 'new', 'popular', 'legendary', 'mythic', 'sets', 'single'] as Cat[]).map((c) => ({ id: c, label: t(`cat_${c}` as const) }))} />
      <div className="filters">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} />
        <select value={role} onChange={(e) => setRole(e.target.value as Role | '')} aria-label={t('filterRole')}>
          <option value="">{t('allRoles')}</option>
          {(Object.keys(ROLE_TH) as Role[]).map((r) => <option key={r} value={r}>{ROLE_TH[r]}</option>)}
        </select>
      </div>

      {cat === 'sets' ? (
        [...shopCols].sort((a, b) => Number(b.id === collection) - Number(a.id === collection)).map((c) => (
          <Panel key={c.id} title={`${c.nameTh} — ${c.nameEn}`}>
            <div className="skin-row">{skinsOf(c.id).filter((s) => list.includes(s)).map((s) => card(s))}</div>
          </Panel>
        ))
      ) : (
        <div className="skin-grid">{list.map((s) => card(s))}</div>
      )}
      {list.length === 0 && <p className="center muted">ไม่พบสกินที่ตรงกับการค้นหา</p>}
      <p className="center muted small">{t('gemsNote')}</p>

      {view && (
        <Modal wide onClose={() => setView(null)} title={<>{SKIN_BY_ID[view].nameTh} <RarityTag rarity={SKIN_BY_ID[view].rarity} /></>}>
          <SkinPreview skinId={view} />
          <p className="center"><b>{SKIN_BY_ID[view].titleTh}</b> — {SKIN_BY_ID[view].descTh}</p>
          <p className="center small muted">{t('captureEffect')}: {SKIN_BY_ID[view].capture.kind} • {ROLE_TH[SKIN_BY_ID[view].role]} • {COLLECTION_BY_ID[SKIN_BY_ID[view].collectionId].nameTh}</p>
          <div className="row center">
            {owned.has(view) ? <span className="tag-on">{t('owned')}</span> : <Btn variant="gold" onClick={() => askSkin(SKIN_BY_ID[view])}>{t('buy')} {priceTag(SKIN_BY_ID[view])}</Btn>}
          </div>
        </Modal>
      )}

      {confirm && (
        <Modal title={t('confirmPurchase')} onClose={() => setConfirm(null)}>
          <div className="confirm-buy">
            {confirm.kind === 'skin' ? <Portrait skin={confirm.id} kind="full" size={120} /> : <Portrait skin={`${confirm.id}_k`} kind="full" size={120} />}
            <p><b>{confirm.kind === 'skin' ? SKIN_BY_ID[confirm.id].nameTh : `${t('buySet')}: ${COLLECTION_BY_ID[confirm.id].nameTh}`}</b></p>
            <p>{t('price')}: {confirm.price ? <Coin n={confirm.price} kind={confirm.currency} /> : null} {confirm.gems ? <Coin n={confirm.gems} kind="gems" /> : null}</p>
            <p className="small muted">{t('wallet')}: <Coin n={user.coins} /> <Coin n={user.gems} kind="gems" /></p>
            <div className="row center">
              <Btn variant="gold" disabled={busy} onClick={buy}>{busy ? t('loading') : t('confirm')}</Btn>
              <Btn variant="ghost" onClick={() => setConfirm(null)}>{t('cancel')}</Btn>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );

  function card(s: SkinDef) {
    const has = owned.has(s.id);
    return (
      <div key={s.id} className={`skin-card shop-card ${has ? 'owned' : ''}`} style={{ '--rc': RARITY_INFO[s.rarity].color } as React.CSSProperties}>
        <button className="sc-img" onClick={() => setView(s.id)}><Portrait skin={s.id} kind="full" size={120} /></button>
        <RarityTag rarity={s.rarity} />
        <b>{s.nameTh}</b>
        <small>{ROLE_TH[s.role]} • {COLLECTION_BY_ID[s.collectionId].nameTh}</small>
        {has ? <span className="tag-on">{t('owned')}</span> : <Btn variant="ghost" onClick={() => askSkin(s)}>{priceTag(s)}</Btn>}
      </div>
    );
  }
}
