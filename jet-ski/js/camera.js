// Third-person chase camera: lags the heading a touch so you see the ski
// carve, banks subtly, widens with speed, and never dips into the water.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, waveHeight } from './util.js';

export class ChaseCam {
  constructor(camera) {
    this.cam = camera;
    this.yaw = 0; this.y = 2; this.pos = new THREE.Vector3(0, 3, 9); this.look = new THREE.Vector3();
    this.shake = 0; this.roll = 0; this.fov = 62; this.orbit = 0; this.boostF = 0;
  }
  snap(p) {
    this.yaw = p.heading;
    this.pos.set(p.x - Math.sin(p.heading) * 8, p.y + 2.6, p.z + Math.cos(p.heading) * 8);
    this.y = p.y;
    this.look.set(p.x, p.y + 1.2, p.z - 6);
  }
  kick(a) { this.shake = Math.max(this.shake, a); }

  update(dt, p, t, mode) {
    const cam = this.cam;
    const sf = clamp(p.speed / 45, 0, 1.2);
    this.boostF = damp(this.boostF, p.boosting ? 1 : 0, 3, dt);
    if (mode === 'title' || mode === 'crash') {
      // slow cinematic orbit
      this.orbit += dt * (mode === 'title' ? 0.12 : 0.25);
      const r = mode === 'title' ? 9.5 : 11 + Math.min(this.orbit, 2) * 2;
      const a = (mode === 'title' ? p.heading + 2.5 : this.yaw) + this.orbit;
      const tgt = new THREE.Vector3(p.x - Math.sin(a) * r, p.y + (mode === 'title' ? 2.2 : 4), p.z + Math.cos(a) * r);
      this.pos.lerp(tgt, 1 - Math.exp(-3 * dt));
      this.look.lerp(new THREE.Vector3(p.x, p.y + 1.1, p.z), 1 - Math.exp(-5 * dt));
      cam.position.copy(this.pos);
      cam.position.y = Math.max(cam.position.y, waveHeight(cam.position.x, cam.position.z, t) + 0.8);
      cam.lookAt(this.look);
      this.fov = damp(this.fov, 55, 2, dt);
      cam.fov = this.fov; cam.updateProjectionMatrix();
      return;
    }
    this.orbit = 0;
    // heading lag: mostly the ski's heading, a little of its actual course
    const want = p.heading * 0.8 + p.course * 0.2;
    this.yaw = dampAngle(this.yaw, want, 3.4, dt);
    const dist = 5.4 + sf * 1.1 + this.boostF * 0.9;
    const hgt = 2.05 + sf * 0.2 + (p.air ? p.alt * 0.25 : 0);
    // follow vertical motion gently so chop never shakes the frame
    this.y = damp(this.y, p.y, p.air ? 2.5 : 1.6, dt);
    const fx = Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const tx = p.x - fx * dist, tz = p.z - fz * dist, ty = this.y + hgt;
    this.pos.x = damp(this.pos.x, tx, 26, dt);
    this.pos.z = damp(this.pos.z, tz, 26, dt);
    this.pos.y = damp(this.pos.y, ty, 6, dt);
    const lx = p.x + fx * 8, lz = p.z + fz * 8, ly = this.y + 1.0;
    this.look.set(damp(this.look.x, lx, 26, dt), damp(this.look.y, ly, 8, dt), damp(this.look.z, lz, 26, dt));
    cam.position.copy(this.pos);
    // subtle, smooth shake on hard landings / boost
    this.shake = damp(this.shake, 0, 3, dt);
    const sh = this.shake + this.boostF * 0.012 * sf;
    cam.position.x += Math.sin(t * 23.1) * sh * 0.5 + Math.sin(t * 13.7) * sh * 0.4;
    cam.position.y += Math.sin(t * 19.3) * sh * 0.6;
    cam.position.y = Math.max(cam.position.y, waveHeight(cam.position.x, cam.position.z, t) + 0.9);
    cam.lookAt(this.look);
    this.roll = damp(this.roll, -p.roll * 0.22, 4, dt);
    cam.rotateZ(this.roll);
    this.fov = damp(this.fov, 60 + sf * 9 + this.boostF * 7, 3, dt);
    cam.fov = this.fov; cam.updateProjectionMatrix();
  }
}
