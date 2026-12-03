// Hand-drawn (procedural) anime faces painted onto the head sphere.
// The sphere's +Z direction maps to u = 0.25, so the face is centred at x = W/4.
import * as THREE from 'three';

export type Expression = 'normal' | 'blink' | 'angry' | 'happy' | 'sad' | 'surprised';
const W = 512, H = 256;
const cache = new Map<string, THREE.CanvasTexture>();

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return '#' + c.getHexString();
}

export function faceTexture(skin: string, eye: string, expr: Expression, chibi = false): THREE.CanvasTexture {
  const key = `${skin}|${eye}|${expr}|${chibi}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = skin;
  g.fillRect(0, 0, W, H);

  const cx = W / 4;
  // big cartoon eyes
  const ey = chibi ? 142 : 140;
  const sep = chibi ? 27 : 24;
  const ew = chibi ? 13 : 11.5, eh = chibi ? 18 : 16.5;
  const line = '#2a1622';

  // blush
  g.fillStyle = 'rgba(255,110,140,0.35)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * (sep + 9), ey + 18, 9, 4, 0, 0, Math.PI * 2); g.fill(); }

  const drawEye = (x: number, s: number) => {
    g.lineCap = 'round';
    g.strokeStyle = line;
    if (expr === 'blink' || expr === 'happy') {
      g.lineWidth = 3.2;
      g.beginPath();
      if (expr === 'happy') g.arc(x, ey + 4, ew, Math.PI * 1.1, Math.PI * 1.9);
      else g.arc(x, ey - 2, ew, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();
      return;
    }
    const h = expr === 'surprised' ? eh * 1.1 : expr === 'sad' ? eh * 0.85 : eh;
    // sclera
    g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(x, ey, ew, h, 0, 0, Math.PI * 2); g.fill();
    // iris with vertical gradient
    const grd = g.createLinearGradient(0, ey - h, 0, ey + h);
    grd.addColorStop(0, shade(eye, 0.45));
    grd.addColorStop(0.55, eye);
    grd.addColorStop(1, shade(eye, 1.35));
    g.fillStyle = grd;
    const iw = ew * (expr === 'surprised' ? 0.6 : 0.82);
    g.beginPath(); g.ellipse(x, ey + 1, iw, h * 0.92, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = shade(eye, 0.25);
    g.beginPath(); g.ellipse(x, ey + 1, iw * 0.42, h * 0.45, 0, 0, Math.PI * 2); g.fill();
    // highlights
    g.fillStyle = '#ffffff';
    g.beginPath(); g.ellipse(x - s * 2.5 - 1, ey - h * 0.38, 3, 4, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(x + 3, ey + h * 0.4, 1.6, 0, Math.PI * 2); g.fill();
    // upper lash line (thick, anime style)
    g.lineWidth = 3.6;
    g.beginPath();
    const tilt = expr === 'angry' ? 4 * s : expr === 'sad' ? -3 * s : 0;
    g.moveTo(x - ew - 2, ey - h * 0.55 + (s < 0 ? -tilt : tilt) * 0.5);
    g.quadraticCurveTo(x, ey - h - 3, x + ew + 2, ey - h * 0.55 + (s < 0 ? tilt : -tilt) * 0.5);
    g.stroke();
    g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(x - ew * 0.6, ey + h + 1); g.quadraticCurveTo(x, ey + h + 2.5, x + ew * 0.6, ey + h + 1); g.stroke();
    // little lash flick on the outer corner
    g.lineWidth = 2.4;
    g.beginPath(); g.moveTo(x + s * (ew + 1), ey - h * 0.5); g.lineTo(x + s * (ew + 6), ey - h * 0.85); g.stroke();
  };
  drawEye(cx - sep, -1);
  drawEye(cx + sep, 1);

  // brows
  g.strokeStyle = shade(line, 1.6);
  g.lineWidth = 2.6;
  for (const s of [-1, 1]) {
    const bx = cx + s * sep, by = ey - eh - 10;
    g.beginPath();
    if (expr === 'angry') { g.moveTo(bx - s * 9, by - 4); g.lineTo(bx + s * 9, by + 3); }
    else if (expr === 'sad') { g.moveTo(bx - s * 9, by + 3); g.lineTo(bx + s * 9, by - 3); }
    else { g.moveTo(bx - 9, by); g.quadraticCurveTo(bx, by - 4, bx + 9, by); }
    g.stroke();
  }

  // mouth
  g.strokeStyle = line;
  g.lineWidth = 2.2;
  const my = ey + (chibi ? 30 : 32);
  g.beginPath();
  switch (expr) {
    case 'happy':
      g.fillStyle = '#b8344a';
      g.moveTo(cx - 7, my - 2); g.quadraticCurveTo(cx, my + 9, cx + 7, my - 2); g.closePath(); g.fill(); g.stroke(); break;
    case 'angry':
      g.moveTo(cx - 6, my + 2); g.lineTo(cx + 6, my + 2); g.stroke();
      g.fillStyle = '#ffffff'; g.fillRect(cx + 2, my + 2, 3, 3); break;
    case 'sad':
      g.moveTo(cx - 5, my + 3); g.quadraticCurveTo(cx, my - 2, cx + 5, my + 3); g.stroke(); break;
    case 'surprised':
      g.fillStyle = '#7a2434'; g.ellipse(cx, my + 1, 3.5, 4.5, 0, 0, Math.PI * 2); g.fill(); break;
    default:
      g.moveTo(cx - 4, my); g.quadraticCurveTo(cx, my + 3, cx + 4, my); g.stroke();
  }
  // nose hint
  g.strokeStyle = shade(skin, 0.75);
  g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(cx + 1, ey + 17); g.lineTo(cx - 1, ey + 20); g.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}
