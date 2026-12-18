// Traffic, hazards and pickups. A director lays a weaving "racing line"
// ahead of you: tokens, gates and boost rings follow it, static hazards crowd
// it, and boats are launched on courses timed to cross your path.
import * as THREE from 'three';
import { rng, clamp, lerp, smooth, damp, wrapAngle, waveHeight } from './util.js';
import { MAT, blob, makeSpeedboat, makeFishingBoat, makeYacht, makeJetSki, Rider, SKI, makeBuoy, makeRock, makeDebris, makePylon, makeToken, makeBoostRing } from './models.js';

const R = rng((Math.random() * 1e9) | 0);

// --- 2D geometry -------------------------------------------------------------
function segPointDist(ax, az, bx, bz, px, pz) {
  const sx = bx - ax, sz = bz - az;
  const l2 = sx * sx + sz * sz || 1e-6;
  const t = clamp(((px - ax) * sx + (pz - az) * sz) / l2, 0, 1);
  return Math.hypot(ax + sx * t - px, az + sz * t - pz);
}
function pointBox(u, v, hw, hl) {
  const dx = Math.max(Math.abs(u) - hw, 0), dz = Math.max(Math.abs(v) - hl, 0);
  return Math.hypot(dx, dz);
}
// Distance from a segment to an oriented rectangle (0 if they overlap).
function segBoxDist(ax, az, bx, bz, o) {
  const c = Math.cos(o.ang || 0), s = Math.sin(o.ang || 0);
  // box frame: right = (c, s), forward = (s, -c)
  const tu = (x, z) => (x - o.x) * c + (z - o.z) * s;
  const tv = (x, z) => (x - o.x) * s - (z - o.z) * c;
  const u0 = tu(ax, az), v0 = tv(ax, az), u1 = tu(bx, bz), v1 = tv(bx, bz);
  // Liang-Barsky clip for overlap
  let t0 = 0, t1 = 1;
  const du = u1 - u0, dv = v1 - v0;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  if (clip(-du, u0 + o.hw) && clip(du, o.hw - u0) && clip(-dv, v0 + o.hl) && clip(dv, o.hl - v0)) return 0;
  let d = Math.min(pointBox(u0, v0, o.hw, o.hl), pointBox(u1, v1, o.hw, o.hl));
  for (const [cu, cv] of [[-o.hw, -o.hl], [o.hw, -o.hl], [o.hw, o.hl], [-o.hw, o.hl]]) d = Math.min(d, segPointDist(u0, v0, u1, v1, cu, cv));
  return d;
}
export function shapeDist(ax, az, bx, bz, o) {
  if (o.type === 'circle') return segPointDist(ax, az, bx, bz, o.x, o.z) - o.r;
  return segBoxDist(ax, az, bx, bz, o);
}

// --- boat specs -----------------------------------------------------------
const SPECS = {
  speed: { make: makeSpeedboat, sp: [15, 26], turn: 0.5, wake: { strength: 0.8, foam: 1.1 }, bow: 0.3 },
  fishing: { make: makeFishingBoat, sp: [6, 10], turn: 0.25, wake: { strength: 0.55, foam: 0.7 }, bow: 0.3 },
  yacht: { make: makeYacht, sp: [7, 12], turn: 0.18, wake: { strength: 1.05, foam: 0.9 }, bow: 0.32 },
  jetski: { make: null, sp: [17, 27], turn: 1.2, wake: { strength: 0.42, foam: 1.2 }, bow: 0.1 },
};
const LIVERIES = [
  { deck: 0xf2f2f0, hull: 0x101418, accent: 0x2ad46a, accent2: 0xffffff },
  { deck: 0xffd21f, hull: 0x111111, accent: 0x111111, accent2: 0xffffff },
  { deck: 0x1a1a1e, hull: 0xd81e2a, accent: 0xffffff, accent2: 0xff9a1a },
  { deck: 0xf4f6f8, hull: 0x7a1fb8, accent: 0x18d0e6, accent2: 0xffffff },
  { deck: 0x26c8e8, hull: 0x0d1d2e, accent: 0xffffff, accent2: 0xffd21f },
];

