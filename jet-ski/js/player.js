// The player's jet ski: throttle, carving, drift, lean, buoyancy over swell
// and wakes, jumps, landings, spray and the crash tumble.
import * as THREE from 'three';
import { clamp, lerp, damp, dampAngle, waveHeight } from './util.js';
import { makeJetSki, Rider, blob } from './models.js';
import { riderPose } from './hazards.js';

const G = 13.5;
const _v = new THREE.Vector3();

export class Player {
  constructor(scene, wakes, particles) {
    this.scene = scene; this.wakes = wakes; this.fx = particles;
    this.ski = makeJetSki();
    this.rider = new Rider();
    this.ski.add(this.rider.root);
    this.ski.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(this.ski);
    this.shadow = blob(1.9, 3.9, 0.6);
    this.shadow.material = this.shadow.material.clone();
    scene.add(this.shadow);
    this.emitter = wakes.addEmitter({ beam: 1.1, strength: 0.42, foam: 0.85, maxAge: 6, spacing: 0.8 });
    this.events = [];
    this.reset(0, 0);
  }

  reset(x, z) {
    Object.assign(this, {
      x, z, y: 0, vy: 0, heading: 0, course: 0, speed: 24, steer: 0, roll: 0, pitch: 0, yawRate: 0,
      air: false, airTime: 0, airPeak: 0, crashed: false, boosting: false, boost: 0.35, throttle: 0.5,
      crouch: 0, alt: 0, accY: 0, lastH: 0, rpm: 0.4, carve: 0, spin: null, prevX: x, prevZ: z, contactVy: 0,
      boostKick: 0, softPush: 0,
    });
    if (this.rider.root.parent !== this.ski) { this.scene.remove(this.rider.root); this.ski.add(this.rider.root); this.rider.root.position.set(0, 0, 0); this.rider.root.rotation.set(0, 0, 0); }
    this.ski.rotation.set(0, 0, 0);
    this.emitter.active = true; this.emitter.pts.length = 0;
    if (!this.wakes.emitters.includes(this.emitter)) this.wakes.emitters.push(this.emitter);
  }

  waterAt(x, z, t) { return waveHeight(x, z, t) + this.wakes.heightAt(x, z, this.emitter); }

