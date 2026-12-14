// Authoritative game logic. Runs only on the host's phone (or in solo mode).
// Clients own their movement; the host owns HP, items, cooldowns, deaths and hazards.
import { ITEMS, ITEM_KEYS, FIRST_ITEM, MAX_HP, PUNCH, RESPAWN_TIME, BASE_SPEED, JUMP_V, HEIGHT, MAP_TIME, VOTE_TIME, TRACTOR, ROD_T, BOSS, GIFTS } from './config.js';
import { Lair } from './boss.js';
import { AntiCheat } from './anticheat.js';
import { stepBody, randomSpawn, groundAt, inShade, raycast, pushOutOfTractor, TREES, SHELTERS, MAPS, setMap, mapIndex, arena, lamps, inBunker, zoneAt, pond, inPond, HATCHES, BUNKER, BUNKER_EXIT, HATCH_TOP } from './world.js';

const now = () => performance.now() / 1000;
const BOT_NAMES = ['บอทสมชาย', 'บอทมานี', 'บอทปิติ', 'บอทชูใจ', 'บอทวีระ'];
let nextEnt = 1;

export class Server {
  constructor(send) {
    this.send = send;          // send(toId | null, msg)  null = everyone
    this.players = new Map();
    this.tnts = [];
    this.buses = [];
    this.shrimps = []; this.bigFish = [];   // admin's shrimp meat and the fish it calls
    this.pending = [];         // delayed actions {at, fn}
    this.snapTimer = 0;
    setMap(0);
    this.mapEnd = now() + MAP_TIME;
    this.voting = false;
    this.votes = new Map();     // playerId -> map index
    this.ac = new AntiCheat((p, reason, pts) => this.violation(p, reason, pts));
    this.onKick = null;         // set by the network layer: (playerId, reason) => void
    this.whitelist = new Set(); // lower-case names the host trusts: anti-cheat skips them
    this.onWhitelist = null;    // (names[]) => void, lets the network layer save the list
    this.tractor = null;
    this.spawnTractor();
    this.lair = new Lair(this);   // the frozen pond and SCP-5650
    this.resetGifts();
  }

  zone(p) { return zoneAt(p.pos.x, p.pos.z); }

  // ---------- tractor ----------
  // drops from the sky whenever a map starts; anyone can get in and drive it
  spawnTractor() {
    if (this.tractor?.driver) this.leaveTractor(this.players.get(this.tractor.driver), false);
    const sp = randomSpawn(TRACTOR.radius + 1);
    this.tractor = {
      p: { x: sp.x, y: TRACTOR.dropHeight, z: sp.z }, v: { x: 0, y: 0, z: 0 }, onGround: false,
      r: TRACTOR.radius, step: TRACTOR.stepUp,
      ry: Math.random() * Math.PI * 2, rx: 0, rz: 0, spin: null,
      driver: 0, falling: true, hits: new Map(),
    };
    this.feed('🚜 รถไถตกลงมาจากฟ้า!');
  }

  driverSeat(p) { return { x: p.pos.x, y: p.pos.y + TRACTOR.seat[1], z: p.pos.z }; }

  enterTractor(p) {
    const tr = this.tractor;
    if (!tr || tr.driver || tr.falling || tr.spin || p.dead || now() < p.stunUntil || this.pawn(p) || p.grabbedBy || p.grabbing || p.nuke || p.act === 'nuke') return;
    if (Math.hypot(p.pos.x - tr.p.x, p.pos.z - tr.p.z) > TRACTOR.enterRange || Math.abs(p.pos.y - tr.p.y) > 2.5) return;
    tr.driver = p.id; p.drv = true; p.cr = p.sc = false;
    tr.v = { x: 0, y: 0, z: 0 };
    p.pos = { ...tr.p }; p.ry = tr.ry;
    this.ac.grace(p, now(), 1.5);
    this.send(p.id, { t: 'veh', on: 1, p: [tr.p.x, tr.p.y, tr.p.z], ry: tr.ry });
    this.fx({ k: 'say', id: p.id, s: '🚜 ขับรถไถ!' });
  }

  // tp: put the driver back on the ground beside the tractor
  leaveTractor(p, tp = true) {
    const tr = this.tractor;
    if (tr && p && tr.driver === p.id) tr.driver = 0;
    if (!p || !p.drv) return;
    p.drv = false;
    this.send(p.id, { t: 'veh', on: 0 });
    if (!tr || !tp) return;
    const sx = Math.cos(tr.ry), sz = -Math.sin(tr.ry);   // the tractor's left side
    for (const k of [1, -1, 0]) {
      const x = tr.p.x + sx * 2.4 * k - Math.sin(tr.ry) * (k ? 0 : 4), z = tr.p.z + sz * 2.4 * k - Math.cos(tr.ry) * (k ? 0 : 4);
      if (Math.abs(x) < arena - 1 && Math.abs(z) < arena - 1 && groundAt(x, z, tr.p.y + 0.5, 0.5) <= tr.p.y + 0.5) { p.pos = { x, y: groundAt(x, z, tr.p.y + 0.5, 0.5), z }; break; }
    }
    p.v = { x: 0, y: 0, z: 0 };
    this.teleport(p);
  }

  tickTractor(dt) {
    const tr = this.tractor;
    if (!tr) return;
    const t = now();
    const d = tr.driver && this.players.get(tr.driver);
    if (tr.driver && (!d || d.dead)) tr.driver = 0;
    let vx, vz;
    if (d) {
      // the driver's phone drives; the host follows the position it reports
      vx = (d.pos.x - tr.p.x) / dt; vz = (d.pos.z - tr.p.z) / dt;
      tr.p = { ...d.pos }; tr.ry = d.vry ?? tr.ry; tr.v = { x: 0, y: 0, z: 0 };
    } else {
      const wasAir = !tr.onGround, vy = tr.v.y;
      if (tr.onGround && !tr.spin) { const f = Math.max(0, 1 - dt * 3); tr.v.x *= f; tr.v.z *= f; }
      stepBody(tr, dt);
      vx = tr.v.x; vz = tr.v.z;
      if (tr.spin) { tr.rx += tr.spin.x * dt; tr.rz += tr.spin.z * dt; tr.ry += tr.spin.y * dt; }
      if (wasAir && tr.onGround) {
        if (tr.falling || vy < -14) this.tractorLanded(tr);
        tr.falling = false;
        if (tr.spin) { tr.spin = null; tr.rx = 0; tr.rz = 0; tr.v.x *= 0.3; tr.v.z *= 0.3; }
      }
    }
    // ploughing: whoever is just in front of (or behind, when reversing) the moving tractor
    const sp = Math.hypot(vx, vz);
    if (sp > TRACTOR.plowSpeed && Number.isFinite(sp) && !tr.spin && !tr.falling) {
      const c = Math.cos(tr.ry), s = Math.sin(tr.ry);
      const dir = Math.sign(vx * s + vz * c) || 1;   // +1 forwards, -1 reversing
      const [hw, hl] = TRACTOR.half;
      for (const o of this.players.values()) {
        if (o.dead || o.drv || o.id === tr.driver || (tr.hits.get(o.id) || 0) > t) continue;
        if (Math.abs(o.pos.y - tr.p.y) > 2) continue;
        const dx = o.pos.x - tr.p.x, dz = o.pos.z - tr.p.z;
        const lx = dx * c - dz * s, lz = (dx * s + dz * c) * dir;   // tractor space, +lz = the way it goes
        if (Math.abs(lx) > hw + 0.6 || lz < hl - 0.6 || lz > hl + 1.4) continue;
        tr.hits.set(o.id, t + TRACTOR.plowEvery);
        o.stunUntil = t + TRACTOR.stun; o.stunWhy = 'plow';
        // shove them along a bit faster than the tractor so they stay in front of the blade
        const k = 1.25 + 4 / Math.max(sp, 1);
        this.damage(o, TRACTOR.plowDamage, d || null, '🚜', { x: vx * k + (lx > 0 ? 1 : -1) * (c * 0.8), y: 2.5, z: vz * k - (lx > 0 ? 1 : -1) * (s * 0.8) });
        if (o.dead && !d) this.feed(`${o.name} โดนรถไถไถ 🚜`);
      }
    }
  }

  // landed from the sky (or from being blown away): squash whoever is underneath
  tractorLanded(tr) {
    this.fx({ k: 'tractorLand', p: [tr.p.x, tr.p.y, tr.p.z] });
    for (const o of this.players.values()) {
      if (o.dead || o.drv) continue;
      if (Math.hypot(o.pos.x - tr.p.x, o.pos.z - tr.p.z) < TRACTOR.crushRadius && Math.abs(o.pos.y - tr.p.y) < 3) {
        this.damage(o, TRACTOR.crushDamage, null, '🚜', null, true);
        if (o.dead) this.feed(`${o.name} โดนรถไถทับ 🚜`);
      }
    }
  }

  // the school bus hit the tractor: it flies away and the driver falls out
  blowTractor(dir, side) {
    const tr = this.tractor;
    const d = tr.driver && this.players.get(tr.driver);
    if (d) this.leaveTractor(d, false);
    tr.v = { x: dir.x * 26 + side.x * 7, y: 23, z: dir.z * 26 + side.z * 7 };
    tr.p.y += 0.2; tr.onGround = false;
    tr.spin = { x: (Math.random() - 0.5) * 10, y: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 10 };
    this.fx({ k: 'tractorHit', p: [tr.p.x, tr.p.y + 1.5, tr.p.z] });
    this.feed('🚌💥🚜 รถไถปลิว!');
  }

  // ---------- whitelist (host's trusted friends) ----------
  trusted(p) { return p.id === 'host' || this.whitelist.has(p.name.toLowerCase()); }

