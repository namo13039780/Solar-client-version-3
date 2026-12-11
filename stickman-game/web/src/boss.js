// Host-side logic of the frozen pond and SCP-5650, the boss fish underneath it.
//  - TNT on the ice (once every 5 minutes) opens a whirlpool.
//  - Standing in the whirlpool with at least one other person starts a 15 s countdown (it starts
//    over whenever someone else steps in); then everyone in it goes down to the reef and the
//    pond freezes again.
//  - Down there nobody can hurt each other: everyone fights the fish (1000 HP). Each fighter has
//    1 life: whoever dies is thrown out. After 10 minutes the fish fires its
//    beam and throws everyone out. Whoever hurt it when it dies unlocks the fishing rod.
import { BOSS, POND, ITEMS, PUNCH } from './config.js';
import { REEF, zoneAt, pond, inPond, randomSpawn, pushOutOfTractor } from './world.js';

const now = () => performance.now() / 1000;
const W = { swipe: 34, bubbles: 20, flop: 20, kiss: 14, sardines: 16 };
let nextBubble = 1;

export class Lair {
  constructor(sv) {
    this.sv = sv;
    this.actor = { id: 'boss', name: '🐟 SCP-5650', kills: 0, boss: true };   // "killer" in the feed
    this.reset();
  }

  reset() {
    this.ice = true; this.readyAt = 0;         // the ice can be broken from the start of the map
    this.waiting = new Set(); this.countEnd = 0;
    this.boss = null; this.bubbles = []; this.drops = [];
  }

  zone(p) { return zoneAt(p.pos.x, p.pos.z); }

  // ---------- the pond ----------
  onExplosion(pos) {
    if (!this.ice || !inPond(pos.x, pos.z, 0.8) || pos.y > 1.5) return;
    const t = now();
    if (t < this.readyAt) { this.sv.fx({ k: 'iceHard', p: [pos.x, pos.y, pos.z], s: Math.ceil(this.readyAt - t) }); return; }
    this.ice = false; this.waiting.clear(); this.countEnd = 0;
    const P = pond();
    this.sv.fx({ k: 'iceBreak', p: [P.x, 0, P.z] });
    this.sv.feed(`🌀 น้ำแข็งแตก! ลงน้ำวนไปสู้บอสปลา SCP-5650 (ต้อง ${POND.minPlayers} คนขึ้นไป)`);
    for (const p of this.sv.players.values()) if (p.bot) p.ai.pondGo = Math.random() < 0.7;
  }

  canDive(p) {
    return !p.dead && !p.drv && !p.grabbedBy && !p.grabbing && !p.nuke && p.act !== 'nuke' && p.item !== 'nuke' &&
      !p.eaten && this.zone(p) === 'surface' && p.pos.y < 1.5;
  }

  tickPond(t) {
    if (this.ice || !pond()) return;
    const inside = new Set();
    for (const p of this.sv.players.values()) {
      if (!inPond(p.pos.x, p.pos.z)) continue;
      if (this.canDive(p)) inside.add(p.id);
      else if ((p.item === 'nuke' || p.nuke) && !p.dead && t > (p.nukeWarnAt || 0)) {   // no nukes in the lair
        p.nukeWarnAt = t + 3;
        this.sv.send(p.id, { t: 'fx', k: 'say', id: p.id, s: '☢️ ถือนิวเคลียร์ลงไม่ได้!' });
      }
    }
    let joined = false;
    for (const id of inside) if (!this.waiting.has(id)) joined = true;
    this.waiting = inside;
    if (inside.size < POND.minPlayers) this.countEnd = 0;
    else if (joined || !this.countEnd) this.countEnd = t + POND.wait;    // somebody new: count again
    if (this.countEnd && t >= this.countEnd) this.dive([...inside].map((id) => this.sv.players.get(id)));
  }

  dive(list) {
    this.ice = true; this.readyAt = now() + POND.breakCooldown;
    this.waiting.clear(); this.countEnd = 0;
    const P = pond();
    this.sv.fx({ k: 'pondFreeze', p: [P.x, 0, P.z] });
    if (!this.boss) this.startBoss();
    for (const p of list) this.enter(p);
    this.sv.feed(`🐟 ${list.map((p) => p.name).join(', ')} ดำลงไปสู้ SCP-5650!`);
  }

