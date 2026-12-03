// 24 distinct capture effects — one per skin. Each class choreographs its own
// particles, meshes, colours and timing; `hitAt` is when the victim's fate begins.
import * as THREE from 'three';
import type { CaptureKind } from '../../../../shared/catalog.ts';
import { Effect, type FxEnv, rnd, span, easeOut, easeIn, setColor, glowMat } from './core.ts';
import { block } from '../characters/voxel.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

abstract class Base extends Effect {
  F: THREE.Vector3; T: THREE.Vector3; dir: THREE.Vector3; c0: THREE.Color; c1: THREE.Color; c2: THREE.Color;
  constructor(env: FxEnv, d: number, hit: number) {
    super(env, d, hit);
    this.F = env.from.clone(); this.T = env.to.clone();
    this.dir = this.T.clone().sub(this.F).setY(0).normalize();
    if (!isFinite(this.dir.x)) this.dir.set(0, 0, 1);
    [this.c0, this.c1, this.c2] = env.colors;
  }
  /** emit a radial burst at pos */
  burst(ps: ReturnType<Effect['particles']>, pos: THREE.Vector3, n: number, speed: number, a: THREE.Color, b: THREE.Color, size = 0.18, grav = 0) {
    ps.emit(this.n(n), (p) => {
      const th = rnd(0, TAU), ph = rnd(-0.2, 1.3), s = rnd(0.3, 1) * speed;
      p.x = pos.x; p.y = pos.y; p.z = pos.z;
      p.vx = Math.cos(th) * Math.cos(ph) * s; p.vy = Math.sin(ph) * s; p.vz = Math.sin(th) * Math.cos(ph) * s;
      p.max = rnd(0.4, 0.9); p.size = size * rnd(0.6, 1.4); p.size1 = 0; p.drag = 2.5; p.grav = grav;
      setColor(p, a, b);
    });
  }
}

// ═════════════ DRAGON ═════════════
class FireBreath extends Base {
  fire = this.particles(500); smoke = this.particles(80, false); boom = false; light?: THREE.PointLight; shock?: THREE.Mesh;
  constructor(e: FxEnv, d: number) { super(e, d, d * 0.62); }
  step(t: number) {
    const mouth = this.F.clone().add(V(0, 0.95, 0)).addScaledVector(this.dir, 0.2);
    if (t > 0.15 * this.duration && t < 0.8 * this.duration) {
      this.fire.emit(this.n(14), (p) => {
        p.x = mouth.x; p.y = mouth.y; p.z = mouth.z;
        const sp = rnd(4, 6);
        const tgt = this.T.clone().add(V(rnd(-0.25, 0.25), rnd(0.2, 0.7), rnd(-0.25, 0.25))).sub(mouth).normalize();
        p.vx = tgt.x * sp; p.vy = tgt.y * sp; p.vz = tgt.z * sp;
        p.max = rnd(0.3, 0.5); p.size = 0.12; p.size1 = 0.45;
        setColor(p, this.c2, Math.random() < 0.5 ? this.c0 : this.c1);
      });
    }
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.burst(this.fire, this.T.clone().setY(0.5), 160, 4, this.c2, this.c0, 0.35);
      this.light = this.flash(this.c0, this.T, 10);
      this.shock = this.ring(this.c1, 0.4, 0.15); this.shock.position.copy(this.T).setY(0.04);
      this.env.shake(0.18);
      this.smoke.emit(this.n(40), (p) => {
        p.x = this.T.x + rnd(-0.3, 0.3); p.y = 0.4; p.z = this.T.z + rnd(-0.3, 0.3);
        p.vy = rnd(0.5, 1.2); p.vx = rnd(-0.3, 0.3); p.vz = rnd(-0.3, 0.3);
        p.max = rnd(0.8, 1.4); p.size = 0.3; p.size1 = 0.8; setColor(p, new THREE.Color('#3a2a2a'), new THREE.Color('#151010'));
      });
    }
    if (this.light) this.light.intensity = Math.max(0, 10 * (1 - span(t, this.hitAt, this.duration)));
    if (this.shock) { const k = span(t, this.hitAt, this.hitAt + 0.5); this.shock.scale.setScalar(1 + k * 3); (this.shock.material as THREE.MeshBasicMaterial).opacity = 1 - k; }
  }
}

class FlameRoseVortex extends Base {
  petals = this.particles(400); boom = false;
  constructor(e: FxEnv, d: number) { super(e, d, d * 0.6); }
  step(t: number, dt: number) {
    if (t < this.hitAt) {
      this.petals.emit(this.n(10), (p) => {
        const a = rnd(0, TAU), r = rnd(0.7, 1.0);
        p.x = this.T.x + Math.cos(a) * r; p.z = this.T.z + Math.sin(a) * r; p.y = rnd(0.05, 0.3);
        p.max = 1.0; p.size = 0.14; p.size1 = 0.06;
        setColor(p, Math.random() < 0.5 ? this.c0 : this.c1, this.c2);
        let ang = a, rad = r;
        p.fn = (q, d) => { ang += d * 6; rad = Math.max(0.05, rad - d * 0.7); q.x = this.T.x + Math.cos(ang) * rad; q.z = this.T.z + Math.sin(ang) * rad; q.y += d * 1.1; };
      });
    } else if (!this.boom) {
      this.boom = true;
      this.burst(this.petals, this.T.clone().setY(0.6), 180, 3.5, this.c2, this.c0, 0.2, 2);
      this.env.shake(0.08);
    }
    void dt;
  }
}

class MeteorSlam extends Base {
  rock: THREE.Mesh; trail = this.particles(300); debris = this.particles(120, false); boom = false; shock?: THREE.Mesh; shock2?: THREE.Mesh;
  start: THREE.Vector3;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.55);
    this.rock = this.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), this.mat(new THREE.MeshBasicMaterial({ color: this.c0 }))));
    const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), this.mat(glowMat(this.c2, 0.5)));
    this.rock.add(shell);
    this.start = this.T.clone().add(V(-1.5, 6, -1.5));
  }
  step(t: number) {
    const k = easeIn(span(t, 0, this.hitAt));
    if (!this.boom) {
      this.rock.position.lerpVectors(this.start, this.T.clone().setY(0.3), k);
      this.rock.rotation.x += 0.2; this.rock.rotation.y += 0.13;
      this.trail.emit(this.n(10), (p) => {
        p.x = this.rock.position.x + rnd(-0.15, 0.15); p.y = this.rock.position.y + rnd(-0.15, 0.15); p.z = this.rock.position.z + rnd(-0.15, 0.15);
        p.max = 0.5; p.size = 0.35; p.size1 = 0.05; setColor(p, this.c2, this.c0);
      });
    }
    if (!this.boom && t >= this.hitAt) {
      this.boom = true; this.rock.visible = false;
      this.burst(this.trail, this.T.clone().setY(0.2), 200, 5, this.c2, this.c0, 0.3);
      this.debris.emit(this.n(60), (p) => {
        p.x = this.T.x; p.y = 0.2; p.z = this.T.z; const a = rnd(0, TAU), s = rnd(1.5, 3.5);
        p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = rnd(2, 4); p.grav = 9; p.max = rnd(0.6, 1); p.size = 0.12; p.size1 = 0.1;
        setColor(p, this.c1, this.c1);
      });
      this.shock = this.ring(this.c0, 0.5, 0.2); this.shock.position.copy(this.T).setY(0.05);
      this.shock2 = this.ring(this.c2, 0.3, 0.05); this.shock2.position.copy(this.T).setY(0.06);
      this.flash(this.c0, this.T, 14);
      this.env.shake(0.35);
    }
    if (this.shock && this.shock2) {
      const q = span(t, this.hitAt, this.hitAt + 0.6);
      this.shock.scale.setScalar(1 + q * 5); (this.shock.material as THREE.MeshBasicMaterial).opacity = 1 - q;
      this.shock2.scale.setScalar(1 + q * 8); (this.shock2.material as THREE.MeshBasicMaterial).opacity = 1 - q;
    }
  }
}

