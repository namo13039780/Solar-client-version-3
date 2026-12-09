// Arenas (pure data, shared by host physics and client rendering) + physics step.
// There are several maps; setMap() swaps the active one in place so every importer sees it.
import { GRAVITY, RADIUS, HEIGHT, ARENA } from './config.js';

// boxes: { x, z (center), w (x size), d (z size), h (height), y (base), color }
export const BOXES = [];
export const TREES = [];      // [x, z] trunk positions (trunk is a collider, leaves are decoration)
export const SHELTERS = [];   // [x, z] roofed shade spots
export const DECOR = [];      // flat ground decals { x, z, w, d, color, glow }
export const HATCHES = [];    // [x, z] bunker entrance hatches on the surface
// The nuclear bunker: one closed concrete room shared by every map, placed outside the arena
// (only reachable through a hatch). x/z = centre, w/d = inside size, h = ceiling height.
export const BUNKER = { x: 0, z: 120, w: 24, d: 16, h: 4.5 };
export const BUNKER_EXIT = { x: 0, z: BUNKER.z + BUNKER.d / 2 - 1.2 };   // the ladder up
export const HATCH_TOP = 0.25;
export function inBunker(x, z) { return Math.abs(x - BUNKER.x) < BUNKER.w / 2 + 4 && Math.abs(z - BUNKER.z) < BUNKER.d / 2 + 4; }
let shelterRoof = '#c0392b', shelterPost = '#7a5230';

function box(x, z, w, d, h, color, y = 0) { BOXES.push({ x, z, w, d, h, y, color }); }
function tree(x, z) { TREES.push([x, z]); box(x, z, 0.8, 0.8, 3, MAPS[mapIndex].trunk || '#6b4423'); }
function shelter(x, z) {
  SHELTERS.push([x, z]);
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) box(x + dx, z + dz, 0.25, 0.25, 3, shelterPost);
  box(x, z, 4.4, 4.4, 0.3, shelterRoof, 3);
}
function decor(x, z, w, d, color, glow = false) { DECOR.push({ x, z, w, d, color, glow }); }
function buildBunker() {
  const b0 = BOXES.length, d0 = DECOR.length;
  const { x, z, w, d, h } = BUNKER, wall = '#6b7078';
  box(x, z + d / 2 + 0.5, w + 2, 1, h + 0.6, wall); box(x, z - d / 2 - 0.5, w + 2, 1, h + 0.6, wall);
  box(x + w / 2 + 0.5, z, 1, d, h + 0.6, wall); box(x - w / 2 - 0.5, z, 1, d, h + 0.6, wall);
  box(x, z, w + 2, d + 2, 0.6, '#555a61', h);                                   // ceiling
  decor(x, z, w, d, '#4a4f57'); decor(x, z, w - 4, d - 4, '#3f444b');            // concrete floor
  box(BUNKER_EXIT.x, z + d / 2 - 0.15, 1.2, 0.3, h, '#d4a017');                  // ladder up to the hatch
  // cover to fight around: crates, bunk beds and two pillars
  box(x - 5, z, 1.2, 1.2, h, '#7d838c'); box(x + 5, z, 1.2, 1.2, h, '#7d838c');
  for (const [cx, cz] of [[-9, -5], [9, -5], [-9.5, 4.5], [9.5, 4.5]]) box(x + cx, z + cz, 1.6, 1.6, 1.2, '#8d6e4a');
  box(x - 8.4, z - 5, 1.2, 1.2, 1.2, '#7a5f3f', 1.2);
  box(x, z - d / 2 + 1.3, 6, 1.4, 0.8, '#3f6b45');                               // bunk beds
  box(x, z - d / 2 + 1.3, 6, 1.4, 0.15, '#4d8155', 2);
  for (let i = b0; i < BOXES.length; i++) BOXES[i].bunker = true;
  for (let i = d0; i < DECOR.length; i++) DECOR[i].bunker = true;
}
// walkable stepped mound: layers 0.45 high (the step-up limit), shrinking by `shrink` each side
function steps(x, z, size, layers, color, shrink = 1.5, h = 0.45, y0 = 0) {
  for (let i = 0; i < layers; i++) { const w = size - i * shrink * 2; if (w <= 0) break; box(x, z, w, w, h, color, y0 + i * h); }
}
function mirror4(fn) { for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) fn(sx, sz); }

