// Networking over WebRTC (PeerJS). The host runs the Server; everyone (host included)
// talks to it through the same { send(msg) } / onMessage(msg) interface.
import { Peer } from 'peerjs';
import { Server } from './server.js';
import { PEER_PREFIX, PEER_OPTIONS, COLORS, VERSION } from './config.js';
import { makeNonce, signAdmin, verifyAdmin } from './admin.js';
import { MAPS, mapIndex } from './world.js';

// the admin's room list: rooms report to this peer id, but only after it proves it holds the admin key
const LOBBY = PEER_PREFIX + 'lobby-admin';

// player-chosen text is untrusted: no control characters or markup, max 12 chars
const cleanName = (n) => String(n ?? '').replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').trim().slice(0, 12) || 'Player';

// the fishing rod is unlocked on this device once you have hit SCP-5650 (see main.js)
export const rodUnlocked = () => { try { return localStorage.getItem('rodUnlocked') === '1'; } catch (e) { return false; } };
// the whip is unlocked once you have found one in a gift box: then it can turn up on respawn (7%)
export const whipUnlocked = () => { try { return localStorage.getItem('whipUnlocked') === '1'; } catch (e) { return false; } };

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');

// Host (or offline solo): runs the authoritative server locally.
export class HostNet {
  constructor({ online, name, color, bots = 0, onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.localId = 'host';
    this.conns = new Map();
    this.server = new Server((to, msg) => this.route(to, msg));
    this.banned = new Set();        // kicked peer ids and names stay out of this room
    this.server.onKick = (id, reason, name) => {
      this.banned.add(id); this.banned.add('name:' + String(name).toLowerCase());
      const c = this.conns.get(id);
      this.conns.delete(id);
      if (c) { try { c.send({ t: 'kicked', reason }); } catch (e) { /* closed */ } setTimeout(() => c.close(), 600); }
    };
    // whitelisted friends (by name) are remembered on this device for the next room
    try { for (const n of JSON.parse(localStorage.getItem('whitelist') || '[]')) this.server.whitelist.add(String(n)); } catch (e) { /* bad data */ }
    this.server.onWhitelist = (names) => { try { localStorage.setItem('whitelist', JSON.stringify(names)); } catch (e) { /* storage off */ } };
    this.code = '';
    const me = this.server.addPlayer(this.localId, name, color);
    me.rod = rodUnlocked(); me.whipOk = whipUnlocked();
    for (let i = 0; i < bots; i++) this.server.addBot();
    // the host's own device holds the admin key? (checked the same way as for anyone joining)
    const n = makeNonce();
    signAdmin(n).then((sig) => sig && verifyAdmin(n, sig)).then((ok) => { if (ok) this.server.setAdmin(this.localId); });
    this.timer = setInterval(() => this.server.tick(1 / 30), 1000 / 30);
    if (online) this.open(0);
  }

  open(attempt) {
    this.code = makeCode();
    this.onStatus?.('กำลังสร้างห้อง...');
    const peer = new Peer(PEER_PREFIX + this.code, PEER_OPTIONS);
    this.peer = peer;
    peer.on('open', () => { this.onStatus?.('ready', this.code); this.announce(); });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && attempt < 3) { peer.destroy(); this.open(attempt + 1); return; }
      if (e.type === 'peer-unavailable') return;
      this.onStatus?.('error', `ออนไลน์ไม่ได้ (${e.type}) — ยังเล่นกับบอทได้`);
    });
    peer.on('disconnected', () => { if (!this.closed) peer.reconnect(); });
    peer.on('connection', (conn) => {
      conn.on('data', (m) => {
        if (m && m.t === 'hello' && !this.conns.has(conn.peer)) {
          const name = cleanName(m.name);
          if (!this.server.whitelist.has(name.toLowerCase()) && (this.banned.has(conn.peer) || this.banned.has('name:' + name.toLowerCase()))) {
            conn.send({ t: 'kicked', reason: 'ถูกแบนจากห้องนี้' }); setTimeout(() => conn.close(), 500); return;
          }
          // everyone in a room must run the same build, or the game goes out of sync
          const v = String(m.v ?? 'old');
          if (v !== VERSION && v !== 'dev' && VERSION !== 'dev') {
            conn.send({ t: 'badver', mine: v, room: VERSION }); setTimeout(() => conn.close(), 800); return;
          }
          if (this.conns.size >= 7) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); return; }
          this.conns.set(conn.peer, conn);
          conn.adminNonce = makeNonce();   // one-time challenge: only the real admin key can sign it
          conn.send({ t: 'welcome', id: conn.peer, code: this.code, n: conn.adminNonce });
          const np = this.server.addPlayer(conn.peer, name, COLORS.includes(m.color) ? m.color : COLORS[0]);
          np.rod = m.rod === 1; np.whipOk = m.whip === 1;
        } else if (m && m.t === 'adminProof' && this.conns.has(conn.peer)) {
          const n = conn.adminNonce; conn.adminNonce = null;   // each challenge works once
          verifyAdmin(n, m.sig).then((ok) => {
            if (!this.server.players.has(conn.peer)) return;
            if (ok) this.server.setAdmin(conn.peer);
            else this.server.violation(this.server.players.get(conn.peer), 'ปลอมเป็นแอดมิน', 6);
          });
        } else if (this.conns.has(conn.peer)) {
          this.server.onMessage(conn.peer, m);
        }
      });
      const drop = () => { if (this.conns.delete(conn.peer)) this.server.removePlayer(conn.peer); };
      conn.on('close', drop);
      conn.on('error', drop);
    });
  }

  // tell the admin's room list (if an admin has it open) that this room exists; every 20 s
  announce() {
    clearTimeout(this.annT);
    if (this.closed || !this.peer || this.peer.destroyed) return;
    const lb = this.lobby;
    if (!lb || !lb.open) {
      if (lb) lb.close();
      const c = this.peer.connect(LOBBY, { serialization: 'json', reliable: true });
      this.lobby = c;
      c.on('open', () => { c.nonce = makeNonce(); c.send({ t: 'lobbyHello', n: c.nonce }); });
      c.on('data', (m) => {
        if (!m || m.t !== 'lobbyProof' || c.verified) return;
        const n = c.nonce; c.nonce = null;   // the challenge works once
        verifyAdmin(n, m.sig).then((ok) => { if (ok) { c.verified = true; this.sendRoom(); } else c.close(); });
      });
      c.on('close', () => { if (this.lobby === c) this.lobby = null; });
      c.on('error', () => {});
    } else if (lb.verified) this.sendRoom();
    this.annT = setTimeout(() => this.announce(), 20000);
  }

  sendRoom() {
    const ps = [...this.server.players.values()];
    try {
      this.lobby.send({ t: 'room', code: this.code, host: this.server.players.get(this.localId)?.name || '?', n: ps.filter((p) => !p.bot).length, bots: ps.filter((p) => p.bot).length, map: `${MAPS[mapIndex].emoji} ${MAPS[mapIndex].name}`, v: VERSION });
    } catch (e) { /* gone */ }
  }

  route(to, msg) {
    if (to === null) {
      this.onMessage(msg);
      for (const c of this.conns.values()) if (c.open) c.send(msg);
    } else if (to === this.localId) this.onMessage(msg);
    else { const c = this.conns.get(to); if (c && c.open) c.send(msg); }
  }

  send(msg) { this.server.onMessage(this.localId, msg); }
  addBot() { this.server.addBot(); }
  toggleWhitelist(id) { const p = this.server.players.get(id); if (p) this.server.setWhitelist(id, !this.server.whitelist.has(p.name.toLowerCase())); }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    for (const c of this.conns.values()) c.close();
    this.peer?.destroy();
  }
}