class AbyssOrb extends Base {
  orb: THREE.Mesh; shell: THREE.Mesh; suck = this.particles(300); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.68);
    this.orb = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), this.mat(new THREE.MeshBasicMaterial({ color: this.c0 }))));
    this.shell = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 16), this.mat(glowMat(this.c1, 0.6)));
    this.orb.add(this.shell);
    this.orb.position.copy(this.T).setY(0.7);
    this.orb.scale.setScalar(0.01);
  }
  step(t: number) {
    const grow = easeOut(span(t, 0, this.hitAt * 0.8));
    const collapse = span(t, this.hitAt, this.hitAt + 0.15);
    this.orb.scale.setScalar(Math.max(0.001, grow * (1 + Math.sin(t * 30) * 0.05) * (1 - collapse)));
    this.shell.scale.setScalar(1 + Math.sin(t * 12) * 0.1);
    if (t < this.hitAt) {
      this.suck.emit(this.n(8), (p) => {
        const a = rnd(0, TAU), b = rnd(-1, 1), r = 1.4;
        p.x = this.T.x + Math.cos(a) * r * Math.sqrt(1 - b * b); p.y = 0.7 + b * r; p.z = this.T.z + Math.sin(a) * r * Math.sqrt(1 - b * b);
        p.vx = (this.T.x - p.x) * 2.2; p.vy = (0.7 - p.y) * 2.2; p.vz = (this.T.z - p.z) * 2.2;
        p.max = 0.45; p.size = 0.06; p.size1 = 0.16; setColor(p, this.c1, this.c2);
      });
    }
    if (!this.boom && t >= this.hitAt + 0.1) {
      this.boom = true;
      this.burst(this.suck, this.T.clone().setY(0.7), 150, 4.5, this.c2, this.c1, 0.22);
      this.flash(this.c1, this.T, 8);
      this.env.shake(0.15);
    }
  }
}

class WyvernDive extends Base {
  streak: THREE.Mesh; trail = this.particles(400); boom = false; shock?: THREE.Mesh; start: THREE.Vector3;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.5);
    const g = new THREE.ConeGeometry(0.18, 0.9, 10); g.rotateX(Math.PI / 2);
    this.streak = this.add(new THREE.Mesh(g, this.mat(glowMat(this.c0, 0.9))));
    this.start = this.F.clone().addScaledVector(this.dir, -1.5).add(V(0, 4, 0));
  }
  step(t: number) {
    const k = easeIn(span(t, 0.1 * this.duration, this.hitAt));
    if (!this.boom) {
      const prev = this.streak.position.clone();
      const ctrl = this.F.clone().add(V(0, 5, 0));
      const a = this.start.clone().lerp(ctrl, k), b = ctrl.clone().lerp(this.T.clone().setY(0.4), k);
      this.streak.position.copy(a.lerp(b, k));
      if (prev.lengthSq() > 0) this.streak.lookAt(this.streak.position.clone().add(this.streak.position.clone().sub(prev)));
      this.streak.visible = t > 0.1 * this.duration;
      if (this.streak.visible) this.trail.emit(this.n(12), (p) => {
        p.x = this.streak.position.x + rnd(-0.1, 0.1); p.y = this.streak.position.y; p.z = this.streak.position.z + rnd(-0.1, 0.1);
        p.vy = rnd(-0.3, 0.3); p.max = 0.5; p.size = 0.3; p.size1 = 0.02; setColor(p, this.c2, this.c1);
      });
    }
    if (!this.boom && t >= this.hitAt) {
      this.boom = true; this.streak.visible = false;
      this.burst(this.trail, this.T.clone().setY(0.4), 160, 4, this.c2, this.c1, 0.3);
      this.shock = this.ring(this.c0, 0.4, 0.1); this.shock.position.copy(this.T).setY(0.05);
      this.flash(this.c0, this.T, 9);
      this.env.shake(0.22);
    }
    if (this.shock) { const q = span(t, this.hitAt, this.hitAt + 0.5); this.shock.scale.setScalar(1 + q * 4); (this.shock.material as THREE.MeshBasicMaterial).opacity = 1 - q; }
  }
}

class EmberSpit extends Base {
  balls: THREE.Mesh[] = []; fx = this.particles(250); hits = [false, false, false];
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.5);
    for (let i = 0; i < 3; i++) {
      const b = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), this.mat(glowMat(this.c1, 1))));
      b.visible = false; this.balls.push(b);
    }
  }
  step(t: number) {
    this.balls.forEach((b, i) => {
      const t0 = i * 0.15 * this.duration, t1 = t0 + 0.3 * this.duration;
      const k = span(t, t0, t1);
      b.visible = k > 0 && k < 1;
      if (b.visible) {
        const p = this.F.clone().add(V(0, 0.45, 0)).lerp(this.T.clone().setY(0.45), k);
        p.y += Math.sin(k * Math.PI) * 0.8;
        b.position.copy(p);
        this.fx.emit(this.n(3), (q) => { q.x = p.x; q.y = p.y; q.z = p.z; q.max = 0.3; q.size = 0.12; q.size1 = 0; setColor(q, this.c2, this.c0); });
      }
      if (k >= 1 && !this.hits[i]) {
        this.hits[i] = true;
        this.burst(this.fx, this.T.clone().setY(0.45), 40 + i * 20, 2 + i, this.c2, this.c0, 0.16);
        if (i === 2) this.env.shake(0.05);
      }
    });
  }
}

// ═════════════ FROST ═════════════
class FreezeShatter extends Base {
  crystals: THREE.Mesh[] = []; mist = this.particles(200); shards = this.particles(200); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.3);
    const mat = this.mat(new THREE.MeshToonMaterial({ color: this.c0, emissive: this.c1, emissiveIntensity: 0.3, transparent: true, opacity: 0.85 }));
    for (let i = 0; i < 9; i++) {
      const m = this.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), mat));
      const a = (i / 9) * TAU;
      m.position.copy(this.T).add(V(Math.cos(a) * 0.22, 0.15 + (i % 3) * 0.28, Math.sin(a) * 0.22));
      m.rotation.set(rnd(0, 1), rnd(0, 3), rnd(-0.4, 0.4));
      m.scale.set(0.01, 0.01, 0.01);
      this.crystals.push(m);
    }
  }
  step(t: number) {
    const g = easeOut(span(t, 0.1 * this.duration, 0.45 * this.duration));
    this.crystals.forEach((m, i) => m.scale.set(g, g * (2 + (i % 3)), g));
    if (t < 0.7 * this.duration) this.mist.emit(this.n(4), (p) => {
      p.x = this.T.x + rnd(-0.5, 0.5); p.y = rnd(0, 0.8); p.z = this.T.z + rnd(-0.5, 0.5); p.vy = 0.2;
      p.max = 0.8; p.size = 0.25; p.size1 = 0.4; setColor(p, this.c1, this.c0);
    });
    if (!this.boom && t >= 0.72 * this.duration) {
      this.boom = true;
      this.crystals.forEach((m) => (m.visible = false));
      this.shards.emit(this.n(120), (p) => {
        p.x = this.T.x; p.y = rnd(0.1, 1); p.z = this.T.z; const a = rnd(0, TAU), s = rnd(1, 4);
        p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = rnd(0, 3); p.grav = 8; p.max = rnd(0.5, 0.9); p.size = 0.1; p.size1 = 0.05;
        setColor(p, this.c2, this.c1);
      });
      this.flash(this.c1, this.T, 7);
      this.env.shake(0.12);
    }
  }
}

