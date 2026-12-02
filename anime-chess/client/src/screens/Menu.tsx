import { useEffect, useRef } from 'react';
import { useStore, type Route } from '../store.tsx';
import { t, type Key } from '../i18n/index.ts';
import { Portrait, RankBadge, Wallet } from '../ui/kit.tsx';
import { MenuScene } from '../three/MenuScene.ts';
import { SFX, startMusic, unlockAudio } from '../audio/sfx.ts';

const ITEMS: { key: Key; route: Route; icon: string; big?: boolean }[] = [
  { key: 'playOnline', route: { name: 'play', tab: 'quick' }, icon: '⚔', big: true },
  { key: 'matchmaking', route: { name: 'play', tab: 'quick' }, icon: '⌖' },
  { key: 'challengeFriend', route: { name: 'play', tab: 'friend' }, icon: '✉' },
  { key: 'privateRoom', route: { name: 'play', tab: 'room' }, icon: '⌂' },
  { key: 'collection', route: { name: 'collection' }, icon: '❖' },
  { key: 'shop', route: { name: 'shop' }, icon: '✦' },
  { key: 'profile', route: { name: 'profile' }, icon: '☺' },
  { key: 'leaderboard', route: { name: 'leaderboard' }, icon: '♛' },
  { key: 'missions', route: { name: 'missions' }, icon: '✓' },
  { key: 'settings', route: { name: 'settings' }, icon: '⚙' },
];

export function MenuScreen() {
  const { user, go, settings, online, activeGame } = useStore();
  const bg = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const s = new MenuScene(bg.current!, settings);
    return () => s.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const start = () => { unlockAudio(); startMusic('menu'); };
    addEventListener('pointerdown', start, { once: true });
    return () => removeEventListener('pointerdown', start);
  }, []);
  if (!user) return null;
  return (
    <div className="menu">
      <div className="menu-bg" ref={bg} />
      <div className="menu-top">
        <button className="me-card" onClick={() => go({ name: 'profile' })}>
          <Portrait skin={user.avatar} size={52} />
          <div>
            <b>{user.username}</b>
            <div className="me-sub"><RankBadge rank={user.rank} small /> <span>{user.rating}</span> <span className="lv">Lv.{user.level.level}</span></div>
          </div>
        </button>
        <Wallet />
      </div>
      <div className="menu-logo">
        <span className="logo-top">ANIME CHESS</span>
        <span className="logo-sub">AWAKENING</span>
      </div>
      <nav className="menu-list">
        {activeGame && !activeGame.ended && (
          <button className="menu-item big resume" onClick={() => go({ name: 'game' })}><i>▶</i>{t('resume')}</button>
        )}
        {ITEMS.map((it) => (
          <button key={it.key} className={`menu-item ${it.big ? 'big' : ''}`} onMouseEnter={() => SFX.hover()} onClick={() => go(it.route)}>
            <i>{it.icon}</i>{t(it.key)}
          </button>
        ))}
        <button className="menu-item practice" onClick={() => go({ name: 'practice' })}><i>♞</i>{t('practice')}</button>
      </nav>
      <div className="menu-foot"><span className="dot-online" /> {t('onlineNow')} {online} {t('players')}</div>
    </div>
  );
}
