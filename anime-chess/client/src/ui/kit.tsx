import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { portrait } from '../three/portrait.ts';
import { RANKS } from '../../../shared/progression.ts';
import { RARITY_INFO, type Rarity } from '../../../shared/catalog.ts';
import { useStore } from '../store.tsx';
import { t } from '../i18n/index.ts';
import { SFX } from '../audio/sfx.ts';

export function Btn({ variant = 'primary', children, className = '', onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'gold' }) {
  return (
    <button {...rest} className={`btn btn-${variant} ${className}`} onMouseEnter={() => SFX.hover()}
      onClick={(e) => { SFX.click(); onClick?.(e); }}>
      <span>{children}</span>
    </button>
  );
}

export function Panel({ children, className = '', title }: { children: ReactNode; className?: string; title?: ReactNode }) {
  return <section className={`panel ${className}`}>{title && <h3 className="panel-title">{title}</h3>}{children}</section>;
}

export function Modal({ children, onClose, title, wide }: { children: ReactNode; onClose?: () => void; title?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose?.(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        {title && <h2 className="modal-title">{title}</h2>}
        {onClose && <button className="modal-x" onClick={onClose} aria-label={t('close')}>✕</button>}
        {children}
      </div>
    </div>
  );
}

export function Portrait({ skin, kind = 'face', size = 64, className = '' }: { skin: string; kind?: 'face' | 'full'; size?: number; className?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => { let live = true; portrait(skin, kind, kind === 'full' ? 256 : 160).then((u) => live && setSrc(u)); return () => { live = false; }; }, [skin, kind]);
  return (
    <div className={`portrait portrait-${kind} ${className}`} style={{ width: size, height: kind === 'full' ? size * 1.25 : size }}>
      {src ? <img src={src} alt="" draggable={false} /> : <div className="shimmer" />}
    </div>
  );
}

export function RankBadge({ rank, small }: { rank: string; small?: boolean }) {
  const r = RANKS.find((x) => x.id === rank) ?? RANKS[0];
  return <span className={`rank-badge ${small ? 'small' : ''}`} style={{ '--rc': r.color } as React.CSSProperties}>◆ {r.nameTh}</span>;
}

export function RarityTag({ rarity }: { rarity: Rarity }) {
  const r = RARITY_INFO[rarity];
  return <span className="rarity" style={{ '--rc': r.color } as React.CSSProperties}>{r.th}</span>;
}

export function Coin({ n, kind = 'coins' }: { n: number | undefined; kind?: 'coins' | 'gems' }) {
  return <span className={`cur cur-${kind}`}><i />{(n ?? 0).toLocaleString('th-TH')}</span>;
}

export function Wallet() {
  const { user } = useStore();
  if (!user) return null;
  return <div className="wallet"><Coin n={user.coins} /><Coin n={user.gems} kind="gems" /></div>;
}

export function Header({ title, onBack, right }: { title: ReactNode; onBack?: () => void; right?: ReactNode }) {
  const { go } = useStore();
  return (
    <header className="screen-header">
      <button className="back" onClick={() => (onBack ? onBack() : go({ name: 'menu' }))} aria-label={t('back')}>‹ {t('back')}</button>
      <h1>{title}</h1>
      <div className="hdr-right">{right ?? <Wallet />}</div>
    </header>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <div className="spinner-wrap"><div className="spinner" />{label && <p>{label}</p>}</div>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: ReactNode }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((i) => (
        <button key={i.id} role="tab" aria-selected={value === i.id} className={value === i.id ? 'on' : ''} onClick={() => { SFX.click(); onChange(i.id); }}>{i.label}</button>
      ))}
    </div>
  );
}

export function fmtClock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
