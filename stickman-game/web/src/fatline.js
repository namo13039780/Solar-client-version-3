// Thick glowing lines (screen-space width) for electric arcs and lightning bolts.
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const mats = new Set();
addEventListener('resize', () => { for (const m of mats) m.resolution.set(innerWidth, innerHeight); });

// a line through n points, width in pixels, additive glow
export function fatLine(n, color, width, opacity = 1) {
  const g = new LineGeometry();
  g.setPositions(new Float32Array(n * 3));
  const m = new LineMaterial({ color, linewidth: width * Math.min(devicePixelRatio, 2), transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, worldUnits: false });
  m.resolution.set(innerWidth, innerHeight);
  mats.add(m);
  const l = new Line2(g, m);
  l.frustumCulled = false;
  l.userData.buf = new Float32Array(n * 3);
  l.userData.dispose = () => { mats.delete(m); m.dispose(); g.dispose(); };
  return l;
}

// write new points (array of Vector3, length n) into a fat line
export function setLine(l, pts) {
  const b = l.userData.buf;
  for (let i = 0; i < pts.length; i++) { b[i * 3] = pts[i].x; b[i * 3 + 1] = pts[i].y; b[i * 3 + 2] = pts[i].z; }
  l.geometry.setPositions(b);
  l.computeLineDistances();
}