export class Hazards {
  constructor(scene, world, wakes) {
    this.scene = scene; this.world = world; this.wakes = wakes;
    this.group = new THREE.Group(); scene.add(this.group);
    this.pickGroup = new THREE.Group(); scene.add(this.pickGroup);
    this.boats = []; this.statics = []; this.pickups = []; this.gates = [];
    this.onEvent = () => {};
    this.templates = { speed: [], fishing: [], yacht: [] };
    for (let i = 0; i < 5; i++) this.templates.speed.push(makeSpeedboat(i * 101 + 5));
    for (let i = 0; i < 3; i++) this.templates.fishing.push(makeFishingBoat(i * 77 + 3));
    for (let i = 0; i < 3; i++) this.templates.yacht.push(makeYacht(i * 53 + 9));
    for (const k in this.templates) for (const t of this.templates[k]) t.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.skiPool = LIVERIES.map((lv, i) => {
      const ski = makeJetSki(lv);
      const mats = {
        vest: new THREE.MeshPhysicalMaterial({ color: [0x2a2a2a, 0xffd21f, 0x1a6ae0, 0x2ad46a, 0xe02a5a][i], roughness: 0.6, sheen: 0.4 }),
        helmet: new THREE.MeshPhysicalMaterial({ color: lv.hull, roughness: 0.25, clearcoat: 1 }),
        accent: new THREE.MeshPhysicalMaterial({ color: lv.accent, roughness: 0.3, clearcoat: 1 }),
      };
      const rider = new Rider({ materials: mats });
      ski.add(rider.root);
      ski.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      return { ski, rider, used: false };
    });
    this.tpl = {
      buoyRed: makeBuoy('red'), buoyGreen: makeBuoy('green'), buoyYellow: makeBuoy('yellow'),
      pylon: makePylon(), token: makeToken(), boost: makeBoostRing(),
    };
    for (const k of ['buoyRed', 'buoyGreen', 'buoyYellow', 'pylon']) this.tpl[k].traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const strip = new THREE.PlaneGeometry(1, 1.4); strip.rotateX(-Math.PI / 2);
    this.stripGeo = strip;
    this.stripMat = () => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.55, 0.12) }, uTime: { value: 0 }, uOn: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uColor; uniform float uTime; uniform float uOn; varying vec2 vUv;
        void main(){ float chev = step(0.5, fract(vUv.x * 6.0 + abs(vUv.y - 0.5) * 2.0 - uTime * 1.5));
          float edge = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
          float a = (0.25 + 0.45 * chev) * edge * uOn;
          gl_FragColor = vec4(uColor * a * 1.6, a); }`,
    });
    this.tmpObs = [];
    this.collars = [];
    this.reset(0, 0);
  }

  // Clear everything and start laying hazards ahead of a new run.
  reset(px, pz) {
    for (const b of this.boats) this.removeBoat(b, true);
    for (const s of this.statics) this.group.remove(s.mesh);
    for (const p of this.pickups) this.pickGroup.remove(p.mesh);
    for (const g of this.gates) { this.group.remove(g.a, g.b); this.pickGroup.remove(g.strip); }
    this.boats = []; this.statics = []; this.pickups = []; this.gates = [];
    this.cursor = -pz + 70;          // distance up to which statics are laid
    this.route = [];                 // racing line control points {d, x}
    this.routeEnd = -pz;
    this.addRoutePoint(-pz - 40, px);
    this.nextToken = -pz + 90; this.nextGate = -pz + 160; this.nextBoost = -pz + 420;
    this.spawnTimer = 1.5;
    this.gateStreak = 0;
    this.time = 0;
    this.prefill = true;
  }

  // Seed a busy waterway immediately: boats already underway ahead.
  prefillTraffic(player) {
    this.prefill = false;
    for (let i = 0; i < 9; i++) {
      const z = player.z - 130 - i * R.range(45, 95);
      const lim = this.world.limits(z);
      const x = lerp(lim.l + 12, lim.r - 12, R());
      if (!this.clearOf(x, z, 12) || Math.abs(x - player.x) < 8 && z > player.z - 200) continue;
      let ok = true;
      for (const b of this.boats) if (Math.hypot(b.x - x, b.z - z) < 35) ok = false;
      if (!ok) continue;
      const kind = R.pick(['speed', 'speed', 'fishing', 'yacht', 'jetski', 'jetski']);
      const mode = R.pick(['with', 'oncoming', 'cross', 'cross']);
      const heading = mode === 'with' ? R.range(-0.3, 0.3) : mode === 'oncoming' ? Math.PI + R.range(-0.3, 0.3) : R.sign() * R.range(1, 1.8);
      const sp = R.range(SPECS[kind].sp[0], SPECS[kind].sp[1]) * (mode === 'with' ? 0.6 : 1);
      const b = this.addBoat(kind, x, z, heading, sp, mode);
      if (b) for (let k = 0; k < 40; k++) { b.emitter.pts.push({ x: b.x - Math.sin(heading) * sp * (40 - k) * 0.15, z: b.z + Math.cos(heading) * sp * (40 - k) * 0.15, t: this.wakes.time - (40 - k) * 0.15, sp, end: false, along: k * sp * 0.15 }); }
    }
  }

  // --- racing line ----------------------------------------------------------
  addRoutePoint(d, x) { this.route.push({ d, x }); this.routeEnd = d; }
  extendRoute(to, diff) {
    while (this.routeEnd < to) {
      const last = this.route[this.route.length - 1];
      const d = last.d + R.range(55, 110) - diff * 20;
      const lim = this.world.limits(-d);
      const pad = 14;
      const amp = lerp(18, 45, diff);
      let x = last.x + R.range(-amp, amp);
      x = clamp(x, lim.l + pad, lim.r - pad);
      this.addRoutePoint(d, x);
    }
    while (this.route.length > 4 && this.route[1].d < this.cursor - 600) this.route.shift();
  }
  routeX(d) {
    const rt = this.route;
    for (let i = 1; i < rt.length; i++) if (d <= rt[i].d) {
      const a = rt[i - 1], b = rt[i];
      const t = smooth(0, 1, (d - a.d) / (b.d - a.d));
      return lerp(a.x, b.x, t);
    }
    return rt[rt.length - 1].x;
  }

  // --- spawning helpers -----------------------------------------------------
  // Largest free lateral gap in a band, counting every fixed obstacle.
  freeGap(z, band, extra) {
    const lim = this.world.limits(z);
    const iv = [];
    const obs = this.world.obstaclesNear(z - band, z + band, []);
    for (const s of this.statics) obs.push(s.shape);
    if (extra) obs.push(extra);
    for (const o of obs) {
      if (Math.abs(o.z - z) > band + (o.hl || o.r || 0) + 2) continue;
      const w = o.type === 'circle' ? o.r : Math.max(o.hw, o.hl);
      iv.push([o.x - w - 1.2, o.x + w + 1.2]);
    }
    iv.sort((a, b) => a[0] - b[0]);
    let best = 0, cur = lim.l;
    for (const [a, b] of iv) { if (a > cur) best = Math.max(best, a - cur); cur = Math.max(cur, b); }
    best = Math.max(best, lim.r - cur);
    return best;
  }
  clearOf(x, z, r) {
    const obs = this.world.obstaclesNear(z - 20, z + 20, []);
    for (const s of this.statics) obs.push(s.shape);
    for (const o of obs) if (shapeDist(x, z, x, z + 0.01, o) < r) return false;
    for (const g of this.gates) if (Math.hypot(g.cx - x, g.cz - z) < r + g.w * 0.6 + 3) return false;
    return true;
  }

  addStatic(kind, x, z, opts = {}) {
    let mesh, shape, h = 1.5, bob = 1, collar = 0;
    if (kind === 'buoy') {
      const t = opts.color || R.pick(['buoyRed', 'buoyGreen', 'buoyYellow']);
      mesh = this.tpl[t].clone(); shape = { type: 'circle', x, z, r: 0.8 }; h = 2; collar = 0.85;
    } else if (kind === 'rock') {
      const size = opts.size || R.range(1.2, 2.8);
      mesh = makeRock(R() * 1e6 | 0, size); shape = { type: 'circle', x, z, r: size * 1.05 }; h = size * 0.6; bob = 0; collar = size;
    } else if (kind === 'debris') {
      const type = R.pick(['log', 'log', 'pallet', 'barrel', 'crate']);
      this.debrisTpl = this.debrisTpl || {};
      const list = this.debrisTpl[type] = this.debrisTpl[type] || [];
      if (list.length < 3) { const t = makeDebris(type, list.length * 31 + 7); t.traverse((o) => { if (o.isMesh) o.castShadow = true; }); list.push(t); }
      const tpl = R.pick(list);
      mesh = tpl.clone();
      mesh.userData = tpl.userData;
      const ud = mesh.userData;
      const ang = R() * Math.PI;
      mesh.rotation.y = -ang;
      shape = { type: 'box', x, z, hw: ud.hw, hl: ud.hl, ang, h: ud.h };
      h = ud.h; collar = 0;
    } else if (kind === 'pylon') {
      mesh = this.tpl.pylon.clone(); shape = { type: 'circle', x, z, r: 0.6 }; h = 3.5; collar = 0.7;
    }
    shape.h = h; shape.kind = kind;
    mesh.position.set(x, 0, z);
    if (kind !== 'debris' && kind !== 'pylon') mesh.rotation.y = R() * 6.28;
    this.group.add(mesh);
    const s = { kind, mesh, shape, bob, collar, seed: R() * 6, drift: kind === 'debris' ? R.range(-0.3, 0.3) : 0 };
    this.statics.push(s);
    return s;
  }

  placeHazard(kind, x, z, opts) {
    const r = kind === 'rock' ? 3.5 : 2.2;
    if (!this.clearOf(x, z, r)) return null;
    const lim = this.world.limits(z);
    if (x < lim.l + 2 || x > lim.r - 2) return null;
    const probe = kind === 'rock' ? { type: 'circle', x, z, r: 3 } : { type: 'circle', x, z, r: 1.2 };
    if (this.freeGap(z, 8, probe) < 9) return null;
    return this.addStatic(kind, x, z, opts);
  }

  layStatics(playerD, diff, playerX = 0) {
    const target = playerD + 430;
    this.extendRoute(target + 300, diff);
    while (this.cursor < target) {
      const len = R.range(35, 80) - diff * 15;
      const d0 = this.cursor, d1 = this.cursor + len;
      this.cursor = d1;
      const calm = R() < lerp(0.35, 0.08, diff);
      if (calm) continue;
      const pattern = R.pick(diff < 0.25 ? ['scatter', 'buoys', 'debris', 'scatter'] : ['scatter', 'buoys', 'debris', 'rocks', 'squeeze', 'scatter', 'squeeze']);
      const n = Math.round(lerp(1, 4, diff) + R.range(0, 2) + (pattern === 'rocks' || pattern === 'debris' ? 1 : 0));
      for (let i = 0; i < n; i++) {
        const d = lerp(d0, d1, R());
        const z = -d;
        const lim = this.world.limits(z);
        const rx = this.routeX(d);
        let x;
        // a share of hazards crowd the racing line, the rest scatter
        const roll = R();
        if (pattern === 'squeeze' || roll < 0.35) x = rx + R.sign() * R.range(3.5, 7.5);
        else if (roll < 0.35 + 0.15 + 0.1 * diff) x = playerX + R.range(-2.5, 2.5); // punish holding a straight line
        else x = lerp(lim.l + 6, lim.r - 6, R());
        const kind = pattern === 'buoys' ? 'buoy' : pattern === 'debris' ? (R() < 0.8 ? 'debris' : 'buoy') : pattern === 'rocks' ? (R() < 0.75 ? 'rock' : 'debris') : R.pick(['buoy', 'debris', 'rock', 'debris', 'buoy']);
        this.placeHazard(kind, x, z, { size: kind === 'rock' ? R.range(1.2, 2.2 + diff) : undefined });
      }
    }
    // pickups along the racing line
    while (this.nextToken < target) {
      const d0 = this.nextToken;
      const count = R.int(5, 8);
      for (let i = 0; i < count; i++) {
        const d = d0 + i * 7;
        const x = this.routeX(d);
        if (this.clearOf(x, -d, 2.2)) this.addPickup('token', x, -d);
      }
      this.nextToken = d0 + count * 7 + R.range(60, 140);
    }
    while (this.nextGate < target) {
      const d = this.nextGate;
      this.addGate(d, diff);
      this.nextGate = d + R.range(170, 300);
    }
    while (this.nextBoost < target) {
      const d = this.nextBoost;
      const x = this.routeX(d) + R.range(-4, 4);
      if (this.clearOf(x, -d, 3)) this.addPickup('boost', x, -d);
      this.nextBoost = d + R.range(450, 800);
    }
  }

  addPickup(kind, x, z) {
    const mesh = this.tpl[kind].clone();
    mesh.position.set(x, 1, z);
    this.pickGroup.add(mesh);
    const dir = this.routeDir(-z);
    if (kind === 'boost') mesh.rotation.y = -dir;
    this.pickups.push({ kind, mesh, x, z, taken: false, t: R() * 6, dir });
  }
  routeDir(d) {
    const a = this.routeX(d - 3), b = this.routeX(d + 3);
    return Math.atan2(b - a, 6);
  }

  addGate(d, diff) {
    const cx = this.routeX(d), z = -d;
    const w = lerp(10, 6.8, diff);
    const ang = this.routeDir(d);
    const c = Math.cos(ang), s = Math.sin(ang);
    const ax = cx - c * w / 2, az = z - s * w / 2, bx = cx + c * w / 2, bz = z + s * w / 2;
    if (!this.clearOf(ax, az, 2.5) || !this.clearOf(bx, bz, 2.5)) return;
    const lim = this.world.limits(z);
    if (ax < lim.l + 2 || bx > lim.r - 2) return;
    const pa = this.addStatic('pylon', ax, az), pb = this.addStatic('pylon', bx, bz);
    const strip = new THREE.Mesh(this.stripGeo, this.stripMat());
    strip.position.set(cx, 0.2, z); strip.rotation.y = -ang; strip.scale.set(w - 1.2, 1, 1);
    strip.renderOrder = 3;
    this.pickGroup.add(strip);
    this.gates.push({ a: pa.mesh, b: pb.mesh, pa, pb, strip, ax, az, bx, bz, cx, cz: z, w, state: 'open', fade: 1 });
  }

  // --- traffic --------------------------------------------------------------
  spawnBoat(player, diff) {
    const w = { speed: 0.34, fishing: 0.16 + 0.04 * diff, yacht: 0.13, jetski: 0.3 };
    let rr = R() * (w.speed + w.fishing + w.yacht + w.jetski), kind = 'speed';
    for (const k in w) { if (rr < w[k]) { kind = k; break; } rr -= w[k]; }
    const spec = SPECS[kind];
    const mr = R();
    const mode = mr < 0.4 + 0.15 * diff ? 'cross' : mr < 0.72 ? 'oncoming' : 'with';
    let speed = R.range(spec.sp[0], spec.sp[1]) * lerp(0.85, 1.2, diff);
    let heading;
    if (mode === 'cross') heading = R.sign() * R.range(0.95, 1.95);
    else if (mode === 'oncoming') heading = Math.PI + R.range(-0.3, 0.3);
    else { heading = R.range(-0.25, 0.25); speed = Math.min(speed, Math.max(6, player.speed * 0.55)); }
    const vp = Math.max(player.speed, 20);
    for (let tries = 0; tries < 6; tries++) {
      const tA = R.range(6, 10.5) * lerp(1.1, 0.85, diff);
      const zI = player.z - vp * tA;
      const lim = this.world.limits(zI);
      const aim = R() < 0.35 + 0.4 * Math.min(diff, 1);
      const xI = aim ? clamp(player.x + R.range(-10, 10), lim.l + 8, lim.r - 8) : lerp(lim.l + 10, lim.r - 10, R());
      const dx = Math.sin(heading), dz = -Math.cos(heading);
      let sx = xI - dx * speed * tA, sz = zI - dz * speed * tA;
      // crossing boats emerge from near the banks if their course starts on land
      const sl = this.world.limits(sz);
      if (sx < sl.l + 6 || sx > sl.r - 6) {
        const edge = sx < sl.l + 6 ? sl.l + 6 : sl.r - 6;
        const k = Math.abs(dx) > 0.2 ? (edge - xI) / -dx : 0;
        if (k <= 0) continue;
        sx = xI - dx * k; sz = zI - dz * k;
      }
      if (player.z - sz < 120 || player.z - sz > 900) continue;
      let ok = true;
      for (const b of this.boats) {
        const bx = b.x + Math.sin(b.heading) * b.speed * tA, bz = b.z - Math.cos(b.heading) * b.speed * tA;
        if (Math.hypot(bx - xI, bz - zI) < 22 || Math.hypot(b.x - sx, b.z - sz) < 30) { ok = false; break; }
      }
      if (!ok) continue;
      if (!this.clearOf(sx, sz, 12)) continue;
      this.addBoat(kind, sx, sz, heading, speed, mode);
      return true;
    }
    return false;
  }

  spawnAmbient(player, diff) {
    const z = player.z - R.range(380, 900);
    const lim = this.world.limits(z);
    const x = lerp(lim.l + 12, lim.r - 12, R());
    if (!this.clearOf(x, z, 14)) return;
    for (const b of this.boats) if (Math.hypot(b.x - x, b.z - z) < 40) return;
    const kind = R.pick(['speed', 'speed', 'fishing', 'yacht', 'jetski', 'yacht']);
    const mode = R.pick(['with', 'oncoming', 'oncoming', 'cross']);
    const heading = mode === 'with' ? R.range(-0.3, 0.3) : mode === 'oncoming' ? Math.PI + R.range(-0.3, 0.3) : R.sign() * R.range(1, 1.8);
    const sp = R.range(SPECS[kind].sp[0], SPECS[kind].sp[1]) * (mode === 'with' ? 0.6 : 1);
    this.addBoat(kind, x, z, heading, sp, mode);
  }

  addBoat(kind, x, z, heading, speed, mode) {
    let mesh, rider = null, poolItem = null, L, B, H, draft;
    if (kind === 'jetski') {
      poolItem = this.skiPool.find((p) => !p.used);
      if (!poolItem) return;
      poolItem.used = true;
      mesh = poolItem.ski; rider = poolItem.rider;
      L = 3.2; B = 1.2; H = 1.8; draft = 0.05;
    } else {
      const tpl = R.pick(this.templates[kind]);
      mesh = tpl.clone();
      ({ L, B, H, draft } = tpl.userData);
    }
    const spec = SPECS[kind];
    const shadow = blob(B * 1.5, L * 1.2);
    this.group.add(mesh, shadow);
    const em = this.wakes.addEmitter({ beam: B, strength: spec.wake.strength, foam: spec.wake.foam, maxAge: kind === 'jetski' ? 5 : 9, spacing: kind === 'jetski' ? 0.9 : 1.5 });
    const b = {
      kind, mesh, rider, poolItem, shadow, emitter: em, L, B, H, draft, x, z, heading, target: heading, speed, cruise: speed, mode,
      nextTurn: this.time + R.range(2, 7), roll: 0, pitch: 0, y: 0, vyaw: 0, weave: R() * 6, nearT: -9, minD: 99, steerAvoid: 0,
      shape: { type: 'box', x, z, hw: B * 0.46, hl: L * 0.47, ang: heading, h: H, kind },
    };
    this.boats.push(b);
    return b;
  }
  removeBoat(b, now = false) {
    this.group.remove(b.mesh, b.shadow);
    if (b.poolItem) b.poolItem.used = false;
    this.wakes.removeEmitter(b.emitter);
    if (!now) this.boats.splice(this.boats.indexOf(b), 1);
  }

  updateBoat(b, dt, t, diff) {
    const lim = this.world.limits(b.z);
    // occasional course changes keep gaps shifting
    if (t > b.nextTurn) {
      const k = R();
      if (b.mode === 'cross') b.target = k < 0.25 ? -b.target : k < 0.4 ? (R() < 0.5 ? R.range(-0.3, 0.3) : Math.PI + R.range(-0.3, 0.3)) : Math.sign(b.target) * R.range(0.8, 1.9);
      else if (b.mode === 'with' || b.mode === 'oncoming') b.target = (b.mode === 'with' ? 0 : Math.PI) + R.range(-0.5, 0.5) + (k < 0.2 + 0.2 * diff ? R.sign() * R.range(0.6, 1.2) : 0);
      b.cruise = R.range(SPECS[b.kind].sp[0], SPECS[b.kind].sp[1]) * lerp(0.85, 1.2, diff);
      b.nextTurn = t + R.range(3, 8) * lerp(1.2, 0.6, diff);
    }
    let target = b.target;
    if (b.kind === 'jetski') target += Math.sin(t * 1.3 + b.weave) * 0.45;
    // stay in the channel
    const fx = Math.sin(b.heading);
    if (b.x < lim.l + 25 && fx < 0.2) target = R.range(0.4, 1.2) * (b.mode === 'oncoming' ? -1 : 1) + (b.mode === 'oncoming' ? Math.PI : 0);
    if (b.x > lim.r - 25 && fx > -0.2) target = -R.range(0.4, 1.2) * (b.mode === 'oncoming' ? -1 : 1) + (b.mode === 'oncoming' ? Math.PI : 0);
    if (b.x < lim.l + 25 || b.x > lim.r - 25) b.target = target;
    // look ahead for fixed obstacles and other boats
    const look = b.L * 0.5 + b.speed * 2.2;
    const hx = b.x + Math.sin(b.heading) * look, hz = b.z - Math.cos(b.heading) * look;
    let avoid = 0;
    this.tmpObs.length = 0;
    const near = this.world.obstaclesNear(b.z - look - 10, b.z + look + 10, this.tmpObs);
    for (const o of near) {
      const dd = shapeDist(b.x, b.z, hx, hz, o);
      if (dd < b.B + 4) {
        const side = (o.x - b.x) * Math.cos(b.heading) + (o.z - b.z) * Math.sin(b.heading);
        avoid += side > 0 ? -1 : 1;
      }
    }
    for (const o of this.boats) {
      if (o === b) continue;
      const dd = Math.hypot(o.x - hx, o.z - hz);
      if (dd < (o.L + b.L) * 0.6 + 6) {
        const side = (o.x - b.x) * Math.cos(b.heading) + (o.z - b.z) * Math.sin(b.heading);
        avoid += (side > 0 ? -1 : 1) * (b.L <= o.L ? 1 : 0.4);
      }
    }
    b.steerAvoid = damp(b.steerAvoid, clamp(avoid, -1, 1), 3, dt);
    target += b.steerAvoid * 0.9;
    const turn = SPECS[b.kind].turn;
    const dh = clamp(wrapAngle(target - b.heading), -turn * dt, turn * dt);
    b.heading = wrapAngle(b.heading + dh);
    b.vyaw = damp(b.vyaw, dh / dt, 4, dt);
    b.speed = damp(b.speed, b.cruise * (1 - Math.abs(b.steerAvoid) * 0.3), 0.6, dt);
    b.x += Math.sin(b.heading) * b.speed * dt;
    b.z -= Math.cos(b.heading) * b.speed * dt;
    // float on the swell
    const fwdX = Math.sin(b.heading), fwdZ = -Math.cos(b.heading);
    const hb = waveHeight(b.x + fwdX * b.L * 0.35, b.z + fwdZ * b.L * 0.35, t), hs = waveHeight(b.x - fwdX * b.L * 0.35, b.z - fwdZ * b.L * 0.35, t);
    const hl = waveHeight(b.x - fwdZ * b.B * 0.5, b.z + fwdX * b.B * 0.5, t), hr = waveHeight(b.x + fwdZ * b.B * 0.5, b.z - fwdX * b.B * 0.5, t);
    const damping = b.kind === 'yacht' ? 0.35 : b.kind === 'fishing' ? 0.6 : 1;
    const wy = (hb + hs + hl + hr) * 0.25 + this.wakes.heightAt(b.x, b.z, b.emitter) * 0.6;
    b.y = damp(b.y, wy * damping, 6, dt);
    const plane = b.kind === 'speed' || b.kind === 'jetski' ? clamp(b.speed / 25, 0, 1) * 0.06 : 0.01;
    b.pitch = damp(b.pitch, Math.atan2(hb - hs, b.L * 0.7) * damping + plane, 5, dt);
    const lean = b.kind === 'jetski' ? -b.vyaw * 0.35 : b.kind === 'speed' ? -b.vyaw * 0.25 : 0;
    b.roll = damp(b.roll, Math.atan2(hl - hr, b.B) * damping * 0.8 + lean, 5, dt);
    b.mesh.position.set(b.x, b.y - b.draft, b.z);
    b.mesh.rotation.set(b.pitch, -b.heading, b.roll, 'YXZ');
    b.shadow.position.set(b.x, b.y + 0.08, b.z); b.shadow.rotation.y = -b.heading;
    b.shape.x = b.x; b.shape.z = b.z; b.shape.ang = b.heading;
    const em = b.emitter;
    const bowOff = b.L * SPECS[b.kind].bow;
    em.x = b.x + fwdX * bowOff; em.z = b.z + fwdZ * bowOff; em.speed = b.speed;
    if (b.rider) {
      b.rider.pose(riderPose(b.vyaw * 0.6, 0.3, 0, 0, b.mesh.userData.steer, Math.sin(t * 0.7 + b.weave) * 0.2));
      b.mesh.userData.steer.rotation.y = clamp(-b.vyaw * 0.5, -0.5, 0.5);
    }
  }

  // --- per-frame update -----------------------------------------------------
  update(dt, t, player, diff) {
    this.time = t;
    const pd = -player.z;
    this.layStatics(pd, diff, player.x);
    if (this.prefill) this.prefillTraffic(player);
    // traffic
    this.spawnTimer -= dt;
    const want = Math.round(lerp(5, 14, Math.min(diff, 1)) + Math.max(0, diff - 1) * 8);
    if (this.spawnTimer <= 0) {
      this.spawnTimer = R.range(0.3, 0.8);
      const ahead = this.boats.filter((b) => b.z < player.z + 20 && b.z > player.z - 330).length;
      if (ahead < want) this.spawnBoat(player, diff);
      // ambient traffic further out keeps the waterway busy to the horizon
      const far = this.boats.filter((b) => b.z <= player.z - 330).length;
      if (far < 4 + 3 * Math.min(diff, 1) && this.boats.length < 22) this.spawnAmbient(player, diff);
    }
    for (let i = this.boats.length - 1; i >= 0; i--) {
      const b = this.boats[i];
      this.updateBoat(b, dt, t, diff);
      const lim = this.world.limits(b.z);
      if (b.z > player.z + 90 || b.z < player.z - 1100 || b.x < lim.l - 40 || b.x > lim.r + 60) this.removeBoat(b);
    }
    // statics: bob, drift, cull behind
    this.collars.length = 0;
    for (let i = this.statics.length - 1; i >= 0; i--) {
      const s = this.statics[i];
      if (s.shape.z > player.z + 60) { this.group.remove(s.mesh); this.statics.splice(i, 1); continue; }
      if (s.drift) { s.shape.x += s.drift * dt; s.mesh.position.x = s.shape.x; }
      if (s.bob) {
        const h = waveHeight(s.shape.x, s.shape.z, t) + this.wakes.heightAt(s.shape.x, s.shape.z) * 0.8;
        s.mesh.position.y = s.kind === 'debris' ? h - 0.1 : h - 0.15;
        s.mesh.rotation.x = Math.sin(t * 1.3 + s.seed) * 0.08;
        s.mesh.rotation.z = Math.cos(t * 1.1 + s.seed) * 0.08;
      }
      if (s.collar && Math.abs(s.shape.z - player.z) < 320) this.collars.push({ x: s.shape.x, z: s.shape.z, r: s.collar, str: s.kind === 'rock' ? 0.9 : 0.55, seed: s.seed });
      if (s.kind === 'pylon' && s.mesh.userData.flag) s.mesh.children.forEach((c) => { if (c.geometry && c.geometry.type === 'PlaneGeometry') c.rotation.y = Math.sin(t * 6 + s.seed) * 0.35 - 0.5; });
    }
    // pickups
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.z > player.z + 30) { this.pickGroup.remove(p.mesh); this.pickups.splice(i, 1); continue; }
      p.t += dt;
      const h = waveHeight(p.x, p.z, t);
      if (p.kind === 'token') {
        p.mesh.position.y = h + 1.15 + Math.sin(p.t * 2.2) * 0.12;
        p.mesh.rotation.y = p.t * 2.4;
      } else {
        p.mesh.position.y = h + 1.75;
        p.mesh.rotation.z = p.t * 0.6;
      }
      if (p.taken) {
        // shrink and zip upward so it never fills the camera
        p.fade = (p.fade ?? 1) - dt * 5;
        const k = Math.max(0.01, p.fade);
        p.mesh.scale.setScalar((p.kind === 'token' ? 1.3 : 1) * k * k);
        p.mesh.position.y += (1 - p.fade) * 3;
        if (p.fade <= 0) { this.pickGroup.remove(p.mesh); this.pickups.splice(i, 1); }
      }
      p.mesh.visible = p.z > player.z - 300;
    }
    // gates
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.strip.material.uniforms.uTime.value = t;
      g.strip.position.y = waveHeight(g.cx, g.cz, t) + 0.12;
      if (g.state !== 'open') {
        g.fade -= dt * 0.8;
        g.strip.material.uniforms.uOn.value = Math.max(0, g.fade);
      }
      if (g.cz > player.z + 60) { this.pickGroup.remove(g.strip); this.gates.splice(i, 1); }
    }
  }

  // Collisions, near misses, pickups and gates against the player capsule.
  interact(player, prevX, prevZ) {
    const fx = Math.sin(player.heading), fz = -Math.cos(player.heading);
    const ax = player.x + fx * 1.2, az = player.z + fz * 1.2, bx = player.x - fx * 1.15, bz = player.z - fz * 1.15;
    const rad = 0.55;
    const alt = player.alt;
    const near = 2.6;
    const check = (o, owner) => {
      const d = shapeDist(ax, az, bx, bz, o) - rad;
      if (d < 0 && alt < (o.h ?? 2) - 0.1) return { hit: true, o, owner };
      if (d < 0) { owner.airOver = true; return null; }
      const key = owner;
      if (d < near) {
        key.minD = Math.min(key.minD ?? 99, d);
        key.nearActive = true;
      } else if (key.nearActive && d > near + 0.8) {
        key.nearActive = false;
        if ((key.minD ?? 99) < near && player.speed > 14 && this.time - (key.nearT ?? -9) > 2.5) {
          key.nearT = this.time;
          this.onEvent('nearMiss', { dist: key.minD, kind: o.kind, x: o.x, z: o.z, rel: owner.speed ? Math.abs(player.speed - owner.speed * Math.cos(owner.heading - player.heading)) : player.speed });
        }
        key.minD = 99;
      }
      if (owner.airOver && d > 1.5) {
        owner.airOver = false;
        this.onEvent('airOver', { kind: o.kind });
      }
      return null;
    };
    for (const b of this.boats) { const r = check(b.shape, b); if (r) return r; }
    for (const s of this.statics) { const r = check(s.shape, s); if (r) return r; }
    this.tmpObs.length = 0;
    for (const o of this.world.obstaclesNear(player.z - 40, player.z + 40, this.tmpObs)) { const r = check(o, o); if (r) return r; }
    // pickups
    for (const p of this.pickups) {
      if (p.taken) continue;
      const py = p.mesh.position.y - 1.1;
      const d = segPointDist(ax, az, bx, bz, p.x, p.z);
      if (d < (p.kind === 'boost' ? 2.2 : 1.9) && Math.abs(player.y - py) < 2.6) {
        p.taken = true;
        this.onEvent(p.kind, { x: p.x, y: p.mesh.position.y, z: p.z });
      }
    }
    // gates: did the path cross the line between the pylons?
    for (const g of this.gates) {
      if (g.state !== 'open') continue;
      if (segCross(prevX, prevZ, player.x, player.z, g.ax, g.az, g.bx, g.bz)) {
        g.state = 'clear';
        g.strip.material.uniforms.uColor.value.setRGB(0.2, 1.0, 0.45);
        g.fade = 1.4;
        this.gateStreak++;
        this.onEvent('gate', { streak: this.gateStreak, x: g.cx, z: g.cz });
      } else if (player.z < g.cz - 4 && Math.min(g.az, g.bz) > player.z + 3) {
        g.state = 'miss';
        g.strip.material.uniforms.uColor.value.setRGB(1.0, 0.2, 0.15);
        g.fade = 0.8;
        if (this.gateStreak > 0) this.onEvent('gateMiss', { streak: this.gateStreak });
        this.gateStreak = 0;
      }
    }
    return null;
  }

  allCollars() {
    return this.collars;
  }
}

function segCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d2 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  const d3 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d4 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

// Shared rider pose for rival jet skis and the player.
const _grip = [new THREE.Vector3(), new THREE.Vector3()];
export function riderPose(lean, tuck, crouch, pitch, steerGroup, headYaw = 0, stand = 0) {
  const pelvis = new THREE.Vector3(lean * 0.12, 0.93 + stand * 0.22 - crouch * 0.12, 0.3 - stand * 0.08 - tuck * 0.05);
  // grips follow the steering group
  if (steerGroup) {
    const bar = steerGroup.parent;
    steerGroup.updateMatrix(); bar.updateMatrix();
    for (let i = 0; i < 2; i++) _grip[i].set(i === 0 ? -0.33 : 0.33, 0.16, 0.1).applyMatrix4(steerGroup.matrix).applyMatrix4(bar.matrix);
  } else { _grip[0].copy(SKI.grips[0]); _grip[1].copy(SKI.grips[1]); }
  return {
    pelvis,
    pitch: 0.55 + tuck * 0.3 + pitch + stand * 0.1,
    yaw: lean * 0.15,
    roll: -lean * 0.5,
    headYaw: headYaw - lean * 0.3,
    grips: _grip,
    feet: SKI.feet,
  };
}