export const MAPS = [
  {
    name: 'สนามโรงเรียน', emoji: '🏫', sky: 0x8fd3ff, ground: ['#5fbf4a', '#57b043'], outside: 0x3f8a33, leaves: 'round',
    hatches: [[13, 18], [-21, 6], [6, -21]],
    build() {
      box(0, 0, 10, 10, 2, '#8a8f99');
      for (let i = 0; i < 4; i++) {
        const h = 1.6 - 0.4 * i, o = 5 + 0.4 + 0.8 * i;
        box(0, o, 4, 0.8, h, '#a3a8b2'); box(0, -o, 4, 0.8, h, '#a3a8b2');
        box(o, 0, 0.8, 4, h, '#a3a8b2'); box(-o, 0, 0.8, 4, h, '#a3a8b2');
      }
      box(0, 0, 3, 3, 1.2, '#6d727c', 2);
      mirror4((sx, sz) => {
        const cx = sx * 28, cz = sz * 28;
        box(cx, cz, 8, 8, 3, '#b5835a');
        box(cx - sx * 5, cz, 2, 2, 1, '#d9a066');
        box(cx - sx * 5, cz - sz * 2.2, 2, 2, 2, '#c98f55');
      });
      for (const [x, z] of [[12, 5], [14, 5], [13, 7], [-12, -6], [-15, 10], [8, -15], [-6, 18], [20, -8], [-20, -18], [17, 18], [-25, 3], [26, 0], [3, 26], [-3, -26]]) box(x, z, 1.6, 1.6, 1.2, '#d9a066');
      box(13, 6, 1.6, 1.6, 1.2, '#c98f55', 1.2);
      box(-14, 0, 1, 8, 1.4, '#9aa0a8'); box(14, -2, 1, 6, 1.4, '#9aa0a8');
      box(0, 16, 8, 1, 1.4, '#9aa0a8'); box(0, -16, 8, 1, 1.4, '#9aa0a8');
      for (const [x, z] of [[-34, 12], [-34, -12], [34, 12], [34, -10], [10, 36], [-12, 36], [12, -36], [-10, -36], [-22, 24], [22, -24]]) tree(x, z);
      for (const [x, z] of [[-22, -32], [22, 34], [-38, 0], [38, 2]]) shelter(x, z);
      decor(0, 22, ARENA * 2, 6, '#555a60');                                     // road
      for (let i = -ARENA + 2; i < ARENA; i += 6) decor(i, 22, 3, 0.3, '#ffffff');
    },
  },
  {
    name: 'ทะเลทรายพีระมิด', emoji: '🏜️', sky: 0xffd9a0, ground: ['#e8c77a', '#dfbd6e'], outside: 0xc9a45c, leaves: 'palm',
    roof: '#e9dcc0', post: '#8b6b3d',
    hatches: [[16, 16], [-21, 6], [6, -21]],
    build() {
      steps(0, 0, 20, 8, '#d8b45f', 1.2);                       // great pyramid
      box(0, 0, 2, 2, 1.5, '#c39a45', 3.6);
      steps(-26, 22, 11, 5, '#d2ac57', 1.1); steps(26, -22, 11, 5, '#d2ac57', 1.1);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; box(Math.cos(a) * 17, Math.sin(a) * 17, 1, 1, 3.2, '#cfae6a'); } // ruined pillars
      for (const [x, z, w, d, h] of [[14, 24, 3, 2, 1.2], [-16, -22, 2.4, 3, 1], [30, 8, 2, 2, 1.6], [-32, -6, 3, 2, 1.2], [8, -30, 2, 2.5, 1]]) box(x, z, w, d, h, '#b8925a'); // rocks
      decor(-30, -30, 12, 9, '#3fa7d6'); decor(30, 30, 10, 10, '#3fa7d6');      // oases
      for (const [x, z] of [[-36, -26], [-25, -34], [-24, -26], [36, 26], [25, 35], [24, 25], [38, -2], [-6, 36]]) tree(x, z);
      for (const [x, z] of [[-36, 14], [14, -38], [38, 14], [-14, 38]]) shelter(x, z);
    },
  },
  {
    name: 'เมืองตึกสูง', emoji: '🏙️', sky: 0xbcd4e6, ground: ['#6b6f75', '#64686e'], outside: 0x4b4f55, leaves: 'round',
    roof: '#2d7dd2', post: '#9aa0a8',
    hatches: [[16, 16], [-21, 6], [6, -21]],
    build() {
      const H = [[7, 10, 5, 8], [9, 0, 0, 6], [6, 0, 0, 11], [8, 5, 9, 7]];
      const pos = [-30, -12, 12, 30];
      pos.forEach((x, i) => pos.forEach((z, j) => {
        const h = H[i][j];
        if (!h) return;                                          // middle is a park
        const c = ['#9aa5b1', '#b9a48f', '#8d99ae', '#c2b8a3'][(i + j) % 4];
        box(x, z, 9, 9, h, c);
        box(x, z, 3, 3, 1.2, '#6d727c', h);                       // roof hut
        // crate staircase up the side facing the middle (the lower buildings only; tall ones are cover)
        if (h <= 7) {
          const sx = x > 0 ? -1 : 1, n = Math.ceil(h / 1.2);
          for (let k = 0; k < n; k++) box(x + sx * 5.4, z - 4.5 + 0.9 + k * 1.8, 1.8, 1.8, Math.min(h, 1.2 * (k + 1)), '#d9a066');
        }
      }));
      decor(0, 0, 20, 20, '#4caf50');                            // park
      box(0, 0, 4, 4, 0.6, '#b0bec5'); decor(0, 0, 3, 3, '#4fc3f7');            // fountain
      for (const [x, z] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, 8]]) tree(x, z);
      for (const d of [-21, 21]) { decor(d, 0, 6, ARENA * 2, '#3a3d42'); decor(0, d, ARENA * 2, 6, '#3a3d42'); }
      for (let i = -ARENA + 2; i < ARENA; i += 6) { decor(-21, i, 0.3, 3, '#ffd54f'); decor(21, i, 0.3, 3, '#ffd54f'); decor(i, -21, 3, 0.3, '#ffd54f'); decor(i, 21, 3, 0.3, '#ffd54f'); }
      for (const [x, z] of [[-21, -38], [21, 38], [-38, 21], [38, -21]]) shelter(x, z);  // bus stops
      for (const [x, z] of [[-21, 10], [21, -10], [10, 21], [-10, -21]]) box(x, z, 4, 1.8, 1.4, '#e74c3c'); // parked cars
    },
  },
  {
    name: 'ดินแดนหิมะ', emoji: '❄️', sky: 0xdfe9f2, ground: ['#f4f8fb', '#e8eff5'], outside: 0xdde6ee, leaves: 'pine',
    roof: '#5d4037', post: '#4e342e', trunk: '#4e342e', fog: 90,
    hatches: [[16, 16], [-21, 6], [6, -21]],
    build() {
      decor(0, 0, 26, 18, '#a7d8f0');                            // frozen lake
      for (const [x, z, s] of [[-26, -24, 14], [26, 24, 14], [28, -26, 10], [-28, 26, 10]]) steps(x, z, s, 5, '#ffffff', 1, 0.45); // snow hills
      for (const [x, z] of [[-12, 18], [14, -16], [-30, 0], [32, 2]]) { // igloos
        box(x, z, 5, 5, 1.2, '#e3f2fd'); box(x, z, 3.6, 3.6, 1, '#e3f2fd', 1.2); box(x, z, 2, 2, 0.7, '#e3f2fd', 2.2);
      }
      for (const [x, z, h] of [[8, 14, 1.2], [10, 14, 2.4], [12, 14, 3.6], [-8, -14, 1.2], [-10, -14, 2.4], [-12, -14, 3.6], [18, 0, 1.5], [-18, 2, 1.5]]) box(x, z, 2, 2, h, '#9fd3f0'); // ice block stairs
      for (const [x, z] of [[-36, -10], [-36, 12], [36, 14], [36, -12], [-8, 34], [10, 36], [12, -36], [-10, -34], [20, 30], [-20, -32], [0, 26], [0, -26]]) tree(x, z);
      for (const [x, z] of [[-38, 30], [38, -30], [-20, 38], [20, -38]]) shelter(x, z);
    },
  },
  {
    name: 'ภูเขาไฟลาวา', emoji: '🌋', sky: 0x5a2e2a, ground: ['#3b3030', '#332a2a'], outside: 0x241c1c, leaves: 'dead',
    roof: '#5b5050', post: '#2b2222', trunk: '#2b2222', fog: 75,
    hatches: [[16, 16], [-22, 2], [6, -21]],
    build() {
      steps(0, 0, 24, 10, '#4a3c3a', 1.1);                      // volcano
      decor(0, 0, 3, 3, '#ff5a1f', true);
      for (const [x, z, w, d] of [[-24, 10, 8, 4], [22, -14, 5, 9], [10, 30, 10, 4], [-14, -30, 6, 6], [32, 24, 5, 5]]) decor(x, z, w, d, '#ff6a00', true); // lava pools
      mirror4((sx, sz) => {                                     // floating rock islands with step stones
        const cx = sx * 30, cz = sz * 12;
        box(cx, cz, 7, 7, 0.8, '#5d4e4b', 3.2);
        box(cx - sx * 5, cz, 1.6, 1.6, 1.2, '#6d5c58'); box(cx - sx * 5, cz + sz * 2, 1.6, 1.6, 2.4, '#6d5c58');
        box(cx - sx * 4.6, cz + sz * 3.6, 1.6, 1.6, 3.6, '#6d5c58');
      });
      for (const [x, z] of [[-18, 6], [18, -6], [6, 20], [-6, -20], [26, 0], [-26, 0]]) box(x, z, 2.4, 2.4, 1.6, '#6d5c58'); // boulders
      for (const [x, z] of [[-36, -30], [36, 30], [-34, 34], [34, -34], [-12, 38], [12, -38]]) tree(x, z);
      for (const [x, z] of [[-38, 0], [38, 0], [0, 38], [0, -38]]) shelter(x, z);
    },
  },
];