  reefSpot(spread = 1) {
    const a = Math.random() * Math.PI * 2, r = (17 + Math.random() * 4) * spread;
    return { x: REEF.x + Math.sin(a) * r, y: 0, z: REEF.z + Math.cos(a) * r, ry: a + Math.PI };
  }

  enter(p) {
    p.fight = { deaths: 0 };
    const s = this.reefSpot();
    p.pos = { x: s.x, y: 0, z: s.z }; p.ry = s.ry; p.v = { x: 0, y: 0, z: 0 };
    if (p.ai) { p.ai.pondGo = false; p.ai.pondSpot = null; }
    this.sv.fx({ k: 'dive', id: p.id });
    this.place(p);
  }

  // a spot on the pond's ice (where you come back up), or anywhere if this map has no pond
  iceSpot() {
    const P = pond();
    if (!P) return randomSpawn();
    const a = Math.random() * Math.PI * 2, r = Math.random() * (P.r - 1.2);
    return { x: P.x + Math.sin(a) * r, y: 0, z: P.z + Math.cos(a) * r };
  }

  leave(p) {
    p.fight = null;
    if (p.dead) return;
    p.pos = this.iceSpot(); p.v = { x: 0, y: 0, z: 0 };
    this.place(p);
  }

  place(p) { if (p.bot) this.sv.ac.grace(p, now(), 1.5); else this.sv.teleport(p, 2); }

  // where a fighter comes back after dying: in the reef while lives are left, else out on the ice
  respawnSpot(p) {
    if (!p.fight) return null;
    if (this.boss && !this.boss.dead && p.fight.deaths < BOSS.lives) {
      const s = this.reefSpot();
      return { x: s.x, y: 0, z: s.z };
    }
    p.fight = null;
    this.sv.send(p.id, { t: 'fx', k: 'center', id: p.id, s: BOSS.lives > 1 ? `💀 ตายครบ ${BOSS.lives} รอบ\nโดนปลาเตะออกจากบ่อ!` : '💀 ตายในบ่อปลา\nโดนปลาเตะออกจากบ่อ!', sec: 3 });
    return this.iceSpot();
  }

  // ---------- the boss ----------
  startBoss() {
    const t = now();
    this.boss = {
      hp: BOSS.hp, x: REEF.x, z: REEF.z, y: BOSS.y, ry: 0, roll: 0,
      sk: '', t0: 0, data: null, next: t + 3, start: t, dmg: new Map(), dead: false,
      target: 0, retarget: 0,
    };
    this.bubbles = []; this.drops = [];
  }

  fwd(b = this.boss) { return { x: Math.sin(b.ry), z: Math.cos(b.ry) }; }
  mouth(b = this.boss) { const f = this.fwd(b); return { x: b.x + f.x * BOSS.head, y: b.y - 0.2, z: b.z + f.z * BOSS.head }; }

  // nearest point of the fish's backbone to (x, z)
  nearest(x, z) {
    const b = this.boss, f = this.fwd(b);
    const k = Math.max(-BOSS.tail, Math.min(BOSS.head, (x - b.x) * f.x + (z - b.z) * f.z));
    return { x: b.x + f.x * k, z: b.z + f.z * k, k };
  }