class BlizzardSpiral extends Base {
  snow = this.particles(600);
  constructor(e: FxEnv, d: number) { super(e, d, d * 0.3); }
  step(t: number) {
    if (t < 0.85 * this.duration) this.snow.emit(this.n(16), (p) => {
      let a = rnd(0, TAU); let h = rnd(0, 0.2); const r0 = rnd(0.3, 0.7);
      p.max = rnd(0.8, 1.2); p.size = rnd(0.05, 0.14); p.size1 = 0.04;
      setColor(p, Math.random() < 0.6 ? this.c0 : this.c1, this.c2);
      p.fn = (q, d) => { a += d * 7; h += d * 2.2; const r = r0 + h * 0.35; q.x = this.T.x + Math.cos(a) * r; q.z = this.T.z + Math.sin(a) * r; q.y = h; };
    });
  }
}

class GlacierSpikes extends Base {
  spikes: { m: THREE.Mesh; at: number; big: boolean }[] = []; shards = this.particles(200); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.5);
    const mat = this.mat(new THREE.MeshToonMaterial({ color: this.c0, emissive: this.c2, emissiveIntensity: 0.25 }));
    const dist = this.F.distanceTo(this.T);
    const n = Math.max(2, Math.round(dist * 2));
    for (let i = 1; i <= n; i++) {
      const big = i === n;
      const m = this.add(new THREE.Mesh(new THREE.ConeGeometry(big ? 0.3 : 0.12, big ? 1.4 : 0.5, 6), mat));
      const pos = this.F.clone().lerp(this.T, i / n);
      m.position.set(pos.x + (big ? 0 : rnd(-0.1, 0.1)), -1, pos.z + (big ? 0 : rnd(-0.1, 0.1)));
      m.rotation.z = big ? 0 : rnd(-0.3, 0.3);
      this.spikes.push({ m, at: (i / n) * this.hitAt, big });
    }
  }
  step(t: number) {
    for (const s of this.spikes) {
      const k = easeOut(span(t, s.at - 0.12, s.at));
      const h = s.big ? 0.7 : 0.25;
      s.m.position.y = -h * 2 + k * (h * 2) + (s.big ? 0 : 0);
      if (s.big && t > s.at) s.m.position.y = h * (1 - span(t, 0.8 * this.duration, this.duration));
    }
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.burst(this.shards, this.T.clone().setY(0.5), 100, 3, this.c2, this.c0, 0.12, 6);
      this.env.shake(0.2);
    }
  }
}

class AuroraBeam extends Base {
  ribbons: THREE.Mesh[] = []; sparkle = this.particles(300);
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.4);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.PlaneGeometry(0.5, 6, 1, 24);
      const m = this.add(new THREE.Mesh(g, this.mat(glowMat(i === 1 ? this.c1 : this.c0, 0))));
      m.position.copy(this.T).setY(3);
      m.rotation.y = (i / 3) * Math.PI;
      this.ribbons.push(m);
    }
  }
  step(t: number) {
    const k = span(t, 0, 0.3 * this.duration), out = span(t, 0.75 * this.duration, this.duration);
    this.ribbons.forEach((m, i) => {
      (m.material as THREE.MeshBasicMaterial).opacity = 0.55 * k * (1 - out);
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const y = pos.getY(v);
        pos.setZ(v, Math.sin(y * 1.5 + t * 4 + i) * 0.25);
      }
      pos.needsUpdate = true;
      m.rotation.y += 0.01;
      m.scale.x = 0.6 + Math.sin(t * 3 + i) * 0.3;
    });
    if (t > 0.2 * this.duration && t < 0.8 * this.duration) this.sparkle.emit(this.n(6), (p) => {
      p.x = this.T.x + rnd(-0.3, 0.3); p.y = rnd(0, 3); p.z = this.T.z + rnd(-0.3, 0.3); p.vy = -1;
      p.max = 0.6; p.size = 0.1; p.size1 = 0; setColor(p, this.c2, this.c0);
    });
  }
}

class IceLance extends Base {
  lance: THREE.Mesh; trail = this.particles(300); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.35);
    const g = new THREE.ConeGeometry(0.09, 1.1, 6); g.rotateX(Math.PI / 2);
    this.lance = this.add(new THREE.Mesh(g, this.mat(new THREE.MeshToonMaterial({ color: this.c0, emissive: this.c1, emissiveIntensity: 0.6 }))));
    this.lance.visible = false;
  }
  step(t: number) {
    const k = easeIn(span(t, 0.05 * this.duration, this.hitAt));
    const a = this.F.clone().add(V(0, 0.6, 0)), b = this.T.clone().add(V(0, 0.5, 0));
    if (!this.boom) {
      this.lance.visible = k > 0;
      this.lance.position.lerpVectors(a, b, k);
      this.lance.lookAt(b.clone().add(this.dir));
      this.trail.emit(this.n(10), (p) => {
        p.x = this.lance.position.x; p.y = this.lance.position.y + rnd(-0.05, 0.05); p.z = this.lance.position.z;
        p.max = 0.4; p.size = 0.12; p.size1 = 0.02; setColor(p, this.c2, this.c1);
      });
    }
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.lance.position.copy(b);
      this.burst(this.trail, b, 120, 4, this.c2, this.c0, 0.12, 5);
      this.flash(this.c1, this.T, 6);
      this.env.shake(0.1);
    }
    if (this.boom) this.lance.scale.setScalar(Math.max(0.001, 1 - span(t, this.hitAt, this.hitAt + 0.3)));
  }
}

class SnowPuff extends Base {
  ball: THREE.Mesh; puff = this.particles(150); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.45);
    this.ball = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), this.mat(new THREE.MeshToonMaterial({ color: '#ffffff' }))));
  }
  step(t: number) {
    const k = span(t, 0.05, this.hitAt);
    const p = this.F.clone().add(V(0, 0.4, 0)).lerp(this.T.clone().setY(0.45), k);
    p.y += Math.sin(k * Math.PI) * 0.9;
    this.ball.position.copy(p);
    this.ball.visible = !this.boom;
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.puff.emit(this.n(80), (q) => {
        q.x = this.T.x; q.y = 0.45; q.z = this.T.z; const a = rnd(0, TAU), b = rnd(-1, 1), s = rnd(0.5, 2.2);
        q.vx = Math.cos(a) * s; q.vy = b * s + 0.5; q.vz = Math.sin(a) * s; q.drag = 3; q.grav = 1;
        q.max = rnd(0.5, 0.9); q.size = rnd(0.15, 0.3); q.size1 = 0.35; setColor(q, this.c0, this.c1);
      });
    }
  }
}

// ═════════════ SHADOW ═════════════
class DarkPortal extends Base {
  disc: THREE.Mesh; hole: THREE.Mesh; swirl = this.particles(400);
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.3);
    this.hole = this.add(new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), this.mat(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false }))));
    this.hole.rotation.x = -Math.PI / 2; this.hole.position.copy(this.T).setY(0.025);
    this.disc = this.decal(this.c0, this.T, 1.4);
  }
  step(t: number, dt: number) {
    const open = easeOut(span(t, 0, 0.3 * this.duration)), close = span(t, 0.8 * this.duration, this.duration);
    const s = Math.max(0.001, open * (1 - close));
    this.disc.scale.setScalar(s); this.hole.scale.setScalar(s);
    this.disc.rotation.z += dt * 3;
    if (t < 0.85 * this.duration) this.swirl.emit(this.n(10), (p) => {
      let a = rnd(0, TAU), r = 0.75 * s;
      p.y = 0.05; p.max = 0.7; p.size = 0.1; p.size1 = 0.02; setColor(p, Math.random() < 0.5 ? this.c0 : this.c2, this.c0);
      p.fn = (q, d) => { a += d * 5; r = Math.max(0, r - d * 0.9); q.x = this.T.x + Math.cos(a) * r; q.z = this.T.z + Math.sin(a) * r; q.y -= d * 0.1; };
    });
  }
}