  setWhitelist(id, on) {
    const p = this.players.get(id);
    if (!p || p.bot || p.id === 'host') return;
    const key = p.name.toLowerCase();
    if (on) this.whitelist.add(key); else this.whitelist.delete(key);
    if (on) { p.ac.score = 0; this.ac.grace(p, now(), 1); }
    this.feed(on ? `⭐ ${p.name} อยู่ในไวท์ลิสต์ (ไม่ถูกตรวจโปร)` : `${p.name} ถูกเอาออกจากไวท์ลิสต์`);
    this.onWhitelist?.([...this.whitelist]);
  }

  // ---------- anti-cheat ----------
  violation(p, reason, pts) {
    if (p.bot || this.trusted(p) || !this.players.has(p.id)) return;
    p.ac.score += pts;
    this.send(p.id, { t: 'cheat', reason });
    if (this.ac.shouldKick(p)) this.kick(p, reason);
  }

  kick(p, reason) {
    this.feed(`🚫 ${p.name} ถูกเตะออก (ใช้โปร: ${reason})`);
    this.onKick?.(p.id, reason, p.name);
    this.removePlayer(p.id, true);
  }

  // ---------- nuclear bunker ----------
  inBunker(p) { return inBunker(p.pos.x, p.pos.z); }
  // which hatch p stands on (or -1)
  hatchAt(p) {
    for (let i = 0; i < HATCHES.length; i++) {
      const [x, z] = HATCHES[i];
      if (Math.hypot(p.pos.x - x, p.pos.z - z) < 2.3 && p.pos.y < HATCH_TOP + 1.2) return i;
    }
    return -1;
  }
  // climb down a hatch into the bunker, or up the ladder back out of it
  useBunker(p) {
    if (p.dead || p.drv || p.grabbedBy || p.grabbing || p.nuke || p.act === 'nuke' || now() < p.stunUntil || this.pawn(p)) return;
    if (this.inBunker(p)) {
      if (Math.hypot(p.pos.x - BUNKER_EXIT.x, p.pos.z - BUNKER_EXIT.z) > 2.6) return;
      const [hx, hz] = HATCHES[p.hatch] || HATCHES[Math.floor(Math.random() * HATCHES.length)];
      let spot = { x: hx, y: HATCH_TOP, z: hz };
      for (const [dx, dz] of [[0, 2.4], [2.4, 0], [0, -2.4], [-2.4, 0]]) {   // step off beside the hatch
        if (groundAt(hx + dx, hz + dz, Infinity, 0.45) < 0.3) { spot = { x: hx + dx, y: 0, z: hz + dz }; break; }
      }
      p.pos = spot;
      this.fx({ k: 'hatch', id: p.id, p: [hx, HATCH_TOP, hz] });
    } else {
      const i = this.hatchAt(p);
      if (i < 0) return;
      p.hatch = i;
      this.fx({ k: 'hatch', id: p.id, p: [HATCHES[i][0], HATCH_TOP, HATCHES[i][1]] });
      p.pos = { x: BUNKER_EXIT.x + (Math.random() - 0.5) * 3, y: 0, z: BUNKER_EXIT.z - 3.2 };
      p.ry = Math.PI;
      if (p.ai) p.ai.stayUntil = now() + 10 + Math.random() * 20;
    }
    p.v = { x: 0, y: 0, z: 0 };
    if (p.bot) this.ac.grace(p, now(), 1); else this.teleport(p, 1.5);
  }

  // the host moved this player itself: tell the client and relax the movement checks briefly
  teleport(p, grace = 2.5) {
    this.send(p.id, { t: 'tp', p: [p.pos.x, p.pos.y, p.pos.z] });
    this.ac.grace(p, now(), grace);
  }

  // ---------- map rotation ----------
  voteCounts() {
    const c = MAPS.map(() => 0);
    for (const [id, m] of this.votes) if (this.players.has(id)) c[m]++;
    return c;
  }

  changeMap() {
    const c = this.voteCounts(), best = Math.max(...c);
    let pick;
    if (best === 0) {                       // nobody voted: random other map
      const others = MAPS.map((_, i) => i).filter(i => i !== mapIndex);
      pick = others[Math.floor(Math.random() * others.length)];
    } else {                                // most votes wins, ties broken at random
      const top = c.map((n, i) => (n === best ? i : -1)).filter(i => i >= 0);
      pick = top[Math.floor(Math.random() * top.length)];
    }
    setMap(pick);
    this.voting = false; this.votes.clear();
    this.mapEnd = now() + MAP_TIME;
    this.tnts = []; this.buses = []; this.shrimps = []; this.bigFish = [];
    for (const p of this.players.values()) if (p.drv) this.leaveTractor(p, false);
    this.fx({ k: 'map', i: pick });
    this.feed(`🗺️ เปลี่ยนแมพ: ${MAPS[pick].emoji} ${MAPS[pick].name}`);
    this.lair.reset();
    this.resetGifts();
    for (const p of this.players.values()) {
      this.release(p); p.grabbedBy = 0; p.nuke = null; p.fight = null; p.eaten = null;
      p.pos = randomSpawn(); p.v = { x: 0, y: 0, z: 0 };
      this.teleport(p);
    }
    this.spawnTractor();
  }

  // ---------- players ----------
  addPlayer(id, name, color, bot = false) {
    const sp = randomSpawn();
    const p = {
      id, name: String(name || 'Player').slice(0, 12), color, bot,
      pos: sp, v: { x: 0, y: 0, z: 0 }, onGround: true, ry: 0, mv: 0,
      hp: MAX_HP, dead: false, respawnAt: 0,
      item: FIRST_ITEM, cd: {}, punchAt: 0,
      act: '', actUntil: 0, waterUntil: 0, drunkUntil: 0,
      maskUntil: 0, sadUntil: 0, rageUntil: 0, regenUntil: 0,
      shameUntil: 0, hair: -1, shavedBy: null, nuke: null,
      grabbedBy: 0, grabbing: 0, grabAt: 0,
      kills: 0, deaths: 0,
      ai: { next: 0, dir: 0, jumpAt: 0 },
    };
    this.players.set(id, p);
    this.ac.reset(p, now());
    this.send(id, { t: 'tp', p: [sp.x, sp.y, sp.z] });
    this.feed(`${p.name} เข้าร่วม`);
    return p;
  }

  addBot() {
    const id = 'bot' + nextEnt++;
    const n = [...this.players.values()].filter(p => p.bot).length;
    this.addPlayer(id, BOT_NAMES[n % BOT_NAMES.length], ['#ff8a00', '#c056ff', '#00d5d5', '#33cc66', '#ffcc00'][n % 5], true);
  }

  removePlayer(id, quiet = false) {
    const p = this.players.get(id);
    if (!p) return;
    this.release(p);
    this.leaveTractor(p, false);
    for (const o of this.players.values()) if (o.grabbing === id) { o.grabbing = 0; }
    this.players.delete(id);
    if (!quiet) this.feed(`${p.name} ออกจากห้อง`);
  }

  feed(msg) { this.send(null, { t: 'feed', msg }); }
  fx(msg) { msg.t = 'fx'; this.send(null, msg); }

  // ---------- messages from clients ----------
  onMessage(id, m) {
    const p = this.players.get(id);
    if (!p || !m || typeof m !== 'object') return;
    const t = now();
    if (!p.bot && !this.ac.rate(p, t)) return;          // flood protection
    switch (m.t) {
      case 'st': {
        if (!Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(Number.isFinite)) return;
        const ry = Number(m.ry);
        if (Number.isFinite(ry)) p.ry = ry;
        p.mv = Math.max(0, Math.min(8, Number(m.mv) || 0)); p.onGround = !!m.g;
        p.cr = !!m.cr && p.item === 'rifle' && !p.drv && !this.pawn(p); p.sc = !!m.sc && p.item === 'rifle' && !p.drv && !this.pawn(p);   // crouching / scoped
        if (p.drv) { const vr = Number(m.vr); if (Number.isFinite(vr)) p.vry = vr; }   // tractor heading
        if (p.grabbedBy || p.dead) return;               // the host positions these players itself
        const q = { x: m.p[0], y: m.p[1], z: m.p[2] };
        const ok = this.trusted(p) ? q : this.ac.checkMove(p, q, t, {
          rage: t < p.rageUntil, water: t < p.waterUntil, nuke: !!p.nuke || p.act === 'nuke' || !!p.eaten, dead: p.dead, drive: !!p.drv,
        });
        if (ok) p.pos = ok;
        else if (t - (p.ac.lastFix || 0) > 0.3) {         // pull the cheater back to the last good spot
          p.ac.lastFix = t;
          p.pos = { ...p.ac.last };
          this.send(id, { t: 'tp', p: [p.pos.x, p.pos.y, p.pos.z] });
        }
        break;
      }
      case 'atk': this.attack(p); break;
      case 'use': this.useItem(p, m); break;
      case 'bunker': this.useBunker(p); break;
      case 'claimRod': this.claimRod(p); break;
      case 'openGift': this.openGift(p); break;
      case 'reload': this.akReload(p); break;
      case 'admin':
        // only a player who proved they hold the admin key (see admin.js) may use it; anyone
        // else sending it is trying to cheat
        if (!p.admin) { this.violation(p, 'พยายามใช้คำสั่งแอดมิน', 4); break; }
        this.admin(p, m);
        break;
      case 'veh': if (p.drv) this.leaveTractor(p); else this.enterTractor(p); break;
      case 'vote':
        if (Number.isInteger(m.m) && m.m >= 0 && m.m < MAPS.length) { if (this.voting) this.votes.set(id, m.m); }
        else this.violation(p, 'ส่งคำสั่งปลอม', 3);
        break;
      default:
        // items, HP, kills and cooldowns can only be changed by the host. A client sending any
        // other command (e.g. "give me the nuke", "set hp") is trying to cheat.
        this.violation(p, 'พยายามเสกของ/ส่งคำสั่งปลอม', 4);
    }
  }