  // can p's punch (reach `range`, aimed within minDot of where they face) land on the fish?
  canHit(p, range, minDot = 0.2) {
    const b = this.boss;
    if (!b || b.dead || this.zone(p) !== 'reef') return false;
    const top = b.y + 1.6, bottom = b.y - 1.6;
    if (p.pos.y + 1.8 < bottom - 0.4 || p.pos.y > top) return false;   // jumping over it / it is up in the air
    const q = this.nearest(p.pos.x, p.pos.z);
    const dx = q.x - p.pos.x, dz = q.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d - BOSS.halfWidth > range) return false;
    if (d < BOSS.halfWidth + 0.5) return true;
    const f = { x: Math.sin(p.ry), z: Math.cos(p.ry) };
    return (dx * f.x + dz * f.z) / d >= minDot;
  }

  // keep a body (pos {x,y,z}) out of the fish
  pushOut(pos) {
    const b = this.boss;
    if (!b || b.dead) return false;
    return pushOutOfFish(pos, b.x, b.y, b.z, b.ry);
  }

  // a ray (the rifle) against the fish: distance along d, or Infinity
  rayHit(o, d) {
    const b = this.boss;
    if (!b || b.dead) return Infinity;
    const f = this.fwd(b);
    let best = Infinity;
    for (let i = 0; i <= 8; i++) {
      const k = -BOSS.tail + (BOSS.head + BOSS.tail) * i / 8;
      const c = { x: b.x + f.x * k, y: b.y, z: b.z + f.z * k }, r = 1.25;
      const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
      const B = ox * d.x + oy * d.y + oz * d.z, C = ox * ox + oy * oy + oz * oz - r * r, disc = B * B - C;
      if (disc < 0) continue;
      const t = -B - Math.sqrt(disc);
      if (t > 0 && t < best) best = t;
    }
    return best;
  }

  // distance from an explosion to the fish's body
  distTo(pt) {
    const b = this.boss;
    if (!b || b.dead) return Infinity;
    const q = this.nearest(pt.x, pt.z);
    return Math.max(0, Math.hypot(q.x - pt.x, b.y - pt.y, q.z - pt.z) - 1.3);
  }

  hurtBoss(p, n, at) {
    const b = this.boss;
    if (!b || b.dead || n <= 0) return;
    b.hp = Math.max(0, b.hp - n);
    b.dmg.set(p.id, (b.dmg.get(p.id) || 0) + n);
    const q = at || this.nearest(p.pos.x, p.pos.z);
    this.sv.fx({ k: 'bossHit', n, by: p.id, p: [+q.x.toFixed(2), +(q.y ?? b.y).toFixed(2), +q.z.toFixed(2)] });
    if (b.hp <= 0) this.win();
  }

  win() {
    const b = this.boss;
    b.dead = true; b.sk = 'die'; b.t0 = now();
    this.bubbles = []; this.drops = [];
    const heroes = [...b.dmg.keys()].map((id) => this.sv.players.get(id)).filter(Boolean);
    for (const p of heroes) {
      p.rod = true;
      if (!p.bot) this.sv.send(p.id, { t: 'unlock', k: 'rod' });
    }
    this.sv.fx({ k: 'bossDie', p: [b.x, b.y, b.z] });
    this.sv.feed(`🎉 ปราบ SCP-5650 สำเร็จ! 🎣 ปลดล็อคเบ็ดตกปลา: ${heroes.map((p) => p.name).join(', ') || '-'}`);
    this.sv.later(4.5, () => {
      for (const p of this.sv.players.values()) if (p.fight || this.zone(p) === 'reef') this.leave(p);
      this.boss = null;
    });
  }

  // the fish hurts someone (never someone who is not down here)
  hit(p, n, knock) {
    if (p.dead || this.zone(p) !== 'reef') return;
    this.sv.damage(p, n, this.actor, '🐟', knock);
  }

  fighters(alive = true) {
    const out = [];
    for (const p of this.sv.players.values()) if (this.zone(p) === 'reef' && (!alive || !p.dead)) out.push(p);
    return out;
  }

  turnTo(b, want, rate, dt) {
    let d = want - b.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
    b.ry += Math.max(-rate * dt, Math.min(rate * dt, d));
    return Math.abs(d);
  }

  tick(dt) {
    const t = now();
    this.tickPond(t);
    const b = this.boss;
    if (!b) return;
    // nobody left down here: the fish heals up and waits for the next group
    const anyone = [...this.sv.players.values()].some((p) => p.fight);
    if (!anyone && !b.dead) { this.boss = null; this.bubbles = []; this.drops = []; return; }
    if (b.dead) { b.y = Math.min(b.y + dt * 1.2, 6); b.roll = Math.min(Math.PI, b.roll + dt * 2.5); return; }   // belly up, floats away
    const alive = this.fighters();
    if (b.sk !== 'beam' && t - b.start >= BOSS.fightTime) this.begin('beam', t, alive);

    let tgt = this.sv.players.get(b.target);
    if (!tgt || tgt.dead || this.zone(tgt) !== 'reef' || t > b.retarget) {
      tgt = alive[Math.floor(Math.random() * alive.length)] || null;
      b.target = tgt ? tgt.id : 0; b.retarget = t + 5 + Math.random() * 4;
    }
    if (b.sk) this.tickSkill(b, t, dt, alive);
    else {
      // swim towards the target and stop a few metres away so people can reach it
      let want = b.ry, speed = 0;
      if (b.roam && t < b.roamUntil) {   // after a trick it swims off somewhere else: chase it!
        const dx = b.roam[0] - b.x, dz = b.roam[1] - b.z, d = Math.hypot(dx, dz);
        want = Math.atan2(dx, dz); speed = d > 1.5 ? BOSS.speed * 1.7 : 0;
        if (d < 1.5) b.roamUntil = 0;
      } else if (tgt) {
        const dx = tgt.pos.x - b.x, dz = tgt.pos.z - b.z, d = Math.hypot(dx, dz);
        want = Math.atan2(dx, dz);
        speed = d > 7 ? BOSS.speed : d < 4 ? -BOSS.speed * 0.4 : 0;
      } else { want = b.ry + 0.4; speed = BOSS.speed * 0.5; }
      const off = this.turnTo(b, want, 1.4, dt);
      if (off > 1.2) speed *= 0.3;
      const f = this.fwd(b);
      b.x += f.x * speed * dt; b.z += f.z * speed * dt;
      b.y += (BOSS.y + Math.sin(t * 1.3) * 0.25 - b.y) * Math.min(1, dt * 2);
      if (tgt && t >= b.next) this.begin(this.pick(b, alive), t, alive);
    }
    // stay inside the reef
    const dx = b.x - REEF.x, dz = b.z - REEF.z, d = Math.hypot(dx, dz), lim = REEF.r - 7;
    if (d > lim) { b.x = REEF.x + dx / d * lim; b.z = REEF.z + dz / d * lim; }
    this.tickBubbles(dt, t);
    this.tickDrops(t);
  }

  pick(b, alive) {
    const close = alive.some((p) => Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < BOSS.swipe.radius);
    const w = { ...W, swipe: close ? W.swipe : 0 };
    if (b.last) w[b.last] *= 0.35;   // not the same trick twice in a row (usually)
    let r = Math.random() * Object.values(w).reduce((a, c) => a + c, 0);
    for (const [k, v] of Object.entries(w)) { if ((r -= v) < 0) return k; }
    return 'bubbles';
  }

  begin(sk, t, alive) {
    const b = this.boss, tgt = this.sv.players.get(b.target);
    b.sk = sk; b.t0 = t; b.last = sk; b.data = { done: 0 };
    if (sk === 'flop') {
      b.data.spot = [b.x, b.z]; b.data.from = [b.x, b.z];
      if (tgt) {
        const dx = tgt.pos.x - REEF.x, dz = tgt.pos.z - REEF.z, d = Math.hypot(dx, dz), lim = REEF.r - 7;
        const k = d > lim ? lim / d : 1;
        b.data.spot = [REEF.x + dx * k, REEF.z + dz * k];
      }
    }
    if (sk === 'sardines') {
      const S = BOSS.sardines, list = [];
      for (const p of alive) {
        for (let i = 0; i < S.count; i++) {
          const a = Math.random() * Math.PI * 2, r = i === 0 ? 0.3 : 1.5 + Math.random() * 2.5;
          list.push({ x: p.pos.x + Math.sin(a) * r, z: p.pos.z + Math.cos(a) * r, at: t + 0.6 + S.warn + i * 0.35 });
        }
      }
      this.drops.push(...list);
      this.sv.fx({ k: 'sardines', l: list.map((d) => [+d.x.toFixed(2), +d.z.toFixed(2), +(d.at - t).toFixed(2)]) });
    }
    if (sk === 'beam') {
      this.bubbles = []; this.drops = [];
      this.sv.feed('⏰ ครบ 10 นาที! SCP-5650 กำลังพ่นลำแสง!');
    }
  }

  tickSkill(b, t, dt, alive) {
    const e = t - b.t0, D = b.data, tgt = this.sv.players.get(b.target);
    const face = (p, away = false) => { if (p) this.turnTo(b, Math.atan2(p.pos.x - b.x, p.pos.z - b.z) + (away ? Math.PI : 0), 2.4, dt); };
    switch (b.sk) {
      case 'swipe': {   // turn the tail towards them, then whip it round
        const S = BOSS.swipe;
        if (e < S.windup) face(tgt, true);
        else if (!D.done) {
          D.done = 1;
          const f = this.fwd(b);
          for (const p of alive) {
            const dx = p.pos.x - b.x, dz = p.pos.z - b.z, d = Math.hypot(dx, dz) || 1;
            if (d > S.radius || p.pos.y > 2.6 || (dx * f.x + dz * f.z) / d > 0.15) continue;
            this.hit(p, S.damage, { x: dx / d * 13, y: 7, z: dz / d * 13 });
          }
        }
        if (e >= S.time) this.end(b, t);
        break;
      }
      case 'bubbles': {   // burps big bubbles; a bubble lifts you up and pops
        const S = BOSS.bubbles;
        face(tgt);
        const due = Math.min(S.count, Math.floor((e - 0.5) / 0.25) + 1);
        while (D.done < due && alive.length) {
          D.done++;
          const p = alive[Math.floor(Math.random() * alive.length)], m = this.mouth(b);
          let dx = p.pos.x - m.x, dy = p.pos.y + 1 - m.y, dz = p.pos.z - m.z;
          const a = (Math.random() - 0.5) * 0.35, c = Math.cos(a), s = Math.sin(a);
          [dx, dz] = [dx * c - dz * s, dx * s + dz * c];
          const l = Math.hypot(dx, dy, dz) || 1;
          const bub = { id: nextBubble++, p: { ...m }, v: { x: dx / l * S.speed, y: dy / l * S.speed, z: dz / l * S.speed }, until: t + 6 };
          this.bubbles.push(bub);
          this.sv.fx({ k: 'bubble', id: bub.id, p: [m.x, m.y, m.z].map((v) => +v.toFixed(2)), v: [bub.v.x, bub.v.y, bub.v.z].map((v) => +v.toFixed(2)) });
        }
        if (e >= S.time) this.end(b, t);
        break;
      }
      case 'flop': {      // jumps up, comes down belly first on someone
        const S = BOSS.flop, [sx, sz] = D.spot, [fx0, fz0] = D.from;
        if (e < S.rise) {
          const k = e / S.rise, ease = k * k * (3 - 2 * k);
          b.x = fx0 + (sx - fx0) * ease; b.z = fz0 + (sz - fz0) * ease;
          b.y = BOSS.y + S.height * Math.sin(k * Math.PI / 2);
          b.roll = Math.PI * k;
        } else if (e < S.rise + S.fall) {
          const k = (e - S.rise) / S.fall;
          b.x = sx; b.z = sz; b.y = BOSS.y + S.height * (1 - k * k); b.roll = Math.PI * (1 + k);
        } else {
          b.y = BOSS.y; b.roll = 0;
          if (!D.done) {
            D.done = 1;
            for (const p of alive) {
              const dx = p.pos.x - sx, dz = p.pos.z - sz, d = Math.hypot(dx, dz) || 1;
              if (d > S.radius || p.pos.y > 0.7) continue;   // jump to dodge it
              this.hit(p, S.damage, { x: dx / d * 10, y: 8, z: dz / d * 10 });
            }
          }
        }
        if (e >= S.time) { b.roll = 0; this.end(b, t); }
        break;
      }
      case 'kiss': {      // sucks everyone in front of it closer, then a big smooch
        const S = BOSS.kiss;
        if (e < S.smooch) face(tgt);
        const m = this.mouth(b), f = this.fwd(b);
        if (e > 0.4 && e < S.smooch - 0.15 && t >= (D.pullAt || 0)) {
          D.pullAt = t + 0.3;
          for (const p of alive) {
            const dx = m.x - p.pos.x, dz = m.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
            if (d > S.range || d < 1.5 || (-dx * f.x - dz * f.z) / d < 0.3) continue;
            if (p.bot) { p.v.x = dx / d * S.pull; p.v.z = dz / d * S.pull; }
            else this.sv.launch(p, { x: dx / d * S.pull, y: 1.5, z: dz / d * S.pull });
          }
        }
        if (e >= S.smooch && !D.done) {
          D.done = 1;
          this.sv.fx({ k: 'smooch', p: [m.x, m.y, m.z].map((v) => +v.toFixed(2)) });
          for (const p of alive) {
            const dx = p.pos.x - m.x, dz = p.pos.z - m.z, d = Math.hypot(dx, dz) || 1;
            if (d > 3.8) continue;
            this.hit(p, S.damage, { x: dx / d * 14, y: 6, z: dz / d * 14 });
          }
        }
        if (e >= S.time) this.end(b, t);
        break;
      }
      case 'sardines':    // little fish rain down (see tickDrops)
        b.y = BOSS.y + Math.sin(e / BOSS.sardines.time * Math.PI) * 2.5;
        if (e >= BOSS.sardines.time) this.end(b, t);
        break;
      case 'beam': {      // 10 minutes are up: Godzilla breath, then everybody is thrown out
        const S = BOSS.beam;
        const dx = REEF.x - b.x, dz = REEF.z - b.z;
        b.x += dx * Math.min(1, dt * 1.5); b.z += dz * Math.min(1, dt * 1.5);
        b.y += (6 - b.y) * Math.min(1, dt * 1.5);
        if (e > S.charge) b.ry += dt * 1.6;   // sweeps the beam round the reef
        if (e >= S.time && !D.done) {
          D.done = 1;
          const out = [...this.sv.players.values()].filter((p) => p.fight || this.zone(p) === 'reef');
          this.sv.feed(`🔵 SCP-5650 พ่นลำแสง! ${out.map((p) => p.name).join(', ')} โดนเตะออกจากบ่อปลา`);
          for (const p of out) {
            if (p.dead) { p.fight = null; continue; }
            this.leave(p);
            this.sv.send(p.id, { t: 'fx', k: 'center', id: p.id, s: '🔵 โดนลำแสงปลาเตะออก!\n(สู้นานเกิน 10 นาที)', sec: 3 });
          }
          this.boss = null; this.bubbles = []; this.drops = [];
        }
        break;
      }
      default: this.end(b, t);
    }
  }

  end(b, t) {
    b.sk = ''; b.data = null; b.roll = 0; b.next = t + 2.2 + Math.random() * 1.8;
    if (Math.random() < 0.65) {   // swim off to the other side of the reef
      const a = Math.atan2(b.x - REEF.x, b.z - REEF.z) + Math.PI + (Math.random() - 0.5) * 1.6, r = 6 + Math.random() * 10;
      b.roam = [REEF.x + Math.sin(a) * r, REEF.z + Math.cos(a) * r]; b.roamUntil = t + 4;
    }
  }

  tickBubbles(dt, t) {
    const S = BOSS.bubbles;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const u = this.bubbles[i];
      u.p.x += u.v.x * dt; u.p.y += u.v.y * dt; u.p.z += u.v.z * dt;
      let who = null;
      for (const p of this.fighters()) {
        if (Math.hypot(p.pos.x - u.p.x, p.pos.y + 0.9 - u.p.y, p.pos.z - u.p.z) < S.radius) { who = p; break; }
      }
      const gone = t > u.until || u.p.y < 0.2 || Math.hypot(u.p.x - REEF.x, u.p.z - REEF.z) > REEF.r;
      if (!who && !gone) continue;
      this.bubbles.splice(i, 1);
      this.sv.fx({ k: 'pop', id: u.id, who: who ? who.id : 0 });
      if (who) {
        who.stunUntil = Math.max(who.stunUntil || 0, t + 1); who.stunWhy = 'bubble';
        this.hit(who, S.damage, { x: u.v.x * 0.4, y: 11, z: u.v.z * 0.4 });
      }
    }
  }

  tickDrops(t) {
    const S = BOSS.sardines;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      if (t < d.at) continue;
      this.drops.splice(i, 1);
      for (const p of this.fighters()) {
        const dx = p.pos.x - d.x, dz = p.pos.z - d.z, l = Math.hypot(dx, dz) || 1;
        if (l < S.radius && p.pos.y < 1.2) this.hit(p, S.damage, { x: dx / l * 4, y: 6, z: dz / l * 4 });
      }
    }
  }

  // bots: hit the fish, use items on it, jump the belly flop
  botFight(p, t) {
    const b = this.boss;
    if (!b || b.dead) return { mx: 0, mz: 0 };
    const q = this.nearest(p.pos.x, p.pos.z);
    const dx = q.x - p.pos.x, dz = q.z - p.pos.z, d = Math.hypot(dx, dz);
    p.ry = Math.atan2(dx, dz);
    let mx = 0, mz = 0;
    if (d > BOSS.halfWidth + 1.1) { mx = dx / d; mz = dz / d; }
    if (b.sk === 'flop') {   // run from the landing spot, jump just before it lands
      const [sx, sz] = b.data.spot, e = t - b.t0, ox = p.pos.x - sx, oz = p.pos.z - sz, od = Math.hypot(ox, oz) || 1;
      if (od < BOSS.flop.radius + 1) { mx = ox / od; mz = oz / od; }
      if (e > BOSS.flop.rise + BOSS.flop.fall - 0.3 && p.onGround && od < BOSS.flop.radius + 1) p.v.y = 9;
    }
    const ready = (p.cd[p.item] || 0) <= t;
    if (this.canHit(p, p.item === 'sword' ? ITEMS.sword.range : t < p.waterUntil ? 4 : PUNCH.range) && Math.random() < 0.05) this.sv.attack(p);
    if (ready && Math.random() < 0.04) {
      if (p.item === 'tnt' && d < 3.5) this.sv.useItem(p);
      else if (p.item === 'rifle' && d > 3) {
        const e = 0.05;
        this.sv.useItem(p, { d: [q.x - p.pos.x + (Math.random() - 0.5) * d * e, b.y - p.pos.y - 1.6, q.z - p.pos.z + (Math.random() - 0.5) * d * e] });
      } else if (p.item === 'water' || p.item === 'mask' || (p.item === 'grapes' && p.hp < 60)) this.sv.useItem(p);
    }
    return { mx, mz };
  }

  snap(t) {
    const b = this.boss, P = pond();
    const out = {};
    if (P) out.pd = [this.ice ? 0 : 1, +Math.max(0, this.readyAt - t).toFixed(0), this.waiting.size, +(this.countEnd ? Math.max(0, this.countEnd - t) : 0).toFixed(1)];
    if (b) {
      out.bs = {
        p: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)], ry: +b.ry.toFixed(3), rl: +b.roll.toFixed(2),
        hp: Math.ceil(b.hp), sk: b.sk, se: +(t - b.t0).toFixed(2), tl: Math.max(0, Math.ceil(BOSS.fightTime - (t - b.start))),
        sd: b.data && b.data.spot ? b.data.spot.map((v) => +v.toFixed(2)) : undefined,
      };
    }
    return out;
  }
}

// the fish's body as a box people bump into (shared with the client)
export function pushOutOfFish(pos, x, y, z, ry) {
  const f = (BOSS.head - BOSS.tail) / 2;
  return pushOutOfTractor(pos, { x: x + Math.sin(ry) * f, y: y - 1.5, z: z + Math.cos(ry) * f, ry }, [BOSS.halfWidth, (BOSS.head + BOSS.tail) / 2], 3);
}