class ShadowTendrils extends Base {
  tendrils: { segs: THREE.Mesh[]; a: number }[] = []; wisp = this.particles(150);
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.35);
    const mat = this.mat(new THREE.MeshToonMaterial({ color: this.c0, emissive: this.c1, emissiveIntensity: 0.5 }));
    for (let i = 0; i < 6; i++) {
      const segs: THREE.Mesh[] = [];
      for (let j = 0; j < 8; j++) segs.push(this.add(new THREE.Mesh(new THREE.SphereGeometry(0.07 * (1 - j / 10), 8, 6), mat)));
      this.tendrils.push({ segs, a: (i / 6) * TAU });
    }
  }
  step(t: number) {
    const rise = easeOut(span(t, 0, this.hitAt)), sink = span(t, 0.7 * this.duration, this.duration);
    for (const td of this.tendrils) {
      td.segs.forEach((m, j) => {
        const u = j / 7;
        const h = u * 1.1 * rise * (1 - sink);
        const r = 0.55 * (1 - u * 0.75 * rise) + Math.sin(t * 6 + j + td.a) * 0.04;
        const a = td.a + u * 1.5 * rise;
        m.position.set(this.T.x + Math.cos(a) * r, h, this.T.z + Math.sin(a) * r);
        m.visible = h > 0.01 || j === 0;
      });
    }
    if (t < 0.8 * this.duration) this.wisp.emit(this.n(3), (p) => {
      p.x = this.T.x + rnd(-0.5, 0.5); p.y = 0.05; p.z = this.T.z + rnd(-0.5, 0.5); p.vy = rnd(0.3, 0.8);
      p.max = 0.7; p.size = 0.12; p.size1 = 0; setColor(p, this.c2, this.c1);
    });
  }
}

class EclipseCrush extends Base {
  sun: THREE.Mesh; corona: THREE.Mesh; fx = this.particles(250); boom = false; shock?: THREE.Mesh;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.6);
    this.sun = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16), this.mat(new THREE.MeshBasicMaterial({ color: this.c0 }))));
    this.corona = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.75, 48), this.mat(glowMat(this.c2, 0.8)));
    this.sun.add(this.corona);
    this.sun.position.copy(this.T).setY(4);
  }
  step(t: number, dt: number) {
    const hover = span(t, 0, 0.35 * this.duration), drop = easeIn(span(t, 0.35 * this.duration, this.hitAt));
    this.sun.position.y = 4 - hover * 1.5 - drop * 2.1;
    this.corona.lookAt(this.sun.position.clone().add(V(0, 0, 10)));
    this.corona.rotation.z += dt * 2;
    this.corona.scale.setScalar(1 + Math.sin(t * 15) * 0.05);
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.burst(this.fx, this.T.clone().setY(0.2), 150, 4, this.c1, this.c2, 0.2);
      this.shock = this.ring(this.c1, 0.5, 0.2); this.shock.position.copy(this.T).setY(0.05);
      this.env.shake(0.3);
    }
    if (this.boom) {
      const q = span(t, this.hitAt, this.duration);
      this.sun.scale.setScalar(Math.max(0.001, 1 - q));
      if (this.shock) { this.shock.scale.setScalar(1 + q * 4); (this.shock.material as THREE.MeshBasicMaterial).opacity = 1 - q; }
    }
  }
}

class CurseSigil extends Base {
  disc: THREE.Mesh; pillars: THREE.Mesh[] = []; motes = this.particles(250);
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.4);
    this.disc = this.decal(this.c0, this.T, 1.6, 'sigil');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      const m = this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2, 8, 1, true), this.mat(glowMat(this.c1, 0))));
      m.position.set(this.T.x + Math.cos(a) * 0.62, 1, this.T.z + Math.sin(a) * 0.62);
      this.pillars.push(m);
    }
  }
  step(t: number, dt: number) {
    const k = easeOut(span(t, 0, 0.25 * this.duration)), out = span(t, 0.8 * this.duration, this.duration);
    this.disc.scale.setScalar(Math.max(0.001, k * (1 - out)));
    this.disc.rotation.z -= dt * 2;
    this.pillars.forEach((p, i) => { (p.material as THREE.MeshBasicMaterial).opacity = span(t, 0.2 * this.duration + i * 0.05, 0.4 * this.duration) * (1 - out) * 0.8; });
    if (t > 0.3 * this.duration && t < 0.8 * this.duration) this.motes.emit(this.n(6), (p) => {
      const a = rnd(0, TAU), r = rnd(0, 0.6);
      p.x = this.T.x + Math.cos(a) * r; p.y = 0.05; p.z = this.T.z + Math.sin(a) * r; p.vy = rnd(1, 2);
      p.max = 0.8; p.size = 0.1; p.size1 = 0; setColor(p, this.c2, this.c0);
    });
  }
}

class PhantomCross extends Base {
  slashes: THREE.Mesh[] = []; shards = this.particles(200); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.3);
    for (let i = 0; i < 2; i++) {
      const m = this.add(new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.08), this.mat(glowMat(i ? this.c0 : this.c1, 0))));
      m.position.copy(this.T).setY(0.55);
      m.lookAt(this.F.clone().setY(0.55));
      m.rotateZ(i ? 0.8 : -0.8);
      m.scale.x = 0.01;
      this.slashes.push(m);
    }
  }
  step(t: number) {
    this.slashes.forEach((m, i) => {
      const k = span(t, (0.1 + i * 0.12) * this.duration, (0.2 + i * 0.12) * this.duration);
      const out = span(t, 0.6 * this.duration, this.duration);
      m.scale.x = Math.max(0.01, easeOut(k));
      m.scale.y = 1 + out * 3;
      (m.material as THREE.MeshBasicMaterial).opacity = (k > 0 ? 1 : 0) * (1 - out);
    });
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.burst(this.shards, this.T.clone().setY(0.55), 140, 4, this.c2, this.c0, 0.12);
      this.flash(this.c0, this.T, 6);
      this.env.shake(0.12);
    }
  }
}

class WispSwarm extends Base {
  wisps: { m: THREE.Mesh; a: number; r: number; h: number }[] = []; trail = this.particles(300); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.55);
    for (let i = 0; i < 8; i++) {
      const m = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), this.mat(glowMat(i % 2 ? this.c0 : this.c1, 1))));
      this.wisps.push({ m, a: (i / 8) * TAU, r: rnd(0.6, 0.9), h: rnd(0.3, 1) });
    }
  }
  step(t: number, dt: number) {
    const dive = easeIn(span(t, 0.35 * this.duration, this.hitAt));
    for (const w of this.wisps) {
      w.a += dt * 5;
      const r = w.r * (1 - dive);
      w.m.position.set(this.T.x + Math.cos(w.a) * r, w.h * (1 - dive) + 0.45 * dive, this.T.z + Math.sin(w.a) * r);
      w.m.visible = t < this.hitAt + 0.05;
      if (w.m.visible) this.trail.emit(1, (p) => { p.x = w.m.position.x; p.y = w.m.position.y; p.z = w.m.position.z; p.max = 0.35; p.size = 0.1; p.size1 = 0; setColor(p, this.c0, this.c1); });
    }
    if (!this.boom && t >= this.hitAt) { this.boom = true; this.burst(this.trail, this.T.clone().setY(0.45), 60, 2, this.c2, this.c0, 0.12); }
  }
}

