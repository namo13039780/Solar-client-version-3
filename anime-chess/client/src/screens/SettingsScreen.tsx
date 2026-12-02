import { useStore } from '../store.tsx';
import { t, type Key } from '../i18n/index.ts';
import { Header, Panel } from '../ui/kit.tsx';
import type { Settings } from '../settings.ts';
import { SFX } from '../audio/sfx.ts';

function Seg<K extends keyof Settings>({ k, opts }: { k: K; opts: [Settings[K], string][] }) {
  const { settings, updateSettings } = useStore();
  return (
    <div className="seg">
      {opts.map(([v, label]) => (
        <button key={String(v)} className={settings[k] === v ? 'on' : ''} onClick={() => { SFX.click(); updateSettings({ [k]: v } as Partial<Settings>); }}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ k }: { k: 'cinematicCamera' | 'autoFlip' | 'reducedMotion' | 'bigTouchTargets' }) {
  const { settings, updateSettings } = useStore();
  return <button className={`toggle ${settings[k] ? 'on' : ''}`} role="switch" aria-checked={settings[k]} onClick={() => updateSettings({ [k]: !settings[k] })}><i /></button>;
}

export function SettingsScreen() {
  const { settings, updateSettings } = useStore();
  const row = (label: Key, el: React.ReactNode) => <div className="set-row"><span>{t(label)}</span>{el}</div>;
  return (
    <div className="screen settings">
      <Header title={t('settings')} />
      <Panel title={t('graphics')}>
        {row('graphics', <Seg k="graphics" opts={[['low', t('low')], ['medium', t('medium')], ['high', t('high')]]} />)}
        {row('fpsLimit', <Seg k="fpsLimit" opts={[[30, '30'], [60, '60'], [0, t('unlimited')]]} />)}
        {row('animationQuality', <Seg k="animation" opts={[['full', t('full')], ['fast', t('fast')], ['minimal', t('minimal')]]} />)}
        {row('particleQuality', <Seg k="particles" opts={[['low', t('low')], ['medium', t('medium')], ['high', t('high')]]} />)}
        {row('reducedMotion', <Toggle k="reducedMotion" />)}
      </Panel>
      <Panel title="เสียง">
        {row('sfxVolume', <input type="range" min={0} max={1} step={0.05} value={settings.sfxVolume} onChange={(e) => updateSettings({ sfxVolume: Number(e.target.value) })} onPointerUp={() => SFX.select()} />)}
        {row('musicVolume', <input type="range" min={0} max={1} step={0.05} value={settings.musicVolume} onChange={(e) => updateSettings({ musicVolume: Number(e.target.value) })} />)}
      </Panel>
      <Panel title={t('camera')}>
        {row('cinematicCamera', <Toggle k="cinematicCamera" />)}
        {row('autoFlip', <Toggle k="autoFlip" />)}
      </Panel>
      <Panel title={t('mobileControls')}>
        {row('bigTouch', <Toggle k="bigTouchTargets" />)}
      </Panel>
      <Panel title={t('language')}>
        {row('language', <Seg k="language" opts={[['th', 'ไทย'], ['en', 'English']]} />)}
      </Panel>
      <p className="center muted small">{t('settingsSaved')}</p>
    </div>
  );
}
