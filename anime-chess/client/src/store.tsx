import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, connectSocket, disconnectSocket, getToken, setToken, emit } from './api.ts';
import { loadSettings, saveSettings, type Settings } from './settings.ts';
import { setLang } from './i18n/index.ts';
import { setVolumes, SFX } from './audio/sfx.ts';
import type { Loadout } from '../../shared/catalog.ts';

export interface Profile {
  id: number; username: string; avatar: string; rating: number; peakRating: number; rank: string; rankedGames: number;
  games: number; wins: number; losses: number; draws: number; winRate: number; winStreak: number;
  level: { level: number; into: number; need: number }; loadout: Loadout; boardTheme: string; favoriteCollection: string;
  achievements: string[]; online: boolean; createdAt: number;
  email?: string; coins?: number; gems?: number; xp?: number; owned?: string[]; lastLoginDay?: string | null; loginStreak?: number;
}

export interface PlayerInfo { id: number; username: string; rating: number; rank: string; avatar: string; loadout: Loadout; boardTheme: string }
export interface GameStart {
  id: string; mode: 'ranked' | 'casual' | 'friendly' | 'practice'; tc: { id: string; base: number; inc: number; nameTh: string };
  white: PlayerInfo; black: PlayerInfo; fen: string; moves: { san: string; from: string; to: string; color: 'w' | 'b' }[];
  clocks: { w: number; b: number }; clocksRunning: boolean; turn: 'w' | 'b'; drawOffer: 'w' | 'b' | null;
  ended: boolean; result: string | null; reason: string | null; serverTime: number; you: 'w' | 'b'; resumed?: boolean;
}
export interface Challenge { id: string; from: PlayerInfo; tc: string; expires: number }

export type Route =
  | { name: 'menu' } | { name: 'play'; tab?: 'quick' | 'friend' | 'room' } | { name: 'game' } | { name: 'collection' }
  | { name: 'shop'; collection?: string } | { name: 'profile'; username?: string } | { name: 'leaderboard' }
  | { name: 'missions' } | { name: 'settings' } | { name: 'practice' };

interface Toast { id: number; text: string; kind: 'info' | 'error' | 'success' }

interface Store {
  user: Profile | null;
  setUser: (u: Profile | null) => void;
  refreshUser: () => Promise<void>;
  login: (token: string, user: Profile) => void;
  logout: () => Promise<void>;
  settings: Settings;
  updateSettings: (p: Partial<Settings>) => void;
  route: Route;
  go: (r: Route) => void;
  toast: (text: string, kind?: Toast['kind']) => void;
  toasts: Toast[];
  online: number;
  connected: boolean;
  activeGame: GameStart | null;
  setActiveGame: (g: GameStart | null) => void;
  queue: { searching: boolean; mode?: string; tc?: string; since?: number };
  challenges: Challenge[];
  dismissChallenge: (id: string) => void;
  booting: boolean;
  /** Offline practice without an account (Android app without a server). */
  guest: boolean;
  /** Collection the offline guest plays with (all sets are free to try offline). */
  guestSet: string;
  setGuestSet: (c: string) => void;
  setGuest: (g: boolean) => void;
}

const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Profile | null>(null);
  const [booting, setBooting] = useState(() => !!getToken());
  const [guest, setGuest] = useState(false);
  const [guestSet, setGuestSet] = useState('stick');
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [route, setRoute] = useState<Route>({ name: 'menu' });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [online, setOnline] = useState(0);
  const [connected, setConnected] = useState(false);
  const [activeGame, setActiveGame] = useState<GameStart | null>(null);
  const [queue, setQueue] = useState<Store['queue']>({ searching: false });
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const toastId = useRef(0);

  useEffect(() => { setLang(settings.language); setVolumes(settings.sfxVolume, settings.musicVolume); }, [settings]);

  const toast = useCallback((text: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastId.current;
    setToasts((ts) => [...ts.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4200);
  }, []);

  const refreshUser = useCallback(async () => {
    try { setUser(await api<Profile>('/me')); } catch { /* handled by callers */ }
  }, []);

  // restore session
  useEffect(() => {
    if (!getToken()) return;
    api<Profile>('/me').then(setUser).catch(() => setToken(null)).finally(() => setBooting(false));
  }, []);

  // realtime connection while logged in
  useEffect(() => {
    if (!user?.id) return;
    const s = connectSocket();
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    s.on('connect_error', (e) => {
      if (e.message === 'UNAUTHORIZED') { setToken(null); setUser(null); disconnectSocket(); }
    });
    s.on('online:count', setOnline);
    s.on('queue:status', setQueue);
    s.on('game:start', (g: GameStart) => {
      setActiveGame(g);
      setQueue({ searching: false });
      setRoute({ name: 'game' });
      SFX.notify();
    });
    s.on('challenge:incoming', (c: Challenge) => { setChallenges((cs) => [...cs.filter((x) => x.id !== c.id), c]); SFX.notify(); });
    s.on('challenge:update', (u: { id: string; status: string }) => {
      setChallenges((cs) => cs.filter((x) => x.id !== u.id));
      const msg: Record<string, string> = { declined: 'คำท้าถูกปฏิเสธ', expired: 'คำท้าหมดอายุ', cancelled: 'คำท้าถูกยกเลิก', accepted: 'คู่แข่งรับคำท้าแล้ว!' };
      if (msg[u.status]) toast(msg[u.status], u.status === 'accepted' ? 'success' : 'info');
    });
    if (s.connected) setConnected(true);
    return () => { s.removeAllListeners(); disconnectSocket(); setConnected(false); };
  }, [user?.id, toast]);

  const login = useCallback((token: string, u: Profile) => { setToken(token); setUser(u); setRoute({ name: 'menu' }); }, []);
  const logout = useCallback(async () => {
    try { await api('/auth/logout', {}); } catch { /* ignore */ }
    setToken(null); disconnectSocket(); setUser(null); setActiveGame(null); setRoute({ name: 'menu' });
  }, []);

  const updateSettings = useCallback((p: Partial<Settings>) => {
    setSettings((s) => { const n = { ...s, ...p }; saveSettings(n); return n; });
  }, []);

  const go = useCallback((r: Route) => { SFX.click(); setRoute(r); }, []);
  const dismissChallenge = useCallback((id: string) => {
    setChallenges((cs) => cs.filter((x) => x.id !== id));
  }, []);

  const value = useMemo<Store>(() => ({
    user, setUser, refreshUser, login, logout, settings, updateSettings, route, go, toast, toasts, online, connected,
    activeGame, setActiveGame, queue, challenges, dismissChallenge, booting, guest, setGuest, guestSet, setGuestSet,
  }), [booting, guest, guestSet, user, refreshUser, login, logout, settings, updateSettings, route, go, toast, toasts, online, connected, activeGame, queue, challenges, dismissChallenge]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export async function respondChallenge(id: string, accept: boolean) {
  return emit('challenge:respond', { id, accept });
}