// ═════════════ ARCANE ═════════════
class Starfall extends Base {
  stars = this.particles(300); impacts = this.particles(300); drops: { at: number; x: number; z: number; done: boolean }[] = [];
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.5);
    for (let i = 0; i < 12; i++) this.drops.push({ at: (0.1 + (i / 12) * 0.55) * d, x: this.T.x + rnd(-0.45, 0.45), z: this.T.z + rnd(-0.45, 0.45), done: false });
  }
  step(t: number) {
    for (const d of this.drops) {
      if (!d.done && t >= d.at) {
        d.done = true;
        const x = d.x, z = d.z;
        this.stars.emit(1, (p) => {
          p.x = x - 1.2; p.y = 4.5; p.z = z - 1.2; p.vx = 4.5; p.vy = -16.875; p.vz = 4.5; p.max = 0.26; p.size = 0.35; p.size1 = 0.3;
          setColor(p, this.c2, this.c0);
          p.fn = (q) => { if (q.life >= 0.25) { q.life = q.max; this.burst(this.impacts, V(x, 0.1, z), 18, 2.2, this.c0, this.c1, 0.14); this.env.shake(0.03); } };
        });
      }
    }
    for (const d of this.drops) if (d.done && t < d.at + 0.25) this.stars.emit(1, (p) => {
      const k = (t - d.at) / 0.26;
      p.x = d.x - 1.2 * (1 - k); p.y = 4.5 * (1 - k); p.z = d.z - 1.2 * (1 - k); p.max = 0.25; p.size = 0.15; p.size1 = 0; setColor(p, this.c1, this.c1);
    });
  }
}

class RuneBeam extends Base {
  circle: THREE.Mesh; beam: THREE.Mesh; motes = this.particles(250);
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.35);
    this.circle = this.decal(this.c0, this.T, 1.2);
    this.circle.position.y = 2.6;
    this.beam = this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.6, 24, 1, true), this.mat(glowMat(this.c0, 0))));
    this.beam.position.copy(this.T).setY(1.3);
  }
  step(t: number, dt: number) {
    const k = easeOut(span(t, 0, 0.2 * this.duration)), b = span(t, 0.2 * this.duration, this.hitAt), out = span(t, 0.8 * this.duration, this.duration);
    this.circle.scale.setScalar(Math.max(0.001, k * (1 - out)));
    this.circle.rotation.z += dt * 2;
    (this.beam.material as THREE.MeshBasicMaterial).opacity = b * (1 - out) * 0.65;
    this.beam.scale.set(0.3 + b * 0.7 + Math.sin(t * 30) * 0.04, 1, 0.3 + b * 0.7);
    if (b > 0 && out < 1) this.motes.emit(this.n(6), (p) => {
      p.x = this.T.x + rnd(-0.3, 0.3); p.y = rnd(0, 2.5); p.z = this.T.z + rnd(-0.3, 0.3); p.vy = -2;
      p.max = 0.5; p.size = 0.12; p.size1 = 0; setColor(p, this.c2, this.c1);
    });
  }
}

class ArcaneCage extends Base {
  bars: THREE.Mesh[] = []; lid: THREE.Mesh; motes = this.particles(200); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.5);
    const mat = this.mat(new THREE.MeshToonMaterial({ color: this.c0, emissive: this.c0, emissiveIntensity: 0.6 }));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const m = this.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6), mat));
      m.position.set(this.T.x + Math.cos(a) * 0.42, 3, this.T.z + Math.sin(a) * 0.42);
      this.bars.push(m);
    }
    this.lid = this.decal(this.c1, this.T, 1.0);
    this.lid.position.y = 1.15;
    this.lid.scale.setScalar(0.001);
  }
  step(t: number, dt: number) {
    this.bars.forEach((m, i) => {
      const k = easeIn(span(t, i * 0.025 * this.duration, (0.25 + i * 0.025) * this.duration));
      m.position.y = 3 - k * 2.45;
    });
    const lid = easeOut(span(t, 0.3 * this.duration, 0.45 * this.duration));
    const shrink = easeIn(span(t, this.hitAt, 0.85 * this.duration));
    this.lid.scale.setScalar(Math.max(0.001, lid * (1 - shrink)));
    this.lid.rotation.z += dt * 3;
    this.bars.forEach((m, i) => {
      if (shrink > 0) {
        const a = (i / 8) * TAU + shrink * 4;
        const r = 0.42 * (1 - shrink);
        m.position.x = this.T.x + Math.cos(a) * r; m.position.z = this.T.z + Math.sin(a) * r;
        m.scale.y = Math.max(0.001, 1 - shrink);
        m.position.y = 0.55 + shrink * 0.2;
      }
    });
    if (!this.boom && t >= 0.85 * this.duration) {
      this.boom = true;
      this.bars.forEach((m) => (m.visible = false));
      this.burst(this.motes, this.T.clone().setY(0.7), 90, 3, this.c2, this.c0, 0.14);
      this.flash(this.c0, this.T, 6);
    }
  }
}

class Crystallize extends Base {
  flask: THREE.Mesh; crystals: THREE.Mesh[] = []; shards = this.particles(250); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.4);
    this.flask = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), this.mat(glowMat(this.c1, 1))));
    const mat = this.mat(new THREE.MeshToonMaterial({ color: this.c0, emissive: this.c1, emissiveIntensity: 0.4, transparent: true, opacity: 0.9 }));
    for (let i = 0; i < 12; i++) {
      const m = this.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), mat));
      m.position.copy(this.T).add(V(rnd(-0.22, 0.22), rnd(0.1, 0.9), rnd(-0.22, 0.22)));
      m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3));
      m.scale.setScalar(0.001);
      this.crystals.push(m);
    }
  }
  step(t: number) {
    const k = span(t, 0.05, this.hitAt);
    const p = this.F.clone().add(V(0, 0.5, 0)).lerp(this.T.clone().setY(0.6), k);
    p.y += Math.sin(k * Math.PI) * 0.7;
    this.flask.position.copy(p);
    this.flask.visible = k < 1;
    this.crystals.forEach((m, i) => {
      const g = easeOut(span(t, this.hitAt + i * 0.03, this.hitAt + 0.25 + i * 0.03));
      m.scale.set(g, g * 1.8, g);
      m.visible = !this.boom;
    });
    if (!this.boom && t >= 0.78 * this.duration) {
      this.boom = true;
      this.shards.emit(this.n(120), (q) => {
        q.x = this.T.x; q.y = rnd(0.1, 1); q.z = this.T.z; const a = rnd(0, TAU), s = rnd(1, 3.5);
        q.vx = Math.cos(a) * s; q.vz = Math.sin(a) * s; q.vy = rnd(0, 3); q.grav = 7; q.max = rnd(0.5, 0.9); q.size = 0.12; q.size1 = 0.04;
        setColor(q, this.c0, this.c1);
      });
      this.env.shake(0.08);
    }
  }
}

class LightningSlash extends Base {
  bolt: THREE.Line; arc: THREE.Mesh; sparks = this.particles(200); boom = false;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.25);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 10; i++) pts.push(this.T.clone().add(V(i < 10 ? rnd(-0.25, 0.25) : 0, 5 - i * 0.5 + 0.3, i < 10 ? rnd(-0.25, 0.25) : 0)));
    this.bolt = this.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.mat(new THREE.LineBasicMaterial({ color: this.c0, transparent: true }))));
    this.bolt.visible = false;
    this.arc = this.add(new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.03, 6, 32, Math.PI * 0.9), this.mat(glowMat(this.c1, 0))));
    this.arc.position.copy(this.T).setY(0.55);
    this.arc.lookAt(this.F.clone().setY(0.55));
    this.arc.rotateZ(-0.4);
  }
  step(t: number) {
    const strike = t > 0.15 * this.duration && t < 0.45 * this.duration;
    this.bolt.visible = strike && Math.floor(t * 30) % 2 === 0;
    const k = span(t, 0.05 * this.duration, this.hitAt), out = span(t, this.hitAt, 0.7 * this.duration);
    (this.arc.material as THREE.MeshBasicMaterial).opacity = k > 0 ? 1 - out : 0;
    this.arc.rotation.z += 0.25 * (1 - out);
    this.arc.scale.setScalar(0.5 + k * 0.6);
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.burst(this.sparks, this.T.clone().setY(0.5), 120, 5, this.c2, this.c0, 0.1, 4);
      this.flash(this.c0, this.T, 12);
      this.env.shake(0.15);
    }
  }
}

