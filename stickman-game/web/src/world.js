// Arena layout (pure data, shared by host physics and client rendering) + physics step.
import { GRAVITY, RADIUS, HEIGHT, ARENA } from './config.js';

// boxes: { x, z (center), w (x size), d (z size), h (height), y (base), color }
export const BOXES = [];
function box(x, z, w, d, h, color, y = 0) { BOXES.push({ x, z, w, d, h, y, color }); }

// central tower with stairs on all four sides
box(0, 0, 10, 10, 2, '#8a8f99');
for (let i = 0; i < 4; i++) {
  const h = 1.6 - 0.4 * i, o = 5 + 0.4 + 0.8 * i;
  box(0, o, 4, 0.8, h, '#a3a8b2');
  box(0, -o, 4, 0.8, h, '#a3a8b2');
  box(o, 0, 0.8, 4, h, '#a3a8b2');
  box(-o, 0, 0.8, 4, h, '#a3a8b2');
}
box(0, 0, 3, 3, 1.2, '#6d727c', 2); // little hut on top

// corner platforms reached by crate "stairs"
for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
  const cx = sx * 28, cz = sz * 28;
  box(cx, cz, 8, 8, 3, '#b5835a');
  box(cx - sx * 5, cz, 2, 2, 1, '#d9a066');
  box(cx - sx * 5, cz - sz * 2.2, 2, 2, 2, '#c98f55');
}

// scattered crates
const crates = [[12, 5], [14, 5], [13, 7], [-12, -6], [-15, 10], [8, -15], [-6, 18], [20, -8], [-20, -18], [17, 18], [-25, 3], [26, 0], [3, 26], [-3, -26]];
for (const [x, z] of crates) box(x, z, 1.6, 1.6, 1.2, '#d9a066');
box(13, 6, 1.6, 1.6, 1.2, '#c98f55', 1.2);

// low walls for cover
box(-14, 0, 1, 8, 1.4, '#9aa0a8');
box(14, -2, 1, 6, 1.4, '#9aa0a8');
box(0, 16, 8, 1, 1.4, '#9aa0a8');
box(0, -16, 8, 1, 1.4, '#9aa0a8');

// trees: trunk is the collider, leaves are decoration
export const TREES = [[-34, 12], [-34, -12], [34, 12], [34, -10], [10, 36], [-12, 36], [12, -36], [-10, -36], [-22, 24], [22, -24]];
for (const [x, z] of TREES) box(x, z, 0.8, 0.8, 3, '#6b4423');

// shelters (ที่ร่ม): four posts + a roof
export const SHELTERS = [[-22, -32], [22, 34], [-38, 0], [38, 2]];
for (const [x, z] of SHELTERS) {
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) box(x + dx, z + dz, 0.25, 0.25, 3, '#7a5230');
  box(x, z, 4.4, 4.4, 0.3, '#c0392b', 3);
}

// Is this spot shaded from the sun? (under a tree canopy, a shelter roof or anything overhead)
export function inShade(x, y, z) {
  for (const [tx, tz] of TREES) if (Math.hypot(x - tx, z - tz) < 2.6) return true;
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
  b.v.y -= GRAVITY * dt;
  b.p.x += b.v.x * dt;
  b.p.z += b.v.z * dt;
  b.p.y += b.v.y * dt;
  b.onGround = false;

  for (const k of BOXES) {
    const top = k.y + k.h;
    const hx = k.w / 2 + RADIUS, hz = k.d / 2 + RADIUS;
    const dx = b.p.x - k.x, dz = b.p.z - k.z;
    if (Math.abs(dx) >= hx || Math.abs(dz) >= hz) continue;
    if (b.p.y >= top || b.p.y + HEIGHT <= k.y) continue;
    if (prevY >= top - 0.05 && b.v.y <= 0) {           // landed on top
      b.p.y = top; b.v.y = 0; b.onGround = true;
    } else if (b.p.y >= top - 0.45 && prevY >= top - 0.5 && b.v.y <= 1) { // small step up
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
    const g = groundAt(b.p.x, b.p.z, b.p.y + 0.01, RADIUS * 0.7);
    if (b.p.y - g < 0.02) { b.p.y = g; b.v.y = 0; b.onGround = true; }
  }
  b.p.x = Math.max(-ARENA, Math.min(ARENA, b.p.x));
  b.p.z = Math.max(-ARENA, Math.min(ARENA, b.p.z));
}

export function randomSpawn() {
  for (let i = 0; i < 50; i++) {
    const x = (Math.random() * 2 - 1) * (ARENA - 4), z = (Math.random() * 2 - 1) * (ARENA - 4);
    if (groundAt(x, z, Infinity, RADIUS + 0.3) === 0) return { x, y: 0, z };
  }
  return { x: 20, y: 0, z: 20 };
}