  // input: {steer -1..1, up, down, boost}
  update(dt, t, input, limits) {
    this.events.length = 0;
    this.prevX = this.x; this.prevZ = this.z;
    if (this.crashed) { this.updateCrash(dt, t); return; }
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading);
    // --- throttle & speed
    const wantBoost = input.boost && this.boost > 0.02;
    if (wantBoost && !this.boosting) this.events.push({ type: 'boostStart' });
    this.boosting = wantBoost;
    if (this.boosting) this.boost = Math.max(0, this.boost - dt * 0.3);
    const maxSp = this.boosting ? 47 : 34;
    this.throttle = damp(this.throttle, input.up ? 1 : input.down ? 0 : 0.5, 6, dt);
    if (!this.air) {
      if (input.up || this.boosting) {
        const acc = (this.boosting ? 24 : 15) * Math.pow(clamp(1 - this.speed / maxSp, 0, 1), 0.6) + 1.5;
        this.speed = Math.min(this.speed + acc * dt, Math.max(maxSp, this.speed - 6 * dt));
      } else if (input.down) {
        this.speed = Math.max(7, this.speed - 21 * dt);
      } else {
        const cruise = 22;
        this.speed += this.speed > cruise ? -Math.min(4.5, (this.speed - cruise) * 0.6) * dt : 9 * dt;
        if (Math.abs(this.speed - cruise) < 0.1) this.speed = cruise;
      }
      if (this.speed > maxSp) this.speed = Math.max(maxSp, this.speed - 5 * dt);
    } else {
      this.speed = Math.max(0, this.speed - 0.8 * dt);
    }
    // --- steering, drift and lean
    this.steer = damp(this.steer, input.steer, 9, dt);
    const sf = clamp(this.speed / 45, 0, 1);
    let yawMax = lerp(1.95, 1.2, sf) * (this.air ? 0.35 : 1);
    let yaw = this.steer * yawMax;
    const lim = 1.0;
    if (Math.abs(this.heading) > lim) yaw -= Math.sign(this.heading) * (Math.abs(this.heading) - lim) * 4.5;
    this.yawRate = damp(this.yawRate, yaw, 12, dt);
    this.heading = clamp(this.heading + this.yawRate * dt, -1.4, 1.4);
    const grip = this.air ? 0.4 : 6.5 + sf * 2;
    this.course = dampAngle(this.course, this.heading, grip, dt);
    if (!this.air) this.speed -= Math.abs(this.yawRate) * this.speed * 0.03 * dt;
    this.carve = Math.abs(this.yawRate) * sf * 1.6 + Math.abs(this.heading - this.course) * 3;
    const cx = Math.sin(this.course), cz = -Math.cos(this.course);
    this.x += cx * this.speed * dt;
    this.z += cz * this.speed * dt;
    // --- channel limits
    if (this.x < limits.l || this.x > limits.r) {
      if (limits.soft) {
        this.x = clamp(this.x, limits.l, limits.r);
        this.heading = damp(this.heading, this.x > 0 ? -0.5 : 0.5, 2.5, dt);
        this.softPush = 1;
      } else {
        this.crash({ kind: 'shore', x: this.x, z: this.z });
        return;
      }
    }
    this.softPush = damp(this.softPush, 0, 2, dt);
    // --- vertical: buoyancy spring + gravity
    const h = this.waterAt(this.x, this.z, t);
    const hb = this.waterAt(this.x + fx * 1.3, this.z + fz * 1.3, t), hs = this.waterAt(this.x - fx * 1.2, this.z - fz * 1.2, t);
    const hl = waveHeight(this.x - fz * 0.6, this.z + fx * 0.6, t), hr = waveHeight(this.x + fz * 0.6, this.z - fx * 0.6, t);
    const hRate = (h - this.lastH) / Math.max(dt, 1e-3);
    this.lastH = h;
    const wasAir = this.air;
    let ay = -G;
    const sink = lerp(0.14, 0.04, sf);
    const contact = this.y < h - sink + 0.1;
    if (contact) {
      const k = 190, c = 18;
      ay += k * (h - sink - this.y + G / 190) - c * (this.vy - hRate);
    }
    const vyPrev = this.vy;
    this.vy += ay * dt;
    this.y += this.vy * dt;
    this.accY = damp(this.accY, (this.vy - vyPrev) / dt, 10, dt);
    this.alt = this.y - h;
    // --- air state
    if (!this.air && this.alt > 0.22 && this.vy > 1.4) {
      this.air = true; this.airTime = 0; this.airPeak = 0;
      // a kick off the wake lip makes jumps feel earned and punchy
      this.vy = this.vy * 1.22 + 0.85 + sf * 1.1;
      this.events.push({ type: 'launch', vy: this.vy });
    }
    if (this.air) {
      this.airTime += dt;
      this.airPeak = Math.max(this.airPeak, this.alt);
      if (this.alt <= 0.02 && this.vy < 0) {
        this.air = false;
        const impact = -(this.vy - hRate);
        const slope = Math.atan2(hb - hs, 2.5);
        const pitchErr = Math.abs(this.pitch - slope - 0.02);
        const rollErr = Math.abs(this.roll);
        const smooth = pitchErr < 0.27 && rollErr < 0.34 && Math.abs(this.heading - this.course) < 0.5;
        if (!smooth) this.speed *= 0.86; else this.speed *= 0.98;
        this.events.push({ type: 'land', airTime: this.airTime, peak: this.airPeak, impact, smooth, pitchErr, rollErr, yawErr: Math.abs(this.heading - this.course) });
        this.crouch = clamp(impact / 9, 0.3, 1);
        this.splash(clamp(impact / 8, 0.4, 1.6));
      }
    } else if (contact && vyPrev - hRate < -2.6 && !wasAir) {
      // slapping into chop
      this.events.push({ type: 'slap', k: clamp((hRate - vyPrev) / 6, 0.2, 1) });
      this.chopSpray(clamp((hRate - vyPrev) / 5, 0.2, 1));
    }
    // --- attitude
    const slopeP = Math.atan2(hb - hs, 2.5), slopeR = Math.atan2(hl - hr, 1.2);
    const accelPitch = (input.up || this.boosting) && !this.air ? 0.05 + (this.boosting ? 0.03 : 0) : input.down ? -0.04 : 0.02;
    let tp;
    if (this.air) tp = Math.atan2(this.vy, Math.max(this.speed, 5)) * 0.5 + (input.down ? 0.26 : input.up ? -0.1 : 0);
    else tp = slopeP + accelPitch + sf * 0.02;
    this.pitch = damp(this.pitch, tp, this.air ? 2.6 : 9, dt);
    const leanT = this.air ? this.steer * 0.25 : clamp(this.yawRate * this.speed * 0.02, -0.62, 0.62) - slopeR * 0.5;
    this.roll = damp(this.roll, leanT, this.air ? 3 : 7, dt);
    // --- rpm for audio
    const rT = this.air ? 1.0 : clamp(0.25 + this.throttle * 0.55 + sf * 0.25 + (this.boosting ? 0.2 : 0), 0, 1.15);
    this.rpm = damp(this.rpm, rT, this.air ? 6 : 3, dt);
    // --- wake emitter
    this.emitter.x = this.x; this.emitter.z = this.z; this.emitter.speed = this.speed; this.emitter.inWater = !this.air;
    this.crouch = damp(this.crouch, clamp(-this.accY * 0.012, 0, 0.6), 4, dt);
    this.emitSpray(dt, fx, fz, sf);
  }

  emitSpray(dt, fx, fz, sf) {
    if (this.air) return;
    const P = this.fx;
    const rx = -fz, rz = fx; // right vector
    // rooster tail from the jet nozzle
    const nx = this.x - fx * 1.7, nz = this.z - fz * 1.7;
    const rate = (22 + this.speed * 2.2 + (this.boosting ? 50 : 0)) * dt;
    for (let i = 0; i < rate; i++) {
      const up = 2.2 + this.speed * 0.1 + Math.random() * 2.2 + (this.boosting ? 2 : 0);
      const back = 2 + this.speed * 0.12 + Math.random() * 2;
      const sp = (Math.random() - 0.5) * 1.6;
      P.emit(nx + (Math.random() - 0.5) * 0.25, this.y + 0.1, nz,
        -fx * back + rx * sp + fx * this.speed * 0.7, up, -fz * back + rz * sp + fz * this.speed * 0.7,
        0.22 + Math.random() * 0.2, 0.5 + Math.random() * 0.4, 0, 2.0, 0.55, 0.5);
    }
    if (Math.random() < (4 + this.speed * 0.25) * dt) P.emit(nx, this.y + 0.5, nz, -fx * 2 + fx * this.speed * 0.6, 1.8, -fz * 2 + fz * this.speed * 0.6, 1.0, 1.4, 1, 2.2, 0.28, 0.9);
    // carving sheet off the outside of the turn
    const carve = clamp(this.carve, 0, 1.5);
    const side = this.yawRate > 0 ? -1 : 1;
    const crate = carve * this.speed * 4 * dt;
    for (let i = 0; i < crate; i++) {
      const along = (Math.random() - 0.3) * 1.6;
      const px = this.x + fx * along + rx * side * 0.6, pz = this.z + fz * along + rz * side * 0.6;
      const out = 3 + Math.random() * 4 + carve * 3, up = 1.5 + Math.random() * 3 + carve * 2;
      P.emit(px, this.y + 0.05, pz, rx * side * out + fx * this.speed * 0.7, up, rz * side * out + fz * this.speed * 0.7, 0.2 + Math.random() * 0.25, 0.5 + Math.random() * 0.4, 0, 2, 0.7, 0.8);
    }
    // bow spray at speed
    const brate = sf * 18 * dt;
    for (let i = 0; i < brate; i++) {
      const s = Math.random() < 0.5 ? -1 : 1;
      P.emit(this.x + fx * 0.9 + rx * s * 0.55, this.y + 0.05, this.z + fz * 0.9 + rz * s * 0.55, rx * s * 2.5 + fx * this.speed * 0.75, 1 + Math.random() * 1.2, rz * s * 2.5 + fz * this.speed * 0.75, 0.15, 0.4, 0, 1.6, 0.6, 1);
    }
  }
  chopSpray(k) {
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading), rx = -fz, rz = fx;
    const n = 20 + k * 40;
    for (let i = 0; i < n; i++) {
      const s = Math.random() < 0.5 ? -1 : 1;
      const out = 2 + Math.random() * 5 * k;
      this.fx.emit(this.x + fx * 0.8 + rx * s * 0.6, this.y + 0.1, this.z + fz * 0.8 + rz * s * 0.6, rx * s * out + fx * this.speed * 0.7, 1.5 + Math.random() * 3 * k, rz * s * out + fz * this.speed * 0.7, 0.25 + Math.random() * 0.2, 0.6, 0, 2, 0.75, 0.6);
    }
  }
  splash(k) {
    const n = 90 * k + 40;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 6 * k;
      this.fx.emit(this.x + Math.cos(a) * 0.8, this.y + 0.1, this.z + Math.sin(a) * 1.2, Math.cos(a) * s + Math.sin(this.heading) * this.speed * 0.5, 2 + Math.random() * 5 * k, Math.sin(a) * s - Math.cos(this.heading) * this.speed * 0.5, 0.3 + Math.random() * 0.35, 0.8 + Math.random() * 0.6, 0, 2.2, 0.8, 0.5);
    }
    for (let i = 0; i < 8 * k; i++) this.fx.emit(this.x, this.y + 0.5, this.z, (Math.random() - 0.5) * 4, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 4, 2.2, 1.8, 1, 2.2, 0.45, 0.8);
    this.wakes.splash(this.x, this.z, 1.6, clamp(k, 0.5, 1.4), 1);
  }

  crash(info) {
    if (this.crashed) return;
    this.crashed = true;
    this.events.push({ type: 'crash', ...info });
    this.emitter.inWater = false;
    const fx = Math.sin(this.course), fz = -Math.cos(this.course);
    const s = this.speed;
    this.spin = { vx: fx * s * 0.35, vz: fz * s * 0.35, vy: 3 + s * 0.12, wx: (Math.random() - 0.5) * 6, wy: (Math.random() - 0.5) * 4, wz: (Math.random() - 0.5) * 8 };
    // rider is thrown clear
    this.ski.updateMatrixWorld(true);
    const r = this.rider.root;
    r.getWorldPosition(_v);
    const q = new THREE.Quaternion(); r.getWorldQuaternion(q);
    this.ski.remove(r); this.scene.add(r);
    r.position.copy(_v); r.quaternion.copy(q);
    this.riderFly = { vx: fx * s * 0.6, vz: fz * s * 0.6, vy: 4 + s * 0.15, wx: -3 - Math.random() * 3, wz: (Math.random() - 0.5) * 4, landed: false };
    for (let i = 0; i < 260; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 9;
      this.fx.emit(this.x, this.y + 0.3, this.z, Math.cos(a) * sp + fx * s * 0.4, 2 + Math.random() * 9, Math.sin(a) * sp + fz * s * 0.4, 0.3 + Math.random() * 0.5, 1 + Math.random() * 0.8, 0, 2.4, 0.85, 0.5);
    }
    for (let i = 0; i < 20; i++) this.fx.emit(this.x, this.y + 1, this.z, (Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6, 3, 2.5, 1, 2.5, 0.5, 0.6);
    this.wakes.splash(this.x, this.z, 2.5, 1.6, 1);
    this.speed = 0;
  }

  updateCrash(dt, t) {
    const s = this.spin;
    s.vy -= G * dt;
    this.x += s.vx * dt; this.z += s.vz * dt; this.y += s.vy * dt;
    const h = waveHeight(this.x, this.z, t);
    if (this.y < h - 0.2) { this.y = h - 0.2; s.vy = Math.abs(s.vy) * 0.25; s.vx *= 0.6; s.vz *= 0.6; s.wx *= 0.5; s.wy *= 0.5; s.wz *= 0.5; }
    s.vx *= Math.exp(-0.6 * dt); s.vz *= Math.exp(-0.6 * dt);
    this.ski.rotation.x += s.wx * dt; this.ski.rotation.y += s.wy * dt; this.ski.rotation.z += s.wz * dt;
    this.ski.position.set(this.x, this.y, this.z);
    const r = this.riderFly, rr = this.rider.root;
    r.vy -= G * dt;
    rr.position.x += r.vx * dt; rr.position.y += r.vy * dt; rr.position.z += r.vz * dt;
    const rh = waveHeight(rr.position.x, rr.position.z, t) - 0.9;
    if (rr.position.y < rh) {
      if (!r.landed) { r.landed = true; this.wakes.splash(rr.position.x, rr.position.z, 1.2, 1, 1); for (let i = 0; i < 60; i++) { const a = Math.random() * 6.28, sp = 1 + Math.random() * 4; this.fx.emit(rr.position.x, rh + 0.9, rr.position.z, Math.cos(a) * sp, 2 + Math.random() * 4, Math.sin(a) * sp, 0.3, 0.9, 0, 2, 0.8, 0.5); } }
      rr.position.y = rh; r.vy = 0; r.vx *= Math.exp(-2 * dt); r.vz *= Math.exp(-2 * dt); r.wx *= 0.9; r.wz *= 0.9;
    }
    rr.rotation.x += r.wx * dt; rr.rotation.z += r.wz * dt;
    this.shadow.visible = false;
  }

  // Place the model, the rider and the contact shadow.
  sync(t) {
    if (this.crashed) return;
    const ski = this.ski;
    ski.position.set(this.x, this.y + 0.02, this.z);
    ski.rotation.set(this.pitch, -this.heading, -this.roll, 'YXZ');
    const steerG = ski.userData.steer;
    steerG.rotation.y = -this.steer * 0.42;
    const lean = this.roll * 1.3 + this.steer * 0.12;
    const tuck = this.boosting ? 1 : (this.throttle - 0.5) * 0.6;
    const stand = this.air ? 0.35 : clamp(this.speed / 45, 0, 1) * 0.25;
    const pose = riderPose(lean, tuck, this.crouch, this.crouch * 0.15 + (this.air ? -0.1 : 0), steerG, this.steer * 0.35 + Math.sin(t * 0.6) * 0.05, stand);
    this.rider.pose(pose);
    const h = waveHeight(this.x, this.z, t);
    this.shadow.visible = true;
    this.shadow.position.set(this.x + 0.4 * this.alt, h + 0.06, this.z);
    this.shadow.rotation.y = -this.heading;
    const a = clamp(1 - this.alt / 5, 0, 1);
    this.shadow.scale.setScalar(1 + this.alt * 0.15);
    this.shadow.material.opacity = 0.5 * a;
  }
}