  fwd(p) { return { x: Math.sin(p.ry), z: Math.cos(p.ry) }; }

  // nobody can touch you while drunk (grapes)
  immune(o) { return now() < o.drunkUntil; }

  canAct(p) { return !p.dead && !p.grabbedBy && !p.eaten && now() >= p.actUntil && !(now() < p.stunUntil) && !this.pawn(p); }

  // King Chess: turned into a pawn (walk and jump only)
  pawn(p) { return now() < (p.pawnUntil || 0); }

  // punch, or with the water buff: grab / throw
  attack(p) {
    const t = now();
    if (p.dead || p.grabbedBy || p.drv || p.eaten || t < p.punchAt || t < p.stunUntil || this.pawn(p) || p.act === 'ignite' || p.act === 'wrap') return;   // stunned / pawn: can't hit
    p.punchAt = t + PUNCH.cooldown;
    if (p.grabbing) { this.throwHeld(p); return; }
    const f = this.fwd(p);
    const buffed = t < p.waterUntil;
    if (this.zone(p) === 'reef') { this.attackBoss(p, t, buffed); return; }   // down there you only fight the fish
    if (buffed) {
      const target = this.findTarget(p, f, ITEMS.water.grabRange, 0.4);
      if (target) {
        p.grabbing = target.id; p.grabAt = t;
        target.grabbedBy = p.id;
        this.release(target);
        this.setAct(p, 'grab', 0.4);
        this.fx({ k: 'grab', a: p.id, b: target.id });
        return;
      }
    }
    if (p.item === 'whip') { this.lash(p); return; }
    const sword = p.item === 'sword', sw = ITEMS.sword;
    this.setAct(p, sword ? 'swing' : 'punch', sword ? 0.3 : 0.25);
    if (sword) this.fx({ k: 'swing', id: p.id });
    if (sword) {   // diamond sword: no skill, just a big knockback hit
      const target = this.findTarget(p, f, sw.range, 0.2);
      const dmg = t < p.rageUntil ? Math.max(sw.damage, ITEMS.mask.punchDamage) : sw.damage;
      if (target) this.damage(target, dmg, p, '🗡️', { x: f.x * sw.knock, y: sw.knockUp, z: f.z * sw.knock });
      return;
    }
    const king = t < (p.kingUntil || 0);
    const target = this.findTarget(p, f, buffed ? 4 : PUNCH.range, 0.3, king);
    let dmg = t < p.rageUntil ? ITEMS.mask.punchDamage : PUNCH.damage;
    if (king) dmg += ITEMS.king.punchBonus;
    if (target) this.damage(target, dmg, p, king ? '♚' : t < p.rageUntil ? '😡' : '👊', { x: f.x * PUNCH.knock, y: 4, z: f.z * PUNCH.knock }, false, king);
  }

  // ---------- the barbed whip ----------
  // a lash: the crack lands a moment after the swing starts (matches the animation and sound)
  lash(p) {
    const W = ITEMS.whip, t = now();
    p.punchAt = t + W.lashCd;
    this.setAct(p, 'lash', 0.5);
    this.fx({ k: 'lash', id: p.id });
    this.later(W.hitAt, () => {
      if (p.dead || !this.players.has(p.id) || p.item !== 'whip') return;
      if (this.zone(p) === 'reef') { if (this.lair.canHit(p, W.range, 0.4)) this.lair.hurtBoss(p, W.damage); return; }
      const f = this.fwd(p), o = this.findTarget(p, f, W.range, 0.5);
      if (!o) return;
      this.damage(o, W.damage, p, '🪢', { x: f.x * 4, y: 3, z: f.z * 4 });
      if (now() < (p.whipElecUntil || 0)) this.shock(o, p);
      else if (now() < (p.whipFireUntil || 0)) this.burn(o, p);
    });
  }

  // ---------- AK-47 ----------
  giveAmmo(p) { if (p.item === 'ak') { p.ammo = ITEMS.ak.mag; p.reserve = ITEMS.ak.reserve; p.reloadUntil = 0; p.akSpread = 0; } }