export let mapIndex = 0;
export function setMap(i) {
  mapIndex = ((i % MAPS.length) + MAPS.length) % MAPS.length;
  BOXES.length = 0; TREES.length = 0; SHELTERS.length = 0; DECOR.length = 0; HATCHES.length = 0;
  const m = MAPS[mapIndex];
  shelterRoof = m.roof || '#c0392b'; shelterPost = m.post || '#7a5230';
  m.build();
  for (const [x, z] of m.hatches) { HATCHES.push([x, z]); box(x, z, 2.4, 2.4, HATCH_TOP, '#59606a'); }
  buildBunker();
}
setMap(0);

// Is this spot shaded from the sun? (under a tree canopy, a shelter roof or anything overhead)
export function inShade(x, y, z) {
  if (MAPS[mapIndex].leaves !== 'dead') for (const [tx, tz] of TREES) if (Math.hypot(x - tx, z - tz) < 2.6) return true;
  for (const b of BOXES) {
    if (b.y >= y + 1.7 && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2) return true;
  }
  return false;
}

// Height of the ground (top of the highest box below `top`) at x,z.
export function groundAt(x, z, top = Infinity, r = 0) {
  let g = 0;
  for (const b of BOXES) {
    const t = b.y + b.h;
    if (t <= top && t > g && Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) g = t;
  }
  return g;
}

