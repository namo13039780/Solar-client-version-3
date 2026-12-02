import { useEffect, useRef } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { useStore, respondChallenge } from './store.tsx';
import { isNativeApp } from './api.ts';
import { t } from './i18n/index.ts';
import { AuthScreen } from './screens/Auth.tsx';
import { MenuScreen } from './screens/Menu.tsx';
import { PlayScreen } from './screens/Play.tsx';
import { GameScreen } from './screens/Game.tsx';
import { CollectionScreen } from './screens/Collection.tsx';
import { ShopScreen } from './screens/Shop.tsx';
import { ProfileScreen } from './screens/Profile.tsx';
import { LeaderboardScreen } from './screens/Leaderboard.tsx';
import { MissionsScreen } from './screens/Missions.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { Btn, Portrait, RankBadge } from './ui/kit.tsx';
import { TC_BY_ID } from '../../shared/progression.ts';

export function App() {
  const { user, route, challenges, dismissChallenge, toast, activeGame, settings, booting, guest } = useStore();
  const store = useStore();
  const ref = useRef(store);
  ref.current = store;
  // Android hardware back button: step back through screens instead of closing the app.
  useEffect(() => {
    if (!isNativeApp) return;
    const h = NativeApp.addListener('backButton', () => {
      const s = ref.current;
      if (document.querySelector('.modal-back')) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); return; }
      if (s.guest) return s.setGuest(false);
      if (s.user && s.route.name !== 'menu') return s.go({ name: 'menu' });
      void NativeApp.exitApp();
    });
    return () => { void h.then((x) => x.remove()); };
  }, []);
  const cls = `app ${settings.bigTouchTargets ? 'big-touch' : ''} ${settings.reducedMotion ? 'reduced' : ''}`;
  if (!user && guest) return <div className={cls}><GameScreen key="guest" practice /><Toasts /></div>;
  if (!user) {
    return <div className={cls}>{booting ? <div className="boot"><div className="spinner" /></div> : <AuthScreen />}<Toasts /></div>;
  }

  let screen: React.ReactNode;
  switch (route.name) {
    case 'play': screen = <PlayScreen key={route.tab} tab={route.tab} />; break;
    case 'game': screen = activeGame ? <GameScreen key={activeGame.id} /> : <MenuScreen />; break;
    case 'practice': screen = <GameScreen practice />; break;
    case 'collection': screen = <CollectionScreen />; break;
    case 'shop': screen = <ShopScreen collection={route.collection} />; break;
    case 'profile': screen = <ProfileScreen key={route.username ?? 'me'} username={route.username} />; break;
    case 'leaderboard': screen = <LeaderboardScreen />; break;
    case 'missions': screen = <MissionsScreen />; break;
    case 'settings': screen = <SettingsScreen />; break;
    default: screen = <MenuScreen />;
  }

  return (
    <div className={cls}>
      {screen}
      {challenges.map((c) => (
        <div key={c.id} className="challenge-pop" role="alertdialog">
          <Portrait skin={c.from.avatar} size={48} />
          <div>
            <b>{t('incomingChallenge')}</b>
            <p>{c.from.username} <RankBadge rank={c.from.rank} small /> {c.from.rating} • {TC_BY_ID[c.tc]?.nameTh ?? c.tc}</p>
            <div className="row">
              <Btn variant="gold" onClick={() => respondChallenge(c.id, true).catch((e) => toast(e.message, 'error')).finally(() => dismissChallenge(c.id))}>{t('accept')}</Btn>
              <Btn variant="ghost" onClick={() => respondChallenge(c.id, false).catch(() => {}).finally(() => dismissChallenge(c.id))}>{t('decline')}</Btn>
            </div>
          </div>
        </div>
      ))}
      <Toasts />
    </div>
  );
}

function Toasts() {
  const { toasts } = useStore();
  return <div className="toasts" aria-live="polite">{toasts.map((x) => <div key={x.id} className={`toast ${x.kind}`}>{x.text}</div>)}</div>;
}