  // one shot: the shooter says where they aim, the host adds a little spread (more while spraying)
  akFire(p, m) {
    const A = ITEMS.ak, t = now();
    if (p.dead || p.grabbedBy || p.eaten || t < (p.stunUntil || 0) || this.pawn(p) || t < (p.reloadUntil || 0)) return;
    if (t < (p.akNext || 0) - 0.03) return;                 // fire rate (a little slack for network jitter)
    if (!(p.ammo > 0)) { this.akReload(p); return; }
    const d = m && m.d;
    if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite)) return;
    const l = Math.hypot(d[0], d[1], d[2]);
    if (l < 1e-3) return;
    p.akNext = Math.max(t, (p.akNext || 0)) + A.rate;
    if (t - (p.akLast || 0) > 0.35) p.akSpread = 0;         // let go of the trigger: back to accurate
    p.akLast = t;
    const sp = Math.min(A.maxSpread, A.spread + (p.akSpread || 0));
    p.akSpread = (p.akSpread || 0) + A.bloom;
    const dir = { x: d[0] / l + (Math.random() - 0.5) * 2 * sp, y: d[1] / l + (Math.random() - 0.5) * 2 * sp, z: d[2] / l + (Math.random() - 0.5) * 2 * sp };
    const dl = Math.hypot(dir.x, dir.y, dir.z); dir.x /= dl; dir.y /= dl; dir.z /= dl;
    p.ammo--;
    const eye = { x: p.pos.x, y: p.pos.y + 1.55, z: p.pos.z };
    const bodies = [], reef = this.zone(p) === 'reef';
    for (const o of this.players.values()) {
      if (o === p || o.dead || reef) continue;
      if (o.drv) { const st = this.driverSeat(o); bodies.push({ id: o.id, x: st.x, y: st.y - 0.2, z: st.z, h: 1.3 }); }
      else bodies.push({ id: o.id, x: o.pos.x, y: o.pos.y, z: o.pos.z, h: o.cr ? ITEMS.rifle.crouchHeight : HEIGHT });
    }
    const r = raycast(eye, dir, A.range, bodies);
    const fishAt = reef ? this.lair.rayHit(eye, dir) : Infinity;
    if (fishAt < r.t) { r.t = fishAt; r.id = null; }
    const end = { x: eye.x + dir.x * r.t, y: eye.y + dir.y * r.t, z: eye.z + dir.z * r.t };
    this.fx({ k: 'ak', id: p.id, b: [end.x, end.y, end.z].map((v) => +v.toFixed(2)), hit: r.id ? 1 : 0 });
    if (r.id) this.damage(this.players.get(r.id), A.damage, p, '🔫', { x: dir.x * 1.2, y: 0.6, z: dir.z * 1.2 });
    else if (fishAt === r.t) this.lair.hurtBoss(p, A.damage, end);
    if (p.ammo <= 0) this.akReload(p);                       // empty: reload by itself
  }

  akReload(p) {
    const A = ITEMS.ak, t = now();
    if (p.item !== 'ak' || p.dead || t < (p.reloadUntil || 0) || p.ammo >= A.mag || !(p.reserve > 0)) return;
    const empty = !(p.ammo > 0), until = t + A.reloadTime;
    p.reloadUntil = until;
    this.fx({ k: 'akReload', id: p.id, empty: empty ? 1 : 0 });
    this.later(A.reloadTime, () => {
      if (p.reloadUntil !== until || p.dead || p.item !== 'ak') return;
      const n = Math.min(A.mag - p.ammo, p.reserve);
      p.ammo += n; p.reserve -= n; p.reloadUntil = 0;
    });
  }

  // a burning lash: set alight; three in a row and the whip ties them up and burns harder
  burn(o, from) {
    const W = ITEMS.whip, t = now();
    if (o.dead || this.immune(o) || this.pawn(o) || this.zone(o) === 'reef') return;
    o.burnUntil = Math.max(o.burnUntil || 0, t + W.burnTime); o.burnBy = from.id;
    if (t - (o.whipHitAt || 0) > W.bindWindow) o.whipHits = 0;
    o.whipHits = (o.whipHits || 0) + 1; o.whipHitAt = t;
    if (o.whipHits >= W.bindHits) {
      o.whipHits = 0;
      o.boundUntil = t + W.bindTime; o.stunUntil = Math.max(o.stunUntil || 0, t + W.bindTime); o.stunWhy = 'bind';
      o.heavyUntil = t + W.heavyTime; o.burnUntil = Math.max(o.burnUntil, t + W.heavyTime);
      this.release(o);
      this.fx({ k: 'bound', id: o.id, by: from.id });
      this.feed(`🪢🔥 ${from.name} มัด ${o.name} ด้วยแส้ไฟ!`);
    }
  }

  // an electric lash: a shock that jumps on to whoever is standing near the victim (and on)
  shock(o, from) {
    const W = ITEMS.whip, t = now(), hit = [o.id];
    const zap = (q, dmg, stun) => {
      this.damage(q, dmg, from, '⚡', null);
      if (q.dead || this.immune(q) || this.pawn(q)) return;
      q.stunUntil = Math.max(q.stunUntil || 0, t + stun); q.stunWhy = 'shock';
    };
    zap(o, W.shockDamage, W.shockStun);
    let cur = o;
    for (let k = 0; k < W.chainMax; k++) {
      let next = null, nd = W.chainRange;
      for (const q of this.players.values()) {
        if (q === from || q.dead || hit.includes(q.id) || this.zone(q) !== this.zone(cur)) continue;
        const d = Math.hypot(q.pos.x - cur.pos.x, q.pos.y - cur.pos.y, q.pos.z - cur.pos.z);
        if (d < nd) { nd = d; next = q; }
      }
      if (!next) break;
      hit.push(next.id);
      zap(next, W.chainDamage, W.chainStun);
      cur = next;
    }
    this.fx({ k: 'shock', a: from.id, ids: hit });
    if (hit.length > 1) this.feed(`⚡ ${from.name} ช็อตต่อกัน ${hit.length} คน!`);
  }

  // in SCP-5650's reef: punches, the sword and the water-buff grab all land on the fish
  attackBoss(p, t, buffed) {
    const sword = p.item === 'sword', L = this.lair;
    this.setAct(p, sword ? 'swing' : 'punch', sword ? 0.3 : 0.25);
    if (sword) this.fx({ k: 'swing', id: p.id });
    const range = sword ? ITEMS.sword.range : buffed ? 4 : PUNCH.range;
    if (!L.canHit(p, range)) return;
    let dmg = sword ? ITEMS.sword.damage : PUNCH.damage;
    if (t < p.rageUntil) dmg = Math.max(dmg, ITEMS.mask.punchDamage);
    if (buffed && !sword && t > (p.liftSayAt || 0)) {   // the water buff grabs people, but this fish is too big to lift
      p.liftSayAt = t + 4;
      this.fx({ k: 'say', id: p.id, s: '💪 ยกไม่ขึ้น! ตบแทน' });
    }
    L.hurtBoss(p, dmg);
  }

  findTarget(p, f, range, minDot, hitsPawns = false) {
    if (this.zone(p) === 'reef') return null;   // nobody fights each other in the reef
    let best = null, bd = Infinity;
    for (const o of this.players.values()) {
      if (o === p || o.dead || o.grabbedBy || o.drv || this.immune(o)) continue;   // drivers sit out of reach
      if (this.pawn(o) && !hitsPawns) continue;                                    // only the King hits pawns
      const dx = o.pos.x - p.pos.x, dz = o.pos.z - p.pos.z, dy = o.pos.y - p.pos.y;
      const d = Math.hypot(dx, dz);
      if (d > range || Math.abs(dy) > 2.2) continue;
      const dot = d < 0.01 ? 1 : (dx * f.x + dz * f.z) / d;
      if (dot < minDot) continue;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  throwHeld(p) {
    const o = this.players.get(p.grabbing);
    p.grabbing = 0;
    if (!o) return;
    o.grabbedBy = 0;
    const f = this.fwd(p);
    this.setAct(p, 'throw', 0.35);
    // start it from the hand so it flies out in front
    o.pos = { x: p.pos.x + f.x * 2, y: p.pos.y + 2.5, z: p.pos.z + f.z * 2 };
    this.teleport(o, 3);
    this.damage(o, ITEMS.water.throwDamage, p, '🤾', { x: f.x * 20, y: 11, z: f.z * 20 }, true);
  }

  release(p) { // p lets go of whoever it holds
    if (!p.grabbing) return;
    const o = this.players.get(p.grabbing);
    if (o) o.grabbedBy = 0;
    p.grabbing = 0;
  }

  setAct(p, act, dur) { p.act = act; p.actUntil = now() + dur; }

  useItem(p, m) {
    if (p.drv) return;                                     // hands on the steering wheel
    if (p.item === 'ak') { this.akFire(p, m); return; }
    if (p.item === 'sword') { this.attack(p); return; }   // the item button swings too
    const t = now();
    if (!this.canAct(p) || p.grabbing) return;
    const it = ITEMS[p.item];
    if ((p.cd[p.item] || 0) > t) return;
    if ((p.item === 'nuke' || p.item === 'phone' || p.item === 'rod' || p.item === 'shrimp') && this.inBunker(p)) {   // no room for a bus or a rocket down here
      this.send(p.id, { t: 'fx', k: 'say', id: p.id, s: '🚫 ใช้ในบังเกอร์ไม่ได้' });
      return;
    }
    if (['nuke', 'phone', 'king', 'rod', 'shrimp'].includes(p.item) && this.zone(p) === 'reef') {   // no buses, nukes, pawns or rods underwater
      this.send(p.id, { t: 'fx', k: 'say', id: p.id, s: '🚫 ใช้ในบ่อปลาไม่ได้' });
      return;
    }
    let aim = null;
    if (p.item === 'rifle') {   // the shooter says where they aim; the host traces the bullet
      const d = m && m.d;
      if (!Array.isArray(d) || d.length !== 3 || !d.every(Number.isFinite)) return;
      const l = Math.hypot(d[0], d[1], d[2]);
      if (l < 1e-3) return;
      aim = { x: d[0] / l, y: d[1] / l, z: d[2] / l };
    }
    p.cd[p.item] = p.noCd ? t : t + it.cooldown;   // admins can switch their own cooldowns off
    const f = this.fwd(p);
    switch (p.item) {
      case 'tnt': {
        this.setAct(p, 'drop', 0.3);
        const e = { id: nextEnt++, owner: p.id, p: { x: p.pos.x + f.x * 0.9, y: p.pos.y + 1.1, z: p.pos.z + f.z * 0.9 }, v: { x: f.x * 3, y: 2.5, z: f.z * 3 }, onGround: false };
        this.tnts.push(e);
        this.fx({ k: 'tnt', id: e.id, p: [e.p.x, e.p.y, e.p.z], v: [e.v.x, e.v.y, e.v.z] });
        break;
      }
      case 'phone': {
        this.setAct(p, 'call', it.callTime);
        const target = { x: p.pos.x + f.x * it.distance, z: p.pos.z + f.z * it.distance };
        const dir = { x: f.z, z: -f.x };   // bus crosses in front of the caller
        const id = nextEnt++;
        // only the caller sees where the bus will come
        this.send(p.id, { t: 'fx', k: 'warn', id, p: [target.x, target.z], d: [dir.x, dir.z], time: it.callTime, len: it.busLen });
        this.later(it.callTime, () => {
          const start = { x: target.x - dir.x * it.busLen / 2, z: target.z - dir.z * it.busLen / 2 };
          this.buses.push({ id, owner: p.id, start, dir, t: 0, hit: new Set() });
          this.fx({ k: 'bus', id, p: [start.x, start.z], d: [dir.x, dir.z], speed: it.busSpeed, len: it.busLen });
        });
        break;
      }
      case 'rifle': this.shoot(p, aim); break;
      case 'king': this.chessKing(p); break;
      case 'whip': {
        // next to a street lamp: wrap the whip round the post, it comes back electric
        const lamp = this.zone(p) === 'surface' && lamps().find((l) => Math.hypot(l.x - p.pos.x, l.z - p.pos.z) < it.lampRange);
        if (lamp) {
          p.ry = Math.atan2(lamp.x - p.pos.x, lamp.z - p.pos.z);
          this.setAct(p, 'wrap', it.wrapTime);
          this.fx({ k: 'wrap', id: p.id, p: [lamp.x, lamp.z] });
          this.later(it.wrapTime, () => {
            if (p.dead || p.item !== 'whip' || !this.players.has(p.id)) return;
            p.whipElecUntil = now() + it.elecTime; p.whipFireUntil = 0;
            this.fx({ k: 'elec', id: p.id });
            this.fx({ k: 'say', id: p.id, s: '⚡ แส้ไฟฟ้า!' });
          });
          break;
        }
        // otherwise: three cracks on the ground, then the whip is on fire
        p.whipElecUntil = 0;
        this.setAct(p, 'ignite', it.igniteTime);
        this.fx({ k: 'ignite', id: p.id });
        this.later(it.igniteTime, () => {
          if (p.dead || p.item !== 'whip' || !this.players.has(p.id)) return;
          p.whipFireUntil = now() + it.fireTime;
          this.fx({ k: 'say', id: p.id, s: '🔥 แส้ติดไฟ!' });
        });
        break;
      }
      case 'rod': this.castRod(p); break;
      case 'shrimp': {   // thrown in an arc; see tickShrimp / fishSlam
        this.setAct(p, 'throw', 0.35);
        const e = { id: nextEnt++, owner: p.id, p: { x: p.pos.x + f.x * 0.8, y: p.pos.y + 1.6, z: p.pos.z + f.z * 0.8 }, v: { x: f.x * 13, y: 7, z: f.z * 13 } };
        this.shrimps.push(e);
        this.fx({ k: 'shrimp', id: e.id, p: [e.p.x, e.p.y, e.p.z], v: [e.v.x, e.v.y, e.v.z] });
        break;
      }
      case 'water':
        this.setAct(p, 'drink', it.drinkTime);
        p.waterUntil = t + it.drinkTime + it.buff;
        this.fx({ k: 'say', id: p.id, s: '💧 สดชื่น!' });
        break;
      case 'grapes':
        this.setAct(p, 'eat', it.eatTime);
        p.drunkUntil = t + it.buff;
        this.release(p);
        this.fx({ k: 'say', id: p.id, s: '🥴 เมาองุ่น!' });
        break;
      case 'clipper': {
        p.cd.clipper = 0; // the button just tries to shave whoever is close
        if (this.zone(p) === 'reef') {   // snip the fish's fins instead
          p.cd.clipper = t + 0.6;
          this.setAct(p, 'shave', 0.4);
          if (this.lair.canHit(p, it.range + 0.6)) this.lair.hurtBoss(p, 8);
          break;
        }
        let best = null, bd = it.range + 0.8;
        for (const o of this.players.values()) {
          const d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z);
          if (o !== p && d < bd && this.canShave(o)) { bd = d; best = o; }
        }
        if (best) this.shave(p, best);
        break;
      }
      case 'nuke': {
        this.setAct(p, 'nuke', it.riseTime + it.hangTime + it.fallTime);
        p.nuke = { t0: t, y0: p.pos.y, x: p.pos.x, z: p.pos.z };
        this.release(p);
        this.fx({ k: 'nuke', id: p.id, time: it.riseTime + it.hangTime + it.fallTime });
        this.feed(`☢️ ${p.name} กำลังทิ้งนิวเคลียร์!`);
        const launch = p.nuke;
        this.later(it.riseTime + it.hangTime + it.fallTime, () => {
          if (p.nuke !== launch) return;   // cancelled (turned into a pawn)
          p.nuke = null;
          if (!this.players.has(p.id) || p.dead) return;
          this.fx({ k: 'nukeboom', id: p.id, p: [p.pos.x, groundAt(p.pos.x, p.pos.z, p.pos.y + 0.5), p.pos.z], flash: it.flash });
          for (const o of this.players.values()) {
            if (o === p || o.dead) continue;
            if (this.inBunker(o)) { this.fx({ k: 'say', id: o.id, s: '😮‍💨 รอดในบังเกอร์!' }); continue; }
            if (this.zone(o) === 'reef') continue;   // deep under the ice
            o.hp = 0;
            this.kill(o, p, '☢️');
          }
        });
        break;
      }
      case 'mask': {
        this.setAct(p, 'wear', 0.6);
        const until = t + it.wearTime;
        p.maskUntil = until; p.sadUntil = t + it.sadTime;
        this.fx({ k: 'say', id: p.id, s: '😢 เศร้า...' });
        this.later(it.sadTime, () => {
          if (p.dead || p.maskUntil !== until || !this.players.has(p.id)) return;
          p.sadUntil = 0;
          if (Math.random() < it.surviveChance) {
            p.rageUntil = until; p.regenUntil = now() + it.regenTime;
            this.fx({ k: 'say', id: p.id, s: '😡 ร่างโมโห!' });
            this.fx({ k: 'rage', id: p.id });
          } else {
            this.fx({ k: 'say', id: p.id, s: '💔 เศร้าจนตาย' });
            p.hp = 0;
            this.kill(p, null, '😢', `${p.name} เศร้าจนตาย 😢`);
          }
        });
        break;
      }
    }
  }

  // King Chess: everybody else becomes a pawn; whatever was on them ends
  chessKing(p) {
    const it = ITEMS.king, t = now();
    this.setAct(p, 'king', 0.6);
    p.kingUntil = t + it.pawnTime;
    const pawns = [];
    for (const o of this.players.values()) {
      if (o === p || o.dead || this.zone(o) === 'reef' || o.eaten) continue;   // the fish fighters are left alone
      if (o.drv) this.leaveTractor(o);          // out of the tractor
      this.release(o);                          // let go of whoever they hold
      if (o.grabbedBy) { const g = this.players.get(o.grabbedBy); if (g) g.grabbing = 0; o.grabbedBy = 0; }
      if (o.nuke || o.act === 'nuke') { o.nuke = null; this.ac.grace(o, t, 2); }   // the nuke is called off
      Object.assign(o, {
        waterUntil: 0, drunkUntil: 0, maskUntil: 0, sadUntil: 0, rageUntil: 0, regenUntil: 0,
        shameUntil: 0, hair: -1, inSun: false, stunUntil: 0, kingUntil: 0, act: '', actUntil: 0, cr: false, sc: false,
        pawnUntil: t + it.pawnTime,
      });
      pawns.push(o.id);
    }
    if (p.grabbing) this.release(p);
    this.fx({ k: 'chess', id: p.id, ids: pawns, time: it.pawnTime });
    this.feed(`♚ ${p.name} ใช้ King Chess! ทุกคนกลายเป็นเบี้ย ♟️`);
  }

  // ---------- admin (whoever proved they hold the admin key, host or not) ----------
  setAdmin(id) {
    const p = this.players.get(id);
    if (!p || p.admin) return;
    p.admin = true;
    this.send(id, { t: 'adminOk' });
    this.feed(`🛠️ ${p.name} เป็นแอดมิน`);
  }

  admin(host, m) {
    if (m.nocd !== undefined) {   // no cooldowns: only ever for the admin themselves
      host.noCd = !!m.nocd;
      if (host.noCd) host.cd = {};
      this.feed(`🛠️ ${host.name} ${host.noCd ? 'ปิด' : 'เปิด'}คูลดาวน์อาวุธของตัวเอง`);
      return;
    }
    const o = this.players.get(m.to) || host;
    if (m.heal) {
      if (o.dead) return;
      o.hp = MAX_HP;
      this.fx({ k: 'say', id: o.id, s: '💚 เลือดเต็ม!' });
      this.feed(`🛠️ แอดมินเติมเลือดให้ ${o.name}`);
      return;
    }
    if (!ITEMS[m.give] || o.dead) return;
    if (o.grabbing) this.release(o);
    o.item = m.give; o.cd[m.give] = 0; this.giveAmmo(o);
    this.send(o.id, { t: 'newItem', item: o.item });
    this.feed(`🛠️ แอดมินเสก ${ITEMS[o.item].name} ให้ ${o.name}`);
    if (o.item === 'nuke') this.fx({ k: 'nukeget', id: o.id });
  }

  // ---------- Christmas gift boxes ----------
  resetGifts() { this.gifts = (MAPS[mapIndex].gifts || []).map(([x, z]) => ({ x, z, open: false, back: 0 })); }

  giftNear(p) {
    let best = -1, bd = GIFTS.range;
    this.gifts.forEach((g, i) => { const d = Math.hypot(g.x - p.pos.x, g.z - p.pos.z); if (!g.open && d < bd && p.pos.y < 2) { bd = d; best = i; } });
    return best;
  }

  openGift(p) {
    if (p.dead || p.drv || p.grabbedBy || p.eaten || this.pawn(p) || this.zone(p) !== 'surface') return;
    const i = this.giftNear(p);
    if (i < 0) return;
    const g = this.gifts[i];
    g.open = true; g.back = now() + GIFTS.respawn;
    let r = Math.random(), c = 'none';
    for (const [k, w] of GIFTS.odds) { if (r < w) { c = k; break; } r -= w; }
    this.fx({ k: 'gift', i, c, id: p.id });
    if (c === 'whip') {
      if (p.grabbing) this.release(p);
      p.item = 'whip'; p.cd.whip = 0;
      this.send(p.id, { t: 'newItem', item: 'whip' });
      if (!p.whipOk) { p.whipOk = true; if (!p.bot) this.send(p.id, { t: 'unlock', k: 'whip' }); }
      this.feed(`🎁 ${p.name} เปิดกล่องได้ แส้หนาม!! (โอกาส 0.5%)`);
    } else if (GIFTS.heal[c]) {
      p.hp = Math.min(MAX_HP, p.hp + GIFTS.heal[c]);
      if (c !== 'fish') this.setAct(p, 'eat', 0.8);
    }
  }

  tickGifts(t) { for (const g of this.gifts) if (g.open && t >= g.back) { g.open = false; this.fx({ k: 'giftBack', i: this.gifts.indexOf(g) }); } }

  // ---------- the fishing rod ----------
  // a daily claim (the client counts its 2 a day; the host allows 2 per visit as well)
  claimRod(p) {
    if (!p.rod || p.dead || p.item === 'rod' || (p.claims || 0) >= ITEMS.rod.dailyClaims) return;
    p.claims = (p.claims || 0) + 1;
    p.item = 'rod'; p.cd.rod = 0;
    this.send(p.id, { t: 'newItem', item: 'rod', claim: 1 });
    this.feed(`🎣 ${p.name} ใช้สิทธิ์รับเบ็ดตกปลา`);
  }

  // cast: a giant fish comes out of a cloud above a random person, takes them up and eats them
  castRod(p) {
    const list = [...this.players.values()].filter((o) => o !== p && !o.dead && !o.eaten && this.zone(o) === 'surface' && !this.pawn(o));
    if (!list.length) { p.cd.rod = 0; this.send(p.id, { t: 'fx', k: 'say', id: p.id, s: '🎣 ไม่มีใครให้ปลากิน' }); return; }
    const v = list[Math.floor(Math.random() * list.length)], id = nextEnt++;
    this.setAct(p, 'cast', 0.8);
    this.fx({ k: 'rod', id, a: p.id, v: v.id });
    this.feed(`🎣 ${p.name} ตกปลายักษ์! ปลากำลังลงมาหา ${v.name}...`);
    this.later(ROD_T.bite, () => this.rodBite(p, v, id));
  }

  rodBite(p, v, id) {
    if (!this.players.has(v.id) || v.dead || this.zone(v) !== 'surface') {
      this.fx({ k: 'rodMiss', id }); this.feed(`🐟 ${v.name} หนีรอด!`); return;
    }
    if (this.immune(v)) {   // drunk on grapes: the fish spits them out
      this.fx({ k: 'rodMiss', id, spit: v.id }); this.feed(`🤢 ปลายักษ์คาย ${v.name} ออกมา (เมาองุ่น)`);
      this.launch(v, { x: 0, y: 14, z: 0 }); return;
    }
    if (v.drv) this.leaveTractor(v);
    this.release(v);
    if (v.grabbedBy) { const g = this.players.get(v.grabbedBy); if (g) g.grabbing = 0; v.grabbedBy = 0; }
    if (v.nuke) v.nuke = null;
    v.eaten = { t0: now(), x: v.pos.x, y: v.pos.y, z: v.pos.z };
    this.fx({ k: 'rodBite', id, v: v.id, p: [v.pos.x, v.pos.y, v.pos.z].map((n) => +n.toFixed(2)) });
    const meal = v.eaten;
    this.later(ROD_T.gulp - ROD_T.bite, () => {
      if (v.eaten !== meal) return;
      v.eaten = null;
      if (!this.players.has(v.id) || v.dead) return;
      v.hp = 0;
      this.kill(v, this.players.get(p.id) || null, '🎣', `${v.name} ถูกปลายักษ์กิน 🐟 (เบ็ดของ ${p.name})`);
    });
  }

  // sniper shot: a straight line from the eye along the aim, stopped by the first box or player
  shoot(p, d) {
    const it = ITEMS.rifle;
    this.setAct(p, 'shoot', 0.25);
    const eye = { x: p.pos.x, y: p.pos.y + (p.cr ? 1.0 : 1.6), z: p.pos.z };
    const bodies = [], reef = this.zone(p) === 'reef';
    for (const o of this.players.values()) {
      if (o === p || o.dead || reef) continue;   // no shooting each other in the reef
      if (o.drv) { const st = this.driverSeat(o); bodies.push({ id: o.id, x: st.x, y: st.y - 0.2, z: st.z, h: 1.3 }); }   // seated in the cab
      else bodies.push({ id: o.id, x: o.pos.x, y: o.pos.y, z: o.pos.z, h: o.cr ? it.crouchHeight : HEIGHT });
    }
    const r = raycast(eye, d, it.range, bodies);
    const fishAt = reef ? this.lair.rayHit(eye, d) : Infinity;
    if (fishAt < r.t) { r.t = fishAt; r.id = null; }
    const end = { x: eye.x + d.x * r.t, y: eye.y + d.y * r.t, z: eye.z + d.z * r.t };
    this.fx({ k: 'shot', id: p.id, a: [eye.x, eye.y, eye.z].map((v) => +v.toFixed(2)), b: [end.x, end.y, end.z].map((v) => +v.toFixed(2)), hit: r.id ? 1 : 0 });
    if (r.id) this.damage(this.players.get(r.id), it.damage, p, '🎯', { x: d.x * 4, y: 2, z: d.z * 4 });
    else if (fishAt === r.t) this.lair.hurtBoss(p, it.damage, end);
  }

  canShave(o) { return !o.dead && !o.drv && !o.eaten && now() >= o.shameUntil && !this.immune(o) && this.zone(o) !== 'reef'; }

  shave(p, o) {
    const it = ITEMS.clipper;
    p.cd.clipper = p.noCd ? 0 : now() + it.cooldown;
    o.hair = Math.floor(Math.random() * 6);
    o.shameUntil = now() + it.shameTime;
    o.shavedBy = p.id;
    this.setAct(p, 'shave', 0.5);
    this.fx({ k: 'shave', a: p.id, id: o.id });
    this.feed(`✂️ ${p.name} โกนหัว ${o.name}`);
  }

  later(sec, fn) { this.pending.push({ at: now() + sec, fn }); }

  damage(o, amount, from, icon, knock, ignoreImmune = false, king = false) {
    if (o.dead || o.eaten) return;
    if (from && !from.boss && this.zone(o) === 'reef') return;   // in the reef only the fish hurts people
    if (this.pawn(o) && !king) return;   // pawns can only be hurt by the King's punches
    if (this.immune(o) && !ignoreImmune) {
      this.fx({ k: 'immune', id: o.id });
      return;
    }
    if (this.immune(o)) amount = 0; // thrown while immune: flies but no damage
    o.hp = Math.max(0, o.hp - amount);
    if (amount) this.fx({ k: 'hit', id: o.id, n: amount });
    if (knock && !o.drv) this.launch(o, knock);
    if (o.hp <= 0) this.kill(o, from, icon);
  }

  launch(o, v) {
    if (o.bot) { o.v = { ...v }; o.onGround = false; o.pos.y += 0.05; }
    else { this.send(o.id, { t: 'launch', v: [v.x, v.y, v.z] }); this.ac.grace(o, now(), 3); }
  }

  kill(o, from, icon, msg) {
    if (o.drv) this.leaveTractor(o);   // the body falls out of the cab
    o.dead = true; o.deaths++; o.eaten = null;
    o.burnUntil = 0; o.boundUntil = 0; o.heavyUntil = 0; o.whipFireUntil = 0; o.whipElecUntil = 0; o.whipHits = 0;
    if (o.fight) o.fight.deaths++;     // 2 deaths in the reef and you are out
    o.respawnAt = now() + RESPAWN_TIME;
    this.release(o);
    if (o.grabbedBy) { const g = this.players.get(o.grabbedBy); if (g) g.grabbing = 0; o.grabbedBy = 0; }
    o.waterUntil = 0; o.drunkUntil = 0; o.act = '';
    o.maskUntil = 0; o.sadUntil = 0; o.rageUntil = 0; o.regenUntil = 0;
    o.shameUntil = 0; o.hair = -1; o.nuke = null;
    if (from && from !== o) from.kills++;
    if (from && from !== o && from.item === 'ak' && !from.dead && this.players.has(from.id)) {   // a kill with the AK: 30 more rounds
      from.reserve = (from.reserve || 0) + ITEMS.ak.killAmmo;
      this.send(from.id, { t: 'fx', k: 'say', id: from.id, s: `🔫 +${ITEMS.ak.killAmmo} กระสุน` });
    }
    o.reloadUntil = 0;
    this.feed(msg || (from && from !== o ? `${from.name} ${icon} ${o.name}` : `${o.name} ตาย`));
  }

  rollItem(old, p) {
    // the whip: 7% for people who have found one in a gift box, never for anyone else
    if (p && p.whipOk && old !== 'whip' && Math.random() < ITEMS.whip.chance) return 'whip';
    // the limited fishing rod: 2% for people who have hit SCP-5650, never for anyone else
    if (p && p.rod && old !== 'rod' && Math.random() < ITEMS.rod.chance) return 'rod';
    // fixed odds: nuke 5%, King Chess 10%, the rest share what is left (never the same item twice)
    const r = Math.random();
    if (r < ITEMS.nuke.chance) { if (old !== 'nuke') return 'nuke'; }
    else if (r < ITEMS.nuke.chance + ITEMS.king.chance) { if (old !== 'king') return 'king'; }
    else if (r < ITEMS.nuke.chance + ITEMS.king.chance + ITEMS.ak.chance) { if (old !== 'ak') return 'ak'; }
    const choices = ITEM_KEYS.filter(k => k !== old && k !== 'nuke' && k !== 'king' && k !== 'rod' && k !== 'ak' && !ITEMS[k].adminOnly && !ITEMS[k].boxOnly);
    return choices[Math.floor(Math.random() * choices.length)];
  }

  respawn(o) {
    o.item = this.rollItem(o.item, o);
    this.giveAmmo(o);
    o.cd = {}; o.hp = MAX_HP; o.dead = false; o.drv = false; o.stunUntil = 0; o.pawnUntil = 0; o.kingUntil = 0;
    o.pos = this.lair.respawnSpot(o) || randomSpawn(); o.v = { x: 0, y: 0, z: 0 };
    this.teleport(o);
    this.send(o.id, { t: 'newItem', item: o.item });
    if (o.item === 'rod') this.feed(`🎣 ${o.name} ได้เบ็ดตกปลา (ลิมิเต็ด)!`);
    if (o.item === 'whip') this.feed(`🪢 ${o.name} สุ่มได้แส้หนาม!`);
    if (o.item === 'nuke') {   // everyone hears the siren when somebody gets the nuke
      this.fx({ k: 'nukeget', id: o.id });
      this.feed(`☢️ ${o.name} ได้นิวเคลียร์!`);
    }
  }

  // ---------- simulation ----------
  tick(dt) {
    const t = now();
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].at <= t) { const a = this.pending.splice(i, 1)[0]; a.fn(); }
    }
    for (const p of this.players.values()) {
      if (p.dead && t >= p.respawnAt) this.respawn(p);
      this.ac.decay(p, dt);
      if (p.grabbedBy || p.nuke || p.eaten) this.ac.grace(p, t, 2);
      if (p.eaten && p.bot) p.pos = { x: p.eaten.x, y: p.eaten.y + eatRise(t - p.eaten.t0), z: p.eaten.z };
      if (p.act && t >= p.actUntil) p.act = '';
      if (!p.dead && t < p.regenUntil) p.hp = Math.min(MAX_HP, p.hp + ITEMS.mask.regenPerSec * dt);
      if (!p.dead && t < (p.burnUntil || 0)) {   // on fire (whip): water puts it out, grapes / pawns don't burn
        if (this.zone(p) === 'reef') p.burnUntil = 0;
        else if (!this.immune(p) && !this.pawn(p)) {
          p.hp -= (t < (p.heavyUntil || 0) ? ITEMS.whip.heavyDps : ITEMS.whip.burnDps) * dt;
          if (p.hp <= 0) { p.hp = 0; this.kill(p, this.players.get(p.burnBy) || null, '🔥', `${p.name} ถูกเผาด้วยแส้ไฟ 🔥`); }
        }
      }
      if (p.item === 'clipper' && !p.dead && !p.grabbedBy && (p.cd.clipper || 0) <= t && this.zone(p) !== 'reef') {
        for (const o of this.players.values()) {
          if (o !== p && this.canShave(o) && Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < ITEMS.clipper.range && Math.abs(o.pos.y - p.pos.y) < 1.5) { this.shave(p, o); break; }
        }
      }
      if (!p.dead && t < p.shameUntil) {
        p.inSun = !inShade(p.pos.x, p.pos.y, p.pos.z);
        if (p.inSun) {
          p.hp -= ITEMS.clipper.sunDamagePerSec * dt;
          if (p.hp <= 0) { p.hp = 0; this.kill(p, this.players.get(p.shavedBy), '☀️', `${p.name} อายแดดจนตาย ☀️`); }
        }
      } else if (p.hair >= 0 && t >= p.shameUntil) { p.hair = -1; p.inSun = false; }
      if (p.bot && p.nuke) {
        const n = ITEMS.nuke, e = t - p.nuke.t0;
        p.pos.y = p.nuke.y0 + nukeHeight(e, n);
      }
      if (p.maskUntil && t >= p.maskUntil) {
        p.maskUntil = 0; p.rageUntil = 0; p.sadUntil = 0;
        this.fx({ k: 'say', id: p.id, s: '🎭 หน้ากากหล่น' });
      }
      // auto-throw if held too long, or drop if the buff ran out
      if (p.grabbing && (t - p.grabAt > 4 || t > p.waterUntil)) this.throwHeld(p);
      if (p.grabbedBy) {
        const g = this.players.get(p.grabbedBy);
        if (!g || g.dead) p.grabbedBy = 0;
        else {
          const f = this.fwd(g);
          p.pos = { x: g.pos.x + f.x * 1.6, y: g.pos.y + 2.2, z: g.pos.z + f.z * 1.6 };
        }
      }
      if (p.bot) this.botThink(p, dt, t);
    }
    this.tickTnt(dt);
    this.tickShrimp(dt, t);
    this.tickGifts(t);
    this.tickBus(dt);
    this.tickTractor(dt);
    this.lair.tick(dt);

    if (!this.voting && t >= this.mapEnd - VOTE_TIME) {
      this.voting = true; this.votes.clear();
      this.feed('🗳️ โหวตแมพถัดไปได้แล้ว! (30 วิ)');
      for (const p of this.players.values()) if (p.bot) this.votes.set(p.id, Math.floor(Math.random() * MAPS.length));
    }
    if (t >= this.mapEnd) this.changeMap();

    this.snapTimer -= dt;
    if (this.snapTimer <= 0) { this.snapTimer = 1 / 15; this.broadcastSnap(t); }
  }

  tickTnt(dt) {
    for (let i = this.tnts.length - 1; i >= 0; i--) {
      const e = this.tnts[i];
      e.v.y -= 25 * dt;
      e.p.x += e.v.x * dt; e.p.y += e.v.y * dt; e.p.z += e.v.z * dt;
      const g = groundAt(e.p.x, e.p.z, e.p.y + 0.6);
      if (e.p.y <= g && e.v.y < 0) {
        e.p.y = g;
        this.tnts.splice(i, 1);
        this.explode(e);
      }
    }
  }

  // ---------- shrimp meat (admin item) ----------
  tickShrimp(dt, t) {
    for (let i = this.shrimps.length - 1; i >= 0; i--) {
      const e = this.shrimps[i];
      e.v.y -= 25 * dt;
      e.p.x += e.v.x * dt; e.p.y += e.v.y * dt; e.p.z += e.v.z * dt;
      const g = groundAt(e.p.x, e.p.z, e.p.y + 0.6);
      if (e.p.y <= g && e.v.y < 0) { this.shrimps.splice(i, 1); this.fishSlam(e, g); }
    }
    // the flopping fish: anyone who touches it bounces off
    const it = ITEMS.shrimp;
    for (let i = this.bigFish.length - 1; i >= 0; i--) {
      const F = this.bigFish[i];
      if (t >= F.until) { this.bigFish.splice(i, 1); continue; }
      if (t < F.landAt) continue;
      for (const o of this.players.values()) {
        if (o.dead || o.drv || this.zone(o) !== 'surface' || t < (F.bounced.get(o.id) || 0)) continue;
        const q = { x: o.pos.x, y: o.pos.y, z: o.pos.z };
        if (!pushOutOfTractor(q, { x: F.x, y: F.y, z: F.z, ry: F.ry }, it.half, 2.2, 0.6)) continue;
        F.bounced.set(o.id, t + 0.8);
        const dx = o.pos.x - F.x, dz = o.pos.z - F.z, d = Math.hypot(dx, dz) || 1;
        if (o.bot) o.pos = q;
        this.launch(o, { x: dx / d * it.bounce, y: 7, z: dz / d * it.bounce });
      }
    }
  }

  fishSlam(e, g) {
    const it = ITEMS.shrimp, t = now();
    const F = { id: e.id, x: e.p.x, y: g, z: e.p.z, ry: Math.random() * Math.PI * 2, landAt: t + it.drop, until: t + it.drop + it.fishTime, bounced: new Map() };
    this.bigFish.push(F);
    this.fx({ k: 'bigFish', id: F.id, p: [+F.x.toFixed(2), +F.y.toFixed(2), +F.z.toFixed(2)], ry: +F.ry.toFixed(3), drop: it.drop, time: it.fishTime });
    const owner = this.players.get(e.owner);
    this.later(it.drop, () => {   // the fish lands: everyone around takes 60 and is thrown clear
      for (const o of this.players.values()) {
        if (o.dead || o.id === e.owner || this.zone(o) !== 'surface') continue;
        const dx = o.pos.x - F.x, dz = o.pos.z - F.z, d = Math.hypot(dx, dz) || 1;
        if (d > it.radius || o.pos.y - F.y > 4) continue;
        F.bounced.set(o.id, now() + 0.8);
        this.damage(o, it.damage, owner, '🦐', { x: dx / d * 16, y: 9, z: dz / d * 16 });
      }
    });
  }

  explode(e) {
    const it = ITEMS.tnt;
    this.fx({ k: 'boom', id: e.id, p: [e.p.x, e.p.y, e.p.z] });
    const owner = this.players.get(e.owner);
    this.lair.onExplosion(e.p);                 // TNT on the frozen pond breaks the ice
    if (zoneAt(e.p.x, e.p.z) === 'reef') {      // underwater it only hurts the fish
      if (owner && this.lair.distTo(e.p) < it.radius) this.lair.hurtBoss(owner, it.damage, e.p);
      return;
    }
    for (const o of this.players.values()) {
      if (o.id === e.owner || o.dead) continue;
      const dx = o.pos.x - e.p.x, dy = o.pos.y + (o.drv ? TRACTOR.seat[1] : 0.9) - e.p.y, dz = o.pos.z - e.p.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > it.radius) continue;
      const h = Math.hypot(dx, dz) || 1;
      this.damage(o, it.damage, owner, '🧨', { x: dx / h * 9, y: 8, z: dz / h * 9 });
    }
  }

  tickBus(dt) {
    const it = ITEMS.phone;
    for (let i = this.buses.length - 1; i >= 0; i--) {
      const b = this.buses[i];
      b.t += dt;
      const s = b.t * it.busSpeed;
      if (s > it.busLen + 6) { this.buses.splice(i, 1); continue; }
      const cx = b.start.x + b.dir.x * s, cz = b.start.z + b.dir.z * s;
      const owner = this.players.get(b.owner);
      const tr = this.tractor;
      if (tr && !b.hit.has('tractor') && !tr.falling && tr.p.y < 3.3) {
        const rx = tr.p.x - cx, rz = tr.p.z - cz;
        const along = rx * b.dir.x + rz * b.dir.z, side = rx * -b.dir.z + rz * b.dir.x;
        if (Math.abs(along) < 5 + TRACTOR.radius && Math.abs(side) < 1.8 + TRACTOR.radius) {
          b.hit.add('tractor');
          const sg = Math.sign(side || 1);
          this.blowTractor(b.dir, { x: -b.dir.z * sg, z: b.dir.x * sg });
        }
      }
      for (const o of this.players.values()) {
        if (o.id === b.owner || o.dead || b.hit.has(o.id)) continue;
        const rx = o.pos.x - cx, rz = o.pos.z - cz;
        const along = rx * b.dir.x + rz * b.dir.z;
        const side = rx * -b.dir.z + rz * b.dir.x;
        if (Math.abs(along) < 5 && Math.abs(side) < 1.8 && o.pos.y < 3.3) {
          b.hit.add(o.id);
          this.damage(o, it.damage, owner, '🚌', { x: b.dir.x * 22 + Math.sign(side || 1) * -b.dir.z * 6, y: 12, z: b.dir.z * 22 + Math.sign(side || 1) * b.dir.x * 6 });
        }
      }
    }
  }

  // ---------- bots ----------
  botThink(p, dt, t) {
    if (p.dead || p.grabbedBy || p.nuke || p.drv || p.eaten) { p.mv = 0; return; }
    const ai = p.ai;
    let target = null, bd = Infinity;
    const zone = this.zone(p), under = zone === 'bunker';
    for (const o of this.players.values()) {
      if (o === p || o.dead || this.zone(o) !== zone) continue;   // the bunker / reef walls separate them
      const d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z);
      if (d < bd) { bd = d; target = o; }
    }
    const buffed = t < p.waterUntil;
    let mx = 0, mz = 0;
    const shamed = t < p.shameUntil && p.inSun;
    // someone has a nuke: run for the nearest bunker hatch; stay down there until it is over
    let danger = false;
    for (const o of this.players.values()) if (o !== p && !o.dead && (o.item === 'nuke' || o.nuke)) danger = true;
    let goal = null;
    if (!under && danger && p.item !== 'nuke') {
      let gd = Infinity;
      for (const [x, z] of HATCHES) { const d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d < gd) { gd = d; goal = [x, z]; } }
    } else if (under && !danger && !(t < ai.stayUntil)) goal = [BUNKER_EXIT.x, BUNKER_EXIT.z];
    if (zone === 'reef') {   // fighting SCP-5650
      if (!(t < p.stunUntil)) ({ mx, mz } = this.lair.botFight(p, t));
    } else if (ai.pondGo && !this.lair.ice && !danger && this.lair.canDive(p)) {   // stand in the whirlpool to go down
      const P = pond();
      if (!ai.pondSpot) ai.pondSpot = [P.x + (Math.random() - 0.5) * 4, P.z + (Math.random() - 0.5) * 4];
      const dx = ai.pondSpot[0] - p.pos.x, dz = ai.pondSpot[1] - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.8) { p.ry = Math.atan2(dx, dz); mx = Math.sin(p.ry); mz = Math.cos(p.ry); }
    } else if (zone === 'surface' && p.hp < 60 && !danger && t >= p.actUntil && !(t < p.stunUntil) && this.gifts.some((g) => !g.open && Math.hypot(g.x - p.pos.x, g.z - p.pos.z) < 15)) {
      // hurt bots look for a gift box (maybe there is food inside)
      if (this.giftNear(p) >= 0) { this.openGift(p); return; }
      let gx = 0, gz = 0, gd = Infinity;
      for (const g of this.gifts) { const d = Math.hypot(g.x - p.pos.x, g.z - p.pos.z); if (!g.open && d < gd) { gd = d; gx = g.x; gz = g.z; } }
      p.ry = Math.atan2(gx - p.pos.x, gz - p.pos.z); mx = Math.sin(p.ry); mz = Math.cos(p.ry);
    } else if (goal && t >= p.actUntil && !(t < p.stunUntil)) {
      if (under ? Math.hypot(p.pos.x - goal[0], p.pos.z - goal[1]) < 2 : this.hatchAt(p) >= 0) { this.useBunker(p); return; }
      p.ry = Math.atan2(goal[0] - p.pos.x, goal[1] - p.pos.z);
      mx = Math.sin(p.ry); mz = Math.cos(p.ry);
    } else if (shamed) {   // run for the nearest shade
      let sx = 0, sz = 0, sd = Infinity;
      for (const [x, z] of [...TREES, ...SHELTERS]) { const d = Math.hypot(x - p.pos.x, z - p.pos.z); if (d < sd) { sd = d; sx = x; sz = z; } }
      p.ry = Math.atan2(sx - p.pos.x, sz - p.pos.z);
      mx = Math.sin(p.ry); mz = Math.cos(p.ry);
    } else if (target && t >= p.actUntil && !(t < p.stunUntil)) {   // stunned bots just stagger
      const dx = target.pos.x - p.pos.x, dz = target.pos.z - p.pos.z;
      const want = Math.atan2(dx, dz);
      if (t > ai.next) { ai.next = t + 1 + Math.random() * 2; ai.dir = (Math.random() - 0.5) * 1.2; }
      const ry = bd > 3 ? want + ai.dir * Math.min(1, bd / 15) : want;
      p.ry = ry;
      if (bd > (p.item === 'whip' ? 3.2 : 1.4)) { mx = Math.sin(ry); mz = Math.cos(ry); }   // whips keep their distance
      const ready = (p.cd[p.item] || 0) <= t;
      const immune = t < target.drunkUntil;
      if (p.grabbing && t - p.grabAt > 0.8) this.attack(p);
      else if (!immune && bd < (buffed ? 6 : p.item === 'whip' ? ITEMS.whip.range - 0.3 : 1.8) && Math.random() < dt * 3) this.attack(p);
      if (p.item === 'ak' && bd < 35 && bd > 2) {   // bursts with the AK, aiming at the chest with some error
        if (!ai.burst && Math.random() < dt * 1.2) ai.burst = 4 + (Math.random() * 6 | 0);
        if (ai.burst && t >= (p.akNext || 0)) {
          ai.burst--;
          const e = 0.03 + bd / 400;
          p.ry = want;
          this.useItem(p, { d: [target.pos.x - p.pos.x + (Math.random() - 0.5) * bd * e, target.pos.y + 1.1 - (p.pos.y + 1.55) + (Math.random() - 0.5) * bd * e, target.pos.z - p.pos.z + (Math.random() - 0.5) * bd * e] });
        }
      }
      if (ready && Math.random() < dt * 1.5) {
        if (p.item === 'tnt' && bd < 3.5) this.useItem(p);
        else if (p.item === 'phone' && bd > 8 && bd < 16) { p.ry = want; this.useItem(p); }
        else if (p.item === 'water') this.useItem(p);
        else if (p.item === 'grapes' && p.hp < 60) this.useItem(p);
        else if (p.item === 'mask') this.useItem(p);
        else if (p.item === 'nuke' && Math.random() < 0.1) this.useItem(p);
        else if (p.item === 'king' && bd < 12) this.useItem(p);
        else if (p.item === 'rod' && Math.random() < 0.15) this.useItem(p);
        else if (p.item === 'whip' && bd < 9 && !(t < (p.whipFireUntil || 0))) this.useItem(p);
        else if (p.item === 'rifle' && bd > 4) {   // aim at the chest, with a human-ish error
          const e = 0.04 + Math.min(0.08, bd / 600);
          const tx = target.pos.x - p.pos.x + (Math.random() - 0.5) * bd * e * 2;
          const ty = target.pos.y + 1.1 - (p.pos.y + 1.6) + (Math.random() - 0.5) * bd * e * 2;
          const tz = target.pos.z - p.pos.z + (Math.random() - 0.5) * bd * e * 2;
          p.ry = want; this.useItem(p, { d: [tx, ty, tz] });
        }
      }
    }
    const sp = BASE_SPEED * 0.8 * (buffed ? ITEMS.water.speedMul * 0.6 : 1) * (t < p.rageUntil ? ITEMS.mask.speedMul : 1) * (t < p.sadUntil ? 0.4 : 1);
    if (t < p.stunUntil) {            // stunned: no control, just slide to a stop
      const f = Math.max(0, 1 - dt * (p.onGround ? 4 : 0.5)); p.v.x *= f; p.v.z *= f;
    } else if (p.onGround) {
      p.v.x = mx * sp; p.v.z = mz * sp;
      const bx = p.pos.x + mx * 0.8, bz = p.pos.z + mz * 0.8;
      if ((mx || mz) && groundAt(bx, bz, p.pos.y + 1.6, 0.3) > p.pos.y + 0.4 && t > ai.jumpAt) {
        p.v.y = JUMP_V; ai.jumpAt = t + 0.6;
      }
    } else {
      p.v.x += (mx * sp - p.v.x) * Math.min(1, dt * 2);
      p.v.z += (mz * sp - p.v.z) * Math.min(1, dt * 2);
    }
    const b = { p: p.pos, v: p.v, onGround: p.onGround };
    stepBody(b, dt);
    const tr = this.tractor;
    if (tr && !tr.falling) pushOutOfTractor(p.pos, { ...tr.p, ry: tr.ry }, TRACTOR.half, TRACTOR.height);
    if (zone === 'reef') this.lair.pushOut(p.pos);
    p.onGround = b.onGround;
    p.mv = Math.hypot(p.v.x, p.v.z) / BASE_SPEED;
  }

  broadcastSnap(t) {
    const ps = [];
    for (const p of this.players.values()) {
      ps.push({
        id: p.id, n: p.name, c: p.color,
        p: [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)],
        ry: +p.ry.toFixed(2), mv: +p.mv.toFixed(2), g: p.onGround ? 1 : 0,
        hp: Math.ceil(p.hp), dead: p.dead ? 1 : 0, rs: p.dead ? Math.max(0, p.respawnAt - t) : 0,
        it: p.item, cd: Math.max(0, (p.cd[p.item] || 0) - t),
        act: p.act, at: Math.max(0, p.actUntil - t),
        wb: Math.max(0, p.waterUntil - t), db: Math.max(0, p.drunkUntil - t),
        mk: Math.max(0, p.maskUntil - t), sd: Math.max(0, p.sadUntil - t),
        rg: Math.max(0, p.rageUntil - t), rr: Math.max(0, p.regenUntil - t),
        hs: p.hair, sh: Math.max(0, p.shameUntil - t), sun: p.inSun && t < p.shameUntil ? 1 : 0,
        gb: p.grabbedBy || 0, gr: p.grabbing || 0, k: p.kills, d: p.deaths,
        cr: p.cr ? 1 : 0, sc: p.sc ? 1 : 0, pw: +Math.max(0, (p.pawnUntil || 0) - t).toFixed(1), kg: +Math.max(0, (p.kingUntil || 0) - t).toFixed(1), dv: p.drv ? 1 : 0, lv: p.fight ? Math.max(0, BOSS.lives - p.fight.deaths) : 0, nc: p.noCd ? 1 : 0, am: p.item === 'ak' ? p.ammo | 0 : 0, ar: p.item === 'ak' ? p.reserve | 0 : 0, rl: +Math.max(0, (p.reloadUntil || 0) - t).toFixed(2), bn: +Math.max(0, (p.burnUntil || 0) - t).toFixed(1), bh: t < (p.heavyUntil || 0) ? 1 : 0, bd: +Math.max(0, (p.boundUntil || 0) - t).toFixed(1), wf: +Math.max(0, (p.whipFireUntil || 0) - t).toFixed(1), we: +Math.max(0, (p.whipElecUntil || 0) - t).toFixed(1), sw: t < (p.stunUntil || 0) ? p.stunWhy || '' : '', ea: p.eaten ? 1 : 0, sn: +Math.max(0, (p.stunUntil || 0) - t).toFixed(2), wl: !p.bot && p.id !== 'host' && this.whitelist.has(p.name.toLowerCase()) ? 1 : 0,
      });
    }
    this.send(null, {
      t: 'snap', ps, mi: mapIndex, mt: Math.max(0, this.mapEnd - t),
      tr: this.tractor && {
        p: [+this.tractor.p.x.toFixed(2), +this.tractor.p.y.toFixed(2), +this.tractor.p.z.toFixed(2)],
        r: [+this.tractor.rx.toFixed(2), +this.tractor.ry.toFixed(3), +this.tractor.rz.toFixed(2)],
        d: this.tractor.driver || 0, f: this.tractor.falling || this.tractor.spin ? 1 : 0,
      },
      vote: this.voting ? this.voteCounts() : null,
      ...this.lair.snap(t),
      gf: this.gifts.map((g) => (g.open ? 1 : 0)).join(''),
    });
  }
}
export { HEIGHT };

// how high the giant fish has carried its catch, e seconds after the bite (host and client)
export function eatRise(e) {
  const k = Math.max(0, Math.min(1, e / (ROD_T.gulp - ROD_T.bite)));
  return ROD_T.height * k * k * (3 - 2 * k);
}

// height above the start point during the nuke jump (shared with the client animation)
export function nukeHeight(e, n) {
  if (e < n.riseTime) { const k = e / n.riseTime; return n.height * (1 - (1 - k) * (1 - k)); }
  if (e < n.riseTime + n.hangTime) return n.height;
  const k = Math.min(1, (e - n.riseTime - n.hangTime) / n.fallTime);
  return n.height * (1 - k * k);
}