// Move a body {p:{x,y,z}, v:{x,y,z}, onGround} by its velocity with box collisions.
export function stepBody(b, dt) {
  const prevY = b.p.y;
  const r = b.r || RADIUS, step = b.step || 0.45;   // vehicles are wider and climb higher steps
  b.v.y -= GRAVITY * dt;
  b.p.x += b.v.x * dt;
  b.p.z += b.v.z * dt;
  b.p.y += b.v.y * dt;
  b.onGround = false;

  for (const k of BOXES) {
    const top = k.y + k.h;
    const hx = k.w / 2 + r, hz = k.d / 2 + r;
    const dx = b.p.x - k.x, dz = b.p.z - k.z;
    if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue;
    if (b.p.y >= top || b.p.y + HEIGHT <= k.y) continue;
    if (prevY >= top - 0.05 && b.v.y <= 0) {           // landed on top
      b.p.y = top; b.v.y = 0; b.onGround = true;
    } else if (b.p.y >= top - step && prevY >= top - step - 0.05 && b.v.y <= 1) { // small step up
      b.p.y = top; b.v.y = 0; b.onGround = true;
    } else {                                            // push out sideways
      const px = hx - Math.abs(dx), pz = hz - Math.abs(dz);
      if (px < pz) { b.p.x += Math.sign(dx || 1) * px; b.v.x = 0; }
      else { b.p.z += Math.sign(dz || 1) * pz; b.v.z = 0; }
    }
  }
  if (b.p.y <= 0) { b.p.y = 0; b.v.y = 0; b.onGround = true; }
  // still standing on something? (walking off edges)
  if (!b.onGround && b.v.y <= 0) {
    const g = groundAt(b.p.x, b.p.z, b.p.y + 0.01, r * 0.7);
    if (b.p.y - g < 0.02) { b.p.y = g; b.v.y = 0; b.onGround = true; }
  }
  if (inBunker(b.p.x, b.p.z)) return;   // the bunker's own walls keep you in
  const lim = ARENA - (b.r ? b.r - RADIUS : 0);
  b.p.x = Math.max(-lim, Math.min(lim, b.p.x));
  b.p.z = Math.max(-lim, Math.min(lim, b.p.z));
}

