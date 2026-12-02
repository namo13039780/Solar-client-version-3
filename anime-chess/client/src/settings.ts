// Player settings (per device, localStorage).
export interface Settings {
  graphics: 'low' | 'medium' | 'high';
  fpsLimit: 30 | 60 | 0;
  animation: 'full' | 'fast' | 'minimal';
  particles: 'low' | 'medium' | 'high';
  sfxVolume: number;
  musicVolume: number;
  cinematicCamera: boolean;
  autoFlip: boolean;
  reducedMotion: boolean;
  language: 'th' | 'en';
  bigTouchTargets: boolean;
}

const prefersReduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

export const DEFAULT_SETTINGS: Settings = {
  graphics: isMobile ? 'medium' : 'high',
  fpsLimit: isMobile ? 30 : 60,
  animation: 'full',
  particles: isMobile ? 'medium' : 'high',
  sfxVolume: 0.7,
  musicVolume: 0.35,
  cinematicCamera: true,
  autoFlip: true,
  reducedMotion: prefersReduced,
  language: 'th',
  bigTouchTargets: isMobile,
};

const KEY = 'ac.settings.v1';
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch { /* storage unavailable */ }
  return { ...DEFAULT_SETTINGS };
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export const particleScale = (s: Settings) => ({ low: 0.35, medium: 0.65, high: 1 })[s.particles];
export const animSpeed = (s: Settings) => (s.reducedMotion ? 2.2 : ({ full: 1, fast: 1.7, minimal: 3 })[s.animation]);
