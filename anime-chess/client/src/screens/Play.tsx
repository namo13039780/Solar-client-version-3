import { useEffect, useState } from 'react';
import { useStore } from '../store.tsx';
import { emit } from '../api.ts';
import { t } from '../i18n/index.ts';
import { Btn, Header, Panel, Tabs, Spinner } from '../ui/kit.tsx';
import { TIME_CONTROLS } from '../../../shared/progression.ts';

function TcPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="tc-grid">
      {TIME_CONTROLS.map((tc) => (
        <button key={tc.id} className={`tc ${value === tc.id ? 'on' : ''}`} onClick={() => onChange(tc.id)}>
          <b>{tc.id}</b><small>{tc.nameTh}</small>
        </button>
      ))}
    </div>
  );
}

export function PlayScreen({ tab: initial }: { tab?: 'quick' | 'friend' | 'room' }) {
  const { queue, toast, connected } = useStore();
  const [tab, setTab] = useState(initial ?? 'quick');
  const [mode, setMode] = useState<'casual' | 'ranked'>('ranked');
  const [tc, setTc] = useState('5+0');
  const [now, setNow] = useState(Date.now());
  const [friend, setFriend] = useState('');
  const [status, setStatus] = useState<{ username: string; online: boolean; inGame: boolean } | null>(null);
  const [outgoing, setOutgoing] = useState<{ id: string; to: string; expires: number } | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(i); }, []);
  useEffect(() => () => { if (room) void emit('room:close').catch(() => {}); }, [room]);
  useEffect(() => { if (outgoing && now > outgoing.expires) setOutgoing(null); }, [now, outgoing]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  };

  return (
    <div className="screen play">
      <Header title={t('playOnline')} />
      {!connected && <div className="banner warn">{t('connectionLost')}</div>}
      <Tabs value={tab} onChange={setTab} items={[
        { id: 'quick', label: t('matchmaking') }, { id: 'friend', label: t('challengeFriend') }, { id: 'room', label: t('privateRoom') },
      ]} />

      {tab === 'quick' && (
        <Panel className="play-panel">
          {queue.searching ? (
            <div className="searching">
              <div className="search-orb" />
              <h2>{t('searching')}</h2>
              <p>{queue.mode === 'ranked' ? t('ranked') : t('casual')} • {queue.tc}</p>
              <p className="muted">{t('searchFor')} {Math.floor((now - (queue.since ?? now)) / 1000)} วินาที</p>
              <Btn variant="ghost" onClick={() => run(async () => { await emit('queue:leave'); })}>{t('cancelSearch')}</Btn>
            </div>
          ) : (
            <>
              <div className="mode-toggle">
                <button className={mode === 'ranked' ? 'on' : ''} onClick={() => setMode('ranked')}>♛ {t('ranked')}</button>
                <button className={mode === 'casual' ? 'on' : ''} onClick={() => setMode('casual')}>☘ {t('casual')}</button>
              </div>
              <p className="muted center">{mode === 'ranked' ? t('rankedNote') : t('casualNote')}</p>
              <h4>{t('timeControl')}</h4>
              <TcPicker value={tc} onChange={setTc} />
              <Btn variant="gold" className="wide" disabled={busy || !connected} onClick={() => run(async () => { await emit('queue:join', { mode, tc }); })}>
                ⚔ {t('findMatch')}
              </Btn>
            </>
          )}
        </Panel>
      )}

      {tab === 'friend' && (
        <Panel className="play-panel">
          <h4>{t('challengeBy')}</h4>
          <div className="row">
            <input value={friend} maxLength={20} placeholder={t('username')} onChange={(e) => { setFriend(e.target.value); setStatus(null); }} />
            <Btn variant="ghost" disabled={!friend.trim() || busy} onClick={() => run(async () => { setStatus(await emit('presence:query', { username: friend })); })}>{t('checkStatus')}</Btn>
          </div>
          {status && (
            <p className="presence"><span className={`dot ${status.online ? (status.inGame ? 'busy' : 'on') : ''}`} />
              {status.username}: {status.inGame ? t('statusInGame') : status.online ? t('statusOnline') : t('statusOffline')}</p>
          )}
          <h4>{t('timeControl')}</h4>
          <TcPicker value={tc} onChange={setTc} />
          {outgoing ? (
            <div className="waiting">
              <Spinner label={`${t('challengeSent')} (${outgoing.to}) ${Math.max(0, Math.ceil((outgoing.expires - now) / 1000))}s`} />
              <Btn variant="ghost" onClick={() => run(async () => { await emit('challenge:cancel', { id: outgoing.id }); setOutgoing(null); })}>{t('cancel')}</Btn>
            </div>
          ) : (
            <Btn variant="gold" className="wide" disabled={!friend.trim() || busy || !connected}
              onClick={() => run(async () => { const r = await emit('challenge:send', { username: friend.trim(), tc }); setOutgoing({ id: r.id, to: r.to, expires: r.expires }); })}>
              ✉ {t('sendChallenge')}
            </Btn>
          )}
        </Panel>
      )}

      {tab === 'room' && (
        <div className="room-grid">
          <Panel title={t('createRoom')}>
            {room ? (
              <div className="room-code">
                <p>{t('shareCode')}</p>
                <div className="code">{room}</div>
                <Btn variant="ghost" onClick={() => { void navigator.clipboard?.writeText(room); toast(t('copied'), 'success'); }}>{t('copy')}</Btn>
                <Spinner label={t('waitingFriend')} />
                <Btn variant="ghost" onClick={() => run(async () => { await emit('room:close'); setRoom(null); })}>{t('closeRoom')}</Btn>
              </div>
            ) : (
              <>
                <TcPicker value={tc} onChange={setTc} />
                <Btn variant="gold" className="wide" disabled={busy || !connected} onClick={() => run(async () => { const r = await emit('room:create', { tc }); setRoom(r.code); })}>⌂ {t('createRoom')}</Btn>
              </>
            )}
          </Panel>
          <Panel title={t('joinRoom')}>
            <input className="code-input" value={code} maxLength={6} placeholder="ABC123" onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            <Btn variant="primary" className="wide" disabled={code.length !== 6 || busy || !connected} onClick={() => run(async () => { await emit('room:join', { code }); })}>{t('joinRoom')}</Btn>
          </Panel>
        </div>
      )}
    </div>
  );
}