class SparkBurst extends Base {
  confetti = this.particles(300); boom = false;
  constructor(e: FxEnv, d: number) { super(e, d, d * 0.35); }
  step(t: number) {
    if (t < this.hitAt) this.confetti.emit(this.n(2), (p) => {
      p.x = this.F.x; p.y = 0.6; p.z = this.F.z;
      const v = this.T.clone().sub(this.F).multiplyScalar(1 / (this.hitAt * 0.9));
      p.vx = v.x + rnd(-0.3, 0.3); p.vy = rnd(-0.3, 0.3); p.vz = v.z + rnd(-0.3, 0.3);
      p.max = this.hitAt; p.size = 0.1; p.size1 = 0.05; setColor(p, this.c2, this.c1);
    });
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      const cols = [this.c0, this.c1, this.c2];
      this.confetti.emit(this.n(150), (p) => {
        p.x = this.T.x; p.y = 0.55; p.z = this.T.z; const a = rnd(0, TAU), b = rnd(0.2, 1.2), s = rnd(1, 3.5);
        p.vx = Math.cos(a) * s * Math.cos(b); p.vy = Math.sin(b) * s; p.vz = Math.sin(a) * s * Math.cos(b); p.grav = 3; p.drag = 1.5;
        p.max = rnd(0.6, 1.1); p.size = rnd(0.08, 0.16); p.size1 = 0.05;
        const c = cols[Math.floor(Math.random() * 3)]; setColor(p, c, c);
      });
    }
  }
}

