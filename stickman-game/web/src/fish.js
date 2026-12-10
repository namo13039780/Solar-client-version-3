// SCP-5650, the boss fish (and the giant fish of the fishing rod), built from the painting:
// a round body whose outline follows the painted fish (fishProfile.js), skinned with the painting
// itself, plus a flat see-through card for the fins and the tail. It swims by bending sideways.
// Local space: 1 unit long, snout at +z, tail at -z, back at +y.
import * as THREE from 'three';
import fishImg from '../assets/fish.png';
import { FISH_PROFILE, FISH_ASPECT } from './fishProfile.js';

let skin = null;
function fishTexture() {
  if (skin) return skin;
  skin = new THREE.TextureLoader().load(fishImg);
  skin.colorSpace = THREE.SRGBColorSpace;
  skin.anisotropy = 4;
  return skin;
}

const RING = 22;
// how wide the body is compared to how tall (a fish is flat from side to side)
const thick = (u) => 0.62 - 0.28 * Math.min(1, u / 0.83);

function bodyGeometry() {
  const pos = [], uv = [], idx = [];
  const P = FISH_PROFILE, A = FISH_ASPECT;
  for (const [u, vt, vb] of P) {
    const vc = (vt + vb) / 2, a = (vb - vt) / 2;
    for (let j = 0; j <= RING; j++) {
      const th = (j / RING) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const v = vc - a * c;                                  // top of the ring = the back
      const x = (a / A) * thick(u) * Math.sign(s) * Math.pow(Math.abs(s), 0.75);
      pos.push(x, (0.5 - v) / A, 0.5 - u);
      uv.push(u, 1 - v);
    }
  }
  for (let i = 0; i < P.length - 1; i++) {
    for (let j = 0; j < RING; j++) {
      const a = i * (RING + 1) + j, b = a + RING + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  // close the snout and the tail end
  const cap = (i, flip) => {
    const [u, vt, vb] = P[i], vc = (vt + vb) / 2, c = pos.length / 3;
    pos.push(0, (0.5 - vc) / A, 0.5 - u + (flip ? 0 : 0.006)); uv.push(u, 1 - vc);
    for (let j = 0; j < RING; j++) {
      const a = i * (RING + 1) + j;
      if (flip) idx.push(c, a, a + 1); else idx.push(c, a + 1, a);
    }
  };
  cap(0, false); cap(P.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function makeFish({ glow = 0.18 } = {}) {
  const tex = fishTexture();
  const group = new THREE.Group();
  const inner = new THREE.Group();   // swims inside group (bend, roll) while group is placed by the game
  group.add(inner);
  const bodyMat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow });
  const body = new THREE.Mesh(bodyGeometry(), bodyMat);
  // fins + tail: the whole painting on a flat card through the middle of the body
  const finMat = new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.45, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow });
  const fins = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / FISH_ASPECT, 60, 6), finMat);
  fins.rotation.y = Math.PI / 2;                       // plane x -> -z: image left (snout) at +z
  fins.updateMatrix(); fins.geometry.applyMatrix4(fins.matrix); fins.rotation.set(0, 0, 0);
  inner.add(body, fins);
  body.castShadow = true;
  const meshes = [body, fins].map((m) => ({ m, base: m.geometry.attributes.position.array.slice() }));

  // amp: sideways swing of the tail (fraction of the length), speed: wiggles per second
  function update(time, amp = 0.05, speed = 1.2, phase = 0) {
    const w = time * speed * Math.PI * 2 + phase;
    for (const { m, base } of meshes) {
      const p = m.geometry.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        const u = 0.5 - base[i + 2];                      // 0 snout .. 1 tail tip
        const k = Math.max(0, u - 0.12);
        p[i] = base[i] + amp * Math.sin(w - u * 5.5) * k * k * 1.6 - amp * 0.15 * Math.sin(w) ;
      }
      m.geometry.attributes.position.needsUpdate = true;
    }
  }
  update(0);
  return { group, inner, update, materials: [bodyMat, finMat] };
}