// Client: connects to a host by room code.
export class ClientNet {
  constructor({ code, name, color, onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.code = code.toUpperCase();
    this.localId = null;
    onStatus?.('กำลังเชื่อมต่อ...');
    const peer = new Peer(PEER_OPTIONS);
    this.peer = peer;
    peer.on('open', () => {
      const conn = peer.connect(PEER_PREFIX + this.code, { serialization: 'json', reliable: true });
      this.conn = conn;
      const timeout = setTimeout(() => { if (!this.localId) onStatus?.('error', 'เชื่อมต่อไม่สำเร็จ ลองใหม่อีกครั้ง'); }, 15000);
      conn.on('open', () => conn.send({ t: 'hello', name, color, v: VERSION, rod: rodUnlocked() ? 1 : 0, whip: whipUnlocked() ? 1 : 0 }));
      conn.on('data', (m) => {
        if (m.t === 'welcome') {
          clearTimeout(timeout); this.localId = m.id; onStatus?.('ready', this.code);
          if (m.n) signAdmin(m.n).then((sig) => { if (sig) conn.send({ t: 'adminProof', sig }); });   // only if this device has the admin key
        }
        else if (m.t === 'full') onStatus?.('error', 'ห้องเต็มแล้ว');
        else if (m.t === 'badver') { this.closed = true; onStatus?.('error', `เวอร์ชันเกมไม่ตรงกับหัวห้อง (คุณ v${m.mine} • ห้อง v${m.room})\nทั้งสองคนต้องโหลดเกมเวอร์ชันล่าสุด`); }
        this.onMessage(m);
      });
      conn.on('close', () => { if (!this.closed) onStatus?.('error', 'หลุดจากห้อง (เจ้าของห้องออกแล้ว?)'); });
    });
    peer.on('error', (e) => {
      onStatus?.('error', e.type === 'peer-unavailable' ? 'ไม่พบห้องนี้ ตรวจรหัสอีกครั้ง' : `เชื่อมต่อไม่ได้ (${e.type})`);
    });
  }

  send(msg) { if (this.conn && this.conn.open) this.conn.send(msg); }
  addBot() {}
  close() { this.closed = true; this.peer?.destroy(); }
}

// The admin's room list. Owns the lobby peer id; every room in the world that is running this
// version keeps trying to reach it and reports its code once the lobby proves it is the admin.
export class Lobby {
  constructor(onList, onStatus) {
    this.rooms = new Map();
    this.peer = new Peer(LOBBY, PEER_OPTIONS);
    this.peer.on('open', () => onStatus('open'));
    this.peer.on('error', (e) => onStatus(e.type === 'unavailable-id' ? 'busy' : 'error', e.type));
    this.peer.on('disconnected', () => { if (!this.closed) this.peer.reconnect(); });
    this.peer.on('connection', (conn) => {
      conn.on('data', (m) => {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'lobbyHello' && typeof m.n === 'string') signAdmin(m.n).then((sig) => sig && conn.send({ t: 'lobbyProof', sig }));
        if (m.t === 'room' && typeof m.code === 'string') {
          this.rooms.set(conn.peer, { code: cleanName(m.code).slice(0, 5), host: cleanName(m.host), n: +m.n || 0, bots: +m.bots || 0, map: String(m.map || '').slice(0, 30), v: String(m.v || '').slice(0, 10), seen: Date.now() });
          onList(this.list());
        }
      });
      conn.on('close', () => { this.rooms.delete(conn.peer); onList(this.list()); });
    });
    this.tidy = setInterval(() => {   // rooms that stopped reporting are gone
      for (const [k, r] of this.rooms) if (Date.now() - r.seen > 65000) this.rooms.delete(k);
      onList(this.list());
    }, 10000);
  }
  list() { return [...this.rooms.values()].sort((a, b) => b.n - a.n); }
  close() { this.closed = true; clearInterval(this.tidy); this.peer?.destroy(); }
}