// ═════════════ STICKMAN LEGENDS — cartoon fight style ═════════════
const comicCache = new Map<string, THREE.CanvasTexture>();
/** Comic-book impact bubble ("ตูม!", "ปัง!") as a texture. */
function comicTex(text: string, fill: string): THREE.CanvasTexture {
  const key = text + fill;
  let t = comicCache.get(key);
  if (t) return t;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2);
  const spikes = 12;
  g.beginPath();
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * TAU;
    const r = i % 2 === 0 ? 120 : 78 + (i % 4) * 6;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fillStyle = fill; g.fill();
  g.lineWidth = 8; g.strokeStyle = '#111'; g.stroke();
  g.font = `bold ${text.length > 4 ? 52 : 64}px Mitr, "Noto Sans Thai", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = '#111'; g.strokeText(text, 0, 6);
  g.fillStyle = '#fff'; g.fillText(text, 0, 6);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  comicCache.set(key, t);
  return t;
}

abstract class Cartoon extends Base {
  pops: { s: THREE.Sprite; t0: number; size: number; life: number }[] = [];
  chunks: { m: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3 }[] = [];
  private lastT = 0;
  /** Block-break debris: little pixel cubes that fly out, bounce and shrink. */
  cubes(at: THREE.Vector3, n: number, colors: string[], speed = 2.5) {
    const count = this.n(n);
    for (let i = 0; i < count; i++) {
      const size = rnd(0.05, 0.1);
      const m = this.add(block(size, size, size, colors[i % colors.length]));
      m.position.copy(at).add(V(rnd(-0.1, 0.1), rnd(0, 0.2), rnd(-0.1, 0.1)));
      const a = rnd(0, TAU);
      this.chunks.push({ m, v: V(Math.cos(a) * rnd(0.4, 1) * speed, rnd(1.2, 2.6) * (speed / 2.5), Math.sin(a) * rnd(0.4, 1) * speed), spin: V(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)) });
    }
  }
  comic(text: string, fill: string, at: THREE.Vector3, t0: number, size = 0.9, life = 0.6) {
    const sp = this.add(new THREE.Sprite(this.mat(new THREE.SpriteMaterial({ map: comicTex(text, fill), depthTest: false, transparent: true }))));
    sp.position.copy(at);
    sp.renderOrder = 10;
    sp.visible = false;
    this.pops.push({ s: sp, t0, size, life });
  }
  updatePops(t: number) {
    const dt = Math.max(0, Math.min(0.1, t - this.lastT));
    this.lastT = t;
    for (const c of this.chunks) {
      c.v.y -= 9 * dt;
      c.m.position.addScaledVector(c.v, dt);
      if (c.m.position.y < 0.04) { c.m.position.y = 0.04; c.v.y *= -0.35; c.v.x *= 0.6; c.v.z *= 0.6; }
      c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
      const fade = span(t, 0.8 * this.duration, this.duration);
      c.m.scale.setScalar(Math.max(0.001, 1 - fade));
    }
    for (const p of this.pops) {
      const k = (t - p.t0) / p.life;
      p.s.visible = k >= 0 && k <= 1;
      if (!p.s.visible) continue;
      const pop = k < 0.2 ? easeOut(k / 0.2) * 1.25 : 1.25 - 0.25 * Math.min(1, (k - 0.2) / 0.2);
      p.s.scale.setScalar(p.size * pop);
      (p.s.material as THREE.SpriteMaterial).opacity = k > 0.75 ? (1 - k) / 0.25 : 1;
      p.s.material.rotation = Math.sin(k * 6) * 0.08;
    }
  }
  /** white motion "speed lines" between two points */
  speedLines(from: THREE.Vector3, to: THREE.Vector3, n: number) {
    const dir = to.clone().sub(from);
    const len = dir.length();
    const lines: THREE.Mesh[] = [];
    for (let i = 0; i < n; i++) {
      const m = this.add(new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, len * rnd(0.3, 0.7)), this.mat(new THREE.MeshBasicMaterial({ color: i % 3 ? '#ffffff' : this.c0, transparent: true, opacity: 0 }))));
      const off = V(rnd(-0.35, 0.35), rnd(0.15, 1.0), rnd(-0.35, 0.35));
      m.position.copy(from).lerp(to, rnd(0.2, 0.8)).add(off);
      m.lookAt(m.position.clone().add(dir));
      lines.push(m);
    }
    return lines;
  }
}

class GroundPound extends Cartoon {
  marker: THREE.Mesh; cracks: THREE.Mesh[] = []; dust = this.particles(260, false); sparks = this.particles(150); boom = false;
  r1?: THREE.Mesh; r2?: THREE.Mesh;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.55);
    this.marker = this.add(new THREE.Mesh(new THREE.CircleGeometry(0.45, 32), this.mat(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0, depthWrite: false }))));
    this.marker.rotation.x = -Math.PI / 2; this.marker.position.copy(this.T).setY(0.02);
    const ink = this.mat(new THREE.MeshBasicMaterial({ color: '#111111' }));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + rnd(-0.2, 0.2);
      const g = new THREE.Group();
      let x = 0, z = 0;
      for (let j = 0; j < 3; j++) {
        const segLen = rnd(0.25, 0.4);
        const ang = a + rnd(-0.5, 0.5);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.01, segLen), ink);
        seg.position.set(x + Math.sin(ang) * segLen / 2, 0, z + Math.cos(ang) * segLen / 2);
        seg.rotation.y = ang;
        x += Math.sin(ang) * segLen; z += Math.cos(ang) * segLen;
        g.add(seg);
      }
      g.position.copy(this.T).setY(0.025);
      g.scale.setScalar(0.001);
      this.cracks.push(this.add(g as unknown as THREE.Mesh));
    }
    this.comic('ตูม!', '#ff8a1a', this.T.clone().add(V(0, 1.2, 0)), this.hitAt, 1.2, 0.7);
  }
  step(t: number) {
    (this.marker.material as THREE.MeshBasicMaterial).opacity = 0.35 * span(t, 0, this.hitAt) * (1 - span(t, this.hitAt, this.hitAt + 0.2));
    this.marker.scale.setScalar(0.4 + 0.6 * span(t, 0, this.hitAt));
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.r1 = this.ring(this.c0, 0.5, 0.18); this.r1.position.copy(this.T).setY(0.05);
      this.r2 = this.ring(this.c2, 0.35, 0.06); this.r2.position.copy(this.T).setY(0.06);
      this.dust.emit(this.n(80), (p) => {
        const a = rnd(0, TAU), sp = rnd(1.5, 3.5);
        p.x = this.T.x; p.y = 0.1; p.z = this.T.z; p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = rnd(1, 3); p.grav = 7; p.drag = 1;
        p.max = rnd(0.5, 0.9); p.size = rnd(0.12, 0.22); p.size1 = 0.05; setColor(p, new THREE.Color('#8a6a4a'), new THREE.Color('#d8c8a8'));
      });
      this.burst(this.sparks, this.T.clone().setY(0.3), 60, 3, this.c1, this.c0, 0.15);
      this.cubes(this.T.clone().setY(0.1), 22, ['#7a5a3a', '#5e9e3a', '#9a7a5a', '#6b6b6b'], 3);
      this.env.shake(0.4);
    }
    const q = span(t, this.hitAt, this.hitAt + 0.5);
    if (this.r1 && this.r2) {
      this.r1.scale.setScalar(1 + q * 5); (this.r1.material as THREE.MeshBasicMaterial).opacity = 1 - q;
      this.r2.scale.setScalar(1 + q * 8); (this.r2.material as THREE.MeshBasicMaterial).opacity = 1 - q;
    }
    const grow = easeOut(span(t, this.hitAt, this.hitAt + 0.15)), fade = span(t, 0.8 * this.duration, this.duration);
    this.cracks.forEach((c) => c.scale.setScalar(Math.max(0.001, grow * (1 - fade))));
    this.updatePops(t);
  }
}

class ScepterBeam extends Cartoon {
  hitDone = false;
  orb: THREE.Mesh; beam: THREE.Mesh; zig: THREE.Line; sparkle = this.particles(300); tip: THREE.Vector3;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.45);
    const side = V(-this.dir.z, 0, this.dir.x);
    this.tip = this.F.clone().add(V(0, 1.05, 0)).addScaledVector(side, -0.2).addScaledVector(this.dir, 0.15);
    this.orb = this.add(new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), this.mat(glowMat(this.c0, 1))));
    this.orb.position.copy(this.tip);
    this.orb.scale.setScalar(0.01);
    const end = this.T.clone().setY(0.55);
    const len = end.distanceTo(this.tip);
    const g = new THREE.CylinderGeometry(0.12, 0.12, len, 16, 1, true);
    g.rotateX(Math.PI / 2);
    this.beam = this.add(new THREE.Mesh(g, this.mat(glowMat(this.c0, 0))));
    this.beam.position.copy(this.tip).lerp(end, 0.5);
    this.beam.lookAt(end);
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const p = this.tip.clone().lerp(end, i / 14);
      if (i > 0 && i < 14) p.add(V(rnd(-0.12, 0.12), rnd(-0.12, 0.12), rnd(-0.12, 0.12)));
      pts.push(p);
    }
    this.zig = this.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.mat(new THREE.LineBasicMaterial({ color: this.c2, transparent: true, opacity: 0 }))));
    this.comic('เปรี้ยง!', '#ffcc00', end.clone().add(V(0, 0.75, 0)), this.hitAt + 0.05, 1.1, 0.6);
  }
  step(t: number) {
    const charge = easeOut(span(t, 0, this.hitAt));
    const on = span(t, this.hitAt - 0.05, this.hitAt) * (1 - span(t, 0.75 * this.duration, 0.9 * this.duration));
    this.orb.scale.setScalar(Math.max(0.01, charge * (1 + Math.sin(t * 40) * 0.1) * (1 - span(t, 0.8 * this.duration, this.duration))));
    if (t < this.hitAt) this.sparkle.emit(this.n(5), (p) => {
      const a = rnd(0, TAU), b = rnd(-1, 1);
      p.x = this.tip.x + Math.cos(a) * 0.6; p.y = this.tip.y + b * 0.5; p.z = this.tip.z + Math.sin(a) * 0.6;
      p.vx = (this.tip.x - p.x) * 2.5; p.vy = (this.tip.y - p.y) * 2.5; p.vz = (this.tip.z - p.z) * 2.5;
      p.max = 0.4; p.size = 0.1; p.size1 = 0.02; setColor(p, this.c1, this.c0);
    });
    (this.beam.material as THREE.MeshBasicMaterial).opacity = on * 0.85;
    this.beam.scale.set(0.6 + Math.sin(t * 50) * 0.15 + on * 0.4, 0.6 + Math.sin(t * 50) * 0.15 + on * 0.4, 1);
    (this.zig.material as THREE.LineBasicMaterial).opacity = on > 0 && Math.floor(t * 24) % 2 === 0 ? 1 : 0;
    if (on > 0.3) this.sparkle.emit(this.n(6), (p) => {
      const q = Math.random();
      p.x = this.tip.x + (this.T.x - this.tip.x) * q; p.y = this.tip.y + (0.55 - this.tip.y) * q; p.z = this.tip.z + (this.T.z - this.tip.z) * q;
      p.vx = rnd(-0.5, 0.5); p.vy = rnd(0, 1); p.vz = rnd(-0.5, 0.5); p.max = 0.5; p.size = 0.12; p.size1 = 0;
      setColor(p, Math.random() < 0.5 ? this.c1 : this.c2, this.c0);
    });
    if (!this.hitDone && t >= this.hitAt) { this.hitDone = true; this.env.shake(0.12); this.cubes(this.T.clone().setY(0.5), 14, ['#ffcc00', '#fff6a8', '#ff4fa0']); }
    this.updatePops(t);
  }
}

class BrickDrop extends Cartoon {
  bricks: { m: THREE.Mesh; at: number; y: number }[] = []; dust = this.particles(200, false); landed = new Set<number>();
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.62);
    const mat = this.mat(new THREE.MeshToonMaterial({ color: this.c0 }));
    const edge = this.mat(new THREE.MeshBasicMaterial({ color: '#111111', side: THREE.BackSide }));
    const layout: [number, number, number][] = [[-0.16, 0, 0], [0.16, 0, 0], [0, 1, 0.3], [-0.16, 2, 0], [0.16, 2, 0], [0, 3, -0.2]];
    layout.forEach(([x, row, rot], i) => {
      const m = this.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.2), mat));
      const ink = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.19, 0.23), edge);
      m.add(ink);
      m.rotation.y = rot;
      const y = 0.08 + row * 0.16;
      m.position.set(this.T.x + x, 4, this.T.z);
      this.bricks.push({ m, at: (0.12 + i * 0.09) * d, y });
    });
    this.comic('โครม!', '#2ecc40', this.T.clone().add(V(0, 1.3, 0)), this.hitAt, 1.15, 0.65);
  }
  step(t: number) {
    this.bricks.forEach((b, i) => {
      const k = easeIn(span(t, b.at - 0.22, b.at));
      b.m.position.y = 4 - (4 - b.y) * k;
      b.m.visible = t > b.at - 0.22;
      if (k >= 1 && !this.landed.has(i)) {
        this.landed.add(i);
        this.dust.emit(this.n(14), (p) => {
          const a = rnd(0, TAU);
          p.x = b.m.position.x; p.y = b.y; p.z = b.m.position.z; p.vx = Math.cos(a) * 1.2; p.vz = Math.sin(a) * 1.2; p.vy = 0.4; p.drag = 3;
          p.max = 0.5; p.size = 0.15; p.size1 = 0.3; setColor(p, this.c2, this.c2);
        });
        this.env.shake(i === this.bricks.length - 1 ? 0.25 : 0.06);
        if (i === this.bricks.length - 1) this.cubes(this.T.clone().setY(0.2), 16, ['#d2553a', '#a8402a', '#ffe9c0'], 2.2);
      }
      const out = span(t, 0.82 * this.duration, this.duration);
      if (out > 0) b.m.scale.setScalar(Math.max(0.001, 1 - out));
    });
    this.updatePops(t);
  }
}

class InkScribble extends Cartoon {
  tube: THREE.Mesh; red: THREE.Mesh; splat = this.particles(160, false); total: number; totalRed: number;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.3);
    const make = (n: number, r: number, h0: number, h1: number) => {
      const pts: THREE.Vector3[] = [];
      let a = rnd(0, TAU);
      for (let i = 0; i < n; i++) {
        a += rnd(0.6, 1.4);
        const y = h0 + (h1 - h0) * (i / n) + rnd(-0.08, 0.08);
        const rr = r * rnd(0.55, 1.05);
        pts.push(V(this.T.x + Math.cos(a) * rr, y, this.T.z + Math.sin(a) * rr));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 6, 0.022, 5, false);
    };
    const g = make(48, 0.38, 0.05, 1.15);
    this.tube = this.add(new THREE.Mesh(g, this.mat(new THREE.MeshBasicMaterial({ color: this.c0 }))));
    this.total = g.index!.count;
    g.setDrawRange(0, 0);
    const g2 = make(22, 0.42, 0.9, 0.2);
    this.red = this.add(new THREE.Mesh(g2, this.mat(new THREE.MeshBasicMaterial({ color: this.c1 }))));
    this.totalRed = g2.index!.count;
    g2.setDrawRange(0, 0);
    this.comic('ขีด ๆ!', '#ff3b3b', this.T.clone().add(V(0.4, 1.35, 0)), 0.25 * d, 0.9, 0.6);
  }
  erased = false;
  step(t: number) {
    const k = easeOut(span(t, 0.08 * this.duration, 0.6 * this.duration));
    const k2 = easeOut(span(t, 0.35 * this.duration, 0.7 * this.duration));
    this.tube.geometry.setDrawRange(0, Math.floor((this.total * k) / 3) * 3);
    this.red.geometry.setDrawRange(0, Math.floor((this.totalRed * k2) / 3) * 3);
    const out = span(t, 0.78 * this.duration, this.duration);
    if (!this.erased && out > 0) { this.erased = true; this.cubes(this.T.clone().setY(0.5), 14, ['#111111', '#ff3b3b', '#ffffff'], 2); }
    const sc = Math.max(0.001, 1 - out);
    for (const m of [this.tube, this.red]) { m.scale.set(1, sc, 1); m.position.y = (1 - sc) * 0.4; }
    if (t > 0.1 * this.duration && t < 0.7 * this.duration && Math.random() < 0.5) this.splat.emit(this.n(2), (p) => {
      const a = rnd(0, TAU);
      p.x = this.T.x + Math.cos(a) * 0.4; p.y = rnd(0.1, 1.1); p.z = this.T.z + Math.sin(a) * 0.4;
      p.vx = Math.cos(a) * 1.2; p.vy = rnd(-0.2, 0.6); p.vz = Math.sin(a) * 1.2; p.grav = 3;
      p.max = 0.5; p.size = rnd(0.06, 0.12); p.size1 = 0.03; setColor(p, Math.random() < 0.6 ? this.c0 : this.c1, this.c0);
    });
    this.updatePops(t);
  }
}

class ChargeDash extends Cartoon {
  lines: THREE.Mesh[]; dust = this.particles(220, false); stars = this.particles(150); boom = false; r?: THREE.Mesh;
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.4);
    this.lines = this.speedLines(this.F, this.T, 16);
    this.comic('ฟิ้ว~ ปัง!', '#2f80ff', this.T.clone().add(V(0, 1.25, 0)), this.hitAt, 1.15, 0.6);
  }
  step(t: number) {
    const on = span(t, 0.05 * this.duration, 0.2 * this.duration) * (1 - span(t, this.hitAt, 0.75 * this.duration));
    this.lines.forEach((l, i) => {
      (l.material as THREE.MeshBasicMaterial).opacity = on * (0.5 + 0.5 * Math.sin(t * 30 + i));
      l.translateZ(0.05);
    });
    if (t < this.hitAt) this.dust.emit(this.n(4), (p) => {
      p.x = this.F.x + rnd(-0.2, 0.2); p.y = 0.05; p.z = this.F.z + rnd(-0.2, 0.2);
      p.vx = -this.dir.x * rnd(0.5, 1.5); p.vz = -this.dir.z * rnd(0.5, 1.5); p.vy = rnd(0.2, 0.6); p.drag = 2;
      p.max = 0.6; p.size = 0.18; p.size1 = 0.35; setColor(p, new THREE.Color('#d8c8a8'), new THREE.Color('#f4efe4'));
    });
    if (!this.boom && t >= this.hitAt) {
      this.boom = true;
      this.r = this.ring(this.c1, 0.4, 0.1); this.r.position.copy(this.T).setY(0.05);
      this.burst(this.stars, this.T.clone().setY(0.55), 70, 3.5, this.c2, this.c1, 0.14);
      this.cubes(this.T.clone().setY(0.1), 16, ['#7a5a3a', '#9a7a5a', '#5e9e3a'], 2.6);
      this.env.shake(0.2);
    }
    if (this.r) { const q = span(t, this.hitAt, this.hitAt + 0.4); this.r.scale.setScalar(1 + q * 4); (this.r.material as THREE.MeshBasicMaterial).opacity = 1 - q; }
    this.updatePops(t);
  }
}

class StickCombo extends Cartoon {
  hits = [0.15, 0.27, 0.39, 0.51]; done = new Set<number>(); fx = this.particles(200);
  constructor(e: FxEnv, d: number) {
    super(e, d, d * 0.62);
    const words = ['ปึก!', 'ปั้ก!', 'ตุ้บ!', 'ปึก!'];
    this.hits.forEach((h, i) => this.comic(words[i], ['#ffffff', '#ffcc00', '#ffffff', '#ffcc00'][i],
      this.T.clone().add(V(rnd(-0.35, 0.35), rnd(0.55, 1.0), rnd(-0.35, 0.35))), h * d, 0.55, 0.3));
    this.comic('โป๊ก!!', '#ff3b3b', this.T.clone().add(V(0, 1.25, 0)), this.hitAt, 1.2, 0.6);
  }
  step(t: number) {
    [...this.hits, this.hitAt / this.duration].forEach((h, i) => {
      if (t >= h * this.duration && !this.done.has(i)) {
        this.done.add(i);
        const big = i === this.hits.length;
        this.burst(this.fx, this.T.clone().add(V(rnd(-0.2, 0.2), rnd(0.4, 0.8), rnd(-0.2, 0.2))), big ? 60 : 16, big ? 4 : 2.2, this.c0, this.c1, big ? 0.16 : 0.1);
        this.cubes(this.T.clone().setY(0.6), big ? 12 : 3, ['#ffffff', '#ffcc00', '#2a2a2a'], big ? 2.6 : 1.4);
        this.env.shake(big ? 0.2 : 0.05);
      }
    });
    this.updatePops(t);
  }
}

const KINDS: Record<CaptureKind, new (e: FxEnv, d: number) => Effect> = {
  fireBreath: FireBreath, flameRoseVortex: FlameRoseVortex, meteorSlam: MeteorSlam, abyssOrb: AbyssOrb, wyvernDive: WyvernDive, emberSpit: EmberSpit,
  freezeShatter: FreezeShatter, blizzardSpiral: BlizzardSpiral, glacierSpikes: GlacierSpikes, auroraBeam: AuroraBeam, iceLance: IceLance, snowPuff: SnowPuff,
  darkPortal: DarkPortal, shadowTendrils: ShadowTendrils, eclipseCrush: EclipseCrush, curseSigil: CurseSigil, phantomCross: PhantomCross, wispSwarm: WispSwarm,
  starfall: Starfall, runeBeam: RuneBeam, arcaneCage: ArcaneCage, crystallize: Crystallize, lightningSlash: LightningSlash, sparkBurst: SparkBurst,
  groundPound: GroundPound, scepterBeam: ScepterBeam, brickDrop: BrickDrop, inkScribble: InkScribble, chargeDash: ChargeDash, stickCombo: StickCombo,
};

export function createEffect(kind: CaptureKind, env: FxEnv, duration: number): Effect {
  return new KINDS[kind](env, duration);
}
