import { useEffect, useRef, useState } from 'react';
import { api, getServer, setServer, normalizeServer, isNativeApp, testServer } from '../api.ts';
import { useStore, type Profile } from '../store.tsx';
import { t } from '../i18n/index.ts';
import { Btn, Modal, Portrait } from '../ui/kit.tsx';
import { COLLECTIONS } from '../../../shared/catalog.ts';
import { MenuScene } from '../three/MenuScene.ts';
import { unlockAudio } from '../audio/sfx.ts';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

export function AuthScreen() {
  const { login, settings, setGuest, setGuestSet, toast } = useStore();
  const [pick, setPick] = useState(false);
  const [srvOpen, setSrvOpen] = useState(isNativeApp && !getServer());
  const [srv, setSrv] = useState(getServer());
  const [srvMsg, setSrvMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const resetToken = location.hash.startsWith('#reset=') ? location.hash.slice(7) : null;
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : 'login');
  const [f, setF] = useState({ login: '', username: '', email: '', password: '', password2: '' });
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const bg = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const s = new MenuScene(bg.current!, settings);
    return () => s.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const sw = (m: Mode) => { setMode(m); setErr(''); setInfo(''); };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    unlockAudio();
    setErr(''); setInfo('');
    if ((mode === 'register' || mode === 'reset') && f.password !== f.password2) return setErr(t('pwMismatch'));
    setBusy(true);
    try {
      if (mode === 'login') {
        const r = await api<{ token: string; user: Profile }>('/auth/login', { login: f.login, password: f.password });
        login(r.token, r.user);
      } else if (mode === 'register') {
        const r = await api<{ token: string; user: Profile }>('/auth/register', { username: f.username, email: f.email, password: f.password });
        login(r.token, r.user);
      } else if (mode === 'forgot') {
        await api('/auth/forgot', { email: f.email });
        setInfo(t('resetSent'));
      } else {
        await api('/auth/reset', { token: resetToken, password: f.password });
        history.replaceState(null, '', location.pathname);
        setInfo(t('resetDone'));
        setMode('login');
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <div className="auth">
      {pick && (
        <Modal title={t('chooseSet')} onClose={() => setPick(false)} wide>
          <div className="set-pick">
            {COLLECTIONS.map((c) => (
              <button key={c.id} onClick={() => { setGuestSet(c.id); setGuest(true); }} style={{ '--c1': c.palette[1] } as React.CSSProperties}>
                <Portrait skin={`${c.id}_q`} kind="full" size={96} />
                <b>{c.nameTh}</b>
                <small>{c.nameEn}</small>
              </button>
            ))}
          </div>
          <p className="muted small center">{t('practiceNote')}</p>
        </Modal>
      )}
      <div className="menu-bg" ref={bg} />
      <div className="auth-card">
        <div className="logo">
          <span className="logo-top">ANIME CHESS</span>
          <span className="logo-sub">AWAKENING</span>
        </div>
        <p className="tagline">{t('tagline')}</p>
        <form onSubmit={submit} className="form">
          {mode === 'login' && <>
            <label>{t('loginId')}<input autoComplete="username" value={f.login} onChange={set('login')} required maxLength={200} /></label>
            <label>{t('password')}<input type="password" autoComplete="current-password" value={f.password} onChange={set('password')} required /></label>
          </>}
          {mode === 'register' && <>
            <label>{t('username')}<input autoComplete="username" value={f.username} onChange={set('username')} required minLength={3} maxLength={20} /><small>{t('userHint')}</small></label>
            <label>{t('email')}<input type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></label>
            <label>{t('password')}<input type="password" autoComplete="new-password" value={f.password} onChange={set('password')} required minLength={8} /><small>{t('pwHint')}</small></label>
            <label>{t('passwordConfirm')}<input type="password" autoComplete="new-password" value={f.password2} onChange={set('password2')} required /></label>
          </>}
          {mode === 'forgot' && <label>{t('email')}<input type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></label>}
          {mode === 'reset' && <>
            <label>{t('newPassword')}<input type="password" autoComplete="new-password" value={f.password} onChange={set('password')} required minLength={8} /><small>{t('pwHint')}</small></label>
            <label>{t('passwordConfirm')}<input type="password" autoComplete="new-password" value={f.password2} onChange={set('password2')} required /></label>
          </>}
          {err && <div className="form-err" role="alert">{err}{isNativeApp && <><br /><small>{t('needServerHelp')}</small></>}</div>}
          {info && <div className="form-info">{info}</div>}
          <Btn type="submit" disabled={busy} variant="gold">
            {busy ? t('loading') : { login: t('login'), register: t('register'), forgot: t('sendReset'), reset: t('setNewPassword') }[mode]}
          </Btn>
        </form>
        <div className="auth-extra">
          <Btn variant="ghost" className="wide" onClick={() => { unlockAudio(); setPick(true); }}>♞ {t('guestPractice')}</Btn>
          <button className="srv-toggle" onClick={() => setSrvOpen(!srvOpen)}>⚙ {t('serverAddress')}: <b>{getServer() || (isNativeApp ? t('notSet') : t('thisSite'))}</b></button>
          {srvOpen && (
            <div className="srv-box">
              <input value={srv} onChange={(e) => setSrv(e.target.value)} placeholder="http://192.168.1.10:3001" inputMode="url" autoCapitalize="off" autoCorrect="off" />
              <div className="row">
                <Btn variant="ghost" onClick={async () => {
                  const n = normalizeServer(srv);
                  if (!n) return toast(t('serverInvalid'), 'error');
                  setSrvMsg({ ok: true, msg: t('loading') });
                  setSrvMsg(await testServer(n));
                }}>{t('testConnection')}</Btn>
                <Btn variant="primary" onClick={() => {
                  const n = normalizeServer(srv);
                  if (n === null) return toast(t('serverInvalid'), 'error');
                  setServer(n); setSrv(n); setSrvOpen(false); toast(t('serverSaved'), 'success');
                }}>{t('confirm')}</Btn>
              </div>
              {srvMsg && <div className={srvMsg.ok ? 'form-info' : 'form-err'}>{srvMsg.msg}</div>}
              <small className="muted">{t('serverHint')}</small>
            </div>
          )}
        </div>
        <div className="auth-links">
          {mode === 'login' && <>
            <button onClick={() => sw('forgot')}>{t('forgot')}</button>
            <span>{t('noAccount')} <button onClick={() => sw('register')}>{t('register')}</button></span>
          </>}
          {mode === 'register' && <span>{t('haveAccount')} <button onClick={() => sw('login')}>{t('login')}</button></span>}
          {(mode === 'forgot' || mode === 'reset') && <button onClick={() => sw('login')}>{t('backToLogin')}</button>}
        </div>
      </div>
    </div>
  );
}