export function randomSpawn(r = RADIUS + 0.3) {
  for (let i = 0; i < 80; i++) {
    const x = (Math.random() * 2 - 1) * (ARENA - 4 - r), z = (Math.random() * 2 - 1) * (ARENA - 4 - r);
    if (groundAt(x, z, Infinity, r) === 0) return { x, y: 0, z };
  }
  return { x: 20, y: 0, z: 20 };
}

// Ray from o along unit d: distance to the first solid thing (box, tree trunk, ground) and,
// if a player is hit before that, which one. Players are upright cylinders:
// bodies = [{ id, x, y, z, h }] (h = 1.8 standing, lower while crouching). Shared by host and client.
export function raycast(o, d, max, bodies = []) {
  let best = max;
  for (const k of BOXES) {
    let t0 = 0, t1 = best, hit = true;
    for (const [oa, da, lo, hi] of [[o.x, d.x, k.x - k.w / 2, k.x + k.w / 2], [o.y, d.y, k.y, k.y + k.h], [o.z, d.z, k.z - k.d / 2, k.z + k.d / 2]]) {
      if (Math.abs(da) < 1e-9) { if (oa < lo || oa > hi) { hit = false; break; } continue; }
      let a = (lo - oa) / da, b = (hi - oa) / da;
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) { hit = false; break; }
    }
    if (hit && t0 < best) best = t0;
  }
  if (d.y < -1e-6) best = Math.min(best, -o.y / d.y);
  let who = null;
  const R = 0.42, hl = Math.hypot(d.x, d.z);
  for (const b of bodies) {
    const ox = o.x - b.x, oz = o.z - b.z;
    let tHit = Infinity;
    if (hl > 1e-6) {    // through the side of the cylinder
      const A = d.x * d.x + d.z * d.z, B = 2 * (ox * d.x + oz * d.z), C = ox * ox + oz * oz - R * R;
      const disc = B * B - 4 * A * C;
      if (disc >= 0) {
        const s = Math.sqrt(disc), ta = (-B - s) / (2 * A), tb = (-B + s) / (2 * A);
        for (const t of [ta, tb]) {
          if (t < 0) continue;
          const y = o.y + d.y * t;
          if (y >= b.y + 0.1 && y <= b.y + b.h) { tHit = Math.min(tHit, t); break; }
        }
        // through the top or bottom cap
        for (const cy of [b.y + b.h, b.y + 0.1]) {
          if (Math.abs(d.y) < 1e-6) continue;
          const t = (cy - o.y) / d.y;
          if (t >= 0 && t >= ta && t <= tb) tHit = Math.min(tHit, t);
        }
      }
    } else if (Math.hypot(ox, oz) < R) {
      const t = ((d.y < 0 ? b.y + b.h : b.y + 0.1) - o.y) / d.y;
      if (t >= 0) tHit = t;
    }
    if (tHit < best) { best = tHit; who = b.id; }
  }
  return { t: best, id: who };
}

// colour of the surface at a spot (box top, ground decal or the ground), for camouflage
export function surfaceColor(x, y, z) {
  let c = null, top = -1;
  for (const b of BOXES) {
    const t = b.y + b.h;
    if (t <= y + 0.2 && t > top && Math.abs(x - b.x) < b.w / 2 + 0.1 && Math.abs(z - b.z) < b.d / 2 + 0.1) { top = t; c = b.color; }
  }
  if (c && top > 0.05) return c;
  for (let i = DECOR.length - 1; i >= 0; i--) {
    const d = DECOR[i];
    if (!d.glow && Math.abs(x - d.x) < d.w / 2 && Math.abs(z - d.z) < d.d / 2) return d.color;
  }
  return MAPS[mapIndex].ground[0];
}

// keep a person (p: {x, y, z}) out of the tractor's body box (tr: {x, y, z, ry});
// returns true if they were pushed
export function pushOutOfTractor(p, tr, half, height, r = RADIUS) {
  if (p.y > tr.y + height || p.y + HEIGHT < tr.y) return false;
  const c = Math.cos(tr.ry), s = Math.sin(tr.ry);
  const dx = p.x - tr.x, dz = p.z - tr.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;   // into tractor space (+z = front)
  const hx = half[0] + r, hz = half[1] + r;
  if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) return false;
  let nx = lx, nz = lz;
  if (hx - Math.abs(lx) < hz - Math.abs(lz)) nx = Math.sign(lx || 1) * hx; else nz = Math.sign(lz || 1) * hz;
  p.x = tr.x + nx * c + nz * s; p.z = tr.z - nx * s + nz * c;
  return true;
}
