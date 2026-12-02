// The 3D battlefield: board, themes, camera, piece characters, move/capture choreography.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Chess } from 'chess.js';
import { SKIN_BY_ID, BOARD_THEMES, type Loadout, type Role, type VictimFate, type SkinDef } from '../../../shared/catalog.ts';
import { CharacterRig } from './characters/build.ts';
import { createEffect } from './effects/kinds.ts';
import { Particles, setColor, rnd, type FxEnv } from './effects/core.ts';
import type { Effect } from './effects/core.ts';
import { inked, toon, G } from './toon.ts';
import { type Settings, particleScale, animSpeed } from '../settings.ts';
import { SFX, playLayers } from '../audio/sfx.ts';

export type Side = 'w' | 'b';
export interface MoveAnim {
  from: string; to: string; color: Side; piece: string;
  captured?: string; capturedSquare?: string; promotion?: string;
  rookFrom?: string; rookTo?: string; check?: boolean;
  fx?: { attacker: string; victim?: string };
}
export interface Highlights { selected?: string | null; legal?: string[]; captures?: string[]; lastMove?: [string, string] | null; check?: string | null }

interface Piece { group: THREE.Group; rig: CharacterRig; pedestal: THREE.Group; color: Side; role: Role; skin: SkinDef }
interface Tween { t: number; d: number; fn: (k: number, dt: number) => void; resolve: () => void }

export function sqPos(sq: string, y = 0): THREE.Vector3 {
  const f = sq.charCodeAt(0) - 97, r = Number(sq[1]) - 1;
  return new THREE.Vector3(f - 3.5, y, 3.5 - r);
}
const FORWARD: Record<Side, number> = { w: Math.PI, b: 0 };

export class BoardScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  readonly controls: OrbitControls;
  /** sq = square under the pointer on the board plane; alt = square of a character hit by the pointer (if different). */
  onSquare: ((sq: string | null, alt: string | null) => void) | null = null;
  private pieces = new Map<string, Piece>();
  private loadouts: Record<Side, Loadout> | null = null;
  private tweens: Tween[] = [];
  private effects: { fx: Effect; t: number }[] = [];
  private debris: Particles;
  private ambient: Particles;
  private boardGroup = new THREE.Group();
  private hl = new THREE.Group();
  private checkRing: THREE.Mesh;
  private raf = 0;
  private last = performance.now();
  private lastFrame = 0;
  private shakeAmt = 0;
  private queue: Promise<void> = Promise.resolve();
  private themeId = 'classic';
  private orientation: Side = 'w';
  private sun: THREE.DirectionalLight;
  private ro: ResizeObserver;
  private down: { x: number; y: number } | null = null;
  private busyCount = 0;
  private glow = new THREE.Color();
  private disposed = false;

  constructor(private container: HTMLElement, private settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ antialias: settings.graphics !== 'low', powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.applyGraphics();
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = 'none';

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 19;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.25;
    this.controls.target.set(0, 0, 0);
    this.setOrientation('w', false);

    this.scene.add(new THREE.HemisphereLight('#fff6ee', '#4a3a66', 1.5));
    this.sun = new THREE.DirectionalLight('#fff2dd', 2.4);
    this.sun.position.set(5, 12, 6);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -7; sc.right = 7; sc.top = 7; sc.bottom = -7; sc.near = 1; sc.far = 40;
    this.sun.shadow.bias = -0.0008;
    this.scene.add(this.sun);
    const rim = new THREE.DirectionalLight('#9ab8ff', 0.8);
    rim.position.set(-6, 5, -8);
    this.scene.add(rim);

    this.scene.add(this.boardGroup, this.hl);
    this.checkRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.48, 40), new THREE.MeshBasicMaterial({ color: '#ff2a4a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.checkRing.rotation.x = -Math.PI / 2;
    this.checkRing.visible = false;
    this.scene.add(this.checkRing);
    this.debris = new Particles(this.scene, 600);
    this.ambient = new Particles(this.scene, 160);
    this.setTheme('classic');

    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointerup', (e) => {
      if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 8) this.pick(e);
      this.down = null;
    });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.resize();
    this.loop();
  }

  private applyGraphics() {
    const g = this.settings.graphics;
    this.renderer.setPixelRatio(g === 'low' ? 1 : Math.min(devicePixelRatio, g === 'medium' ? 1.5 : 2));
    this.renderer.shadowMap.enabled = g !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.sun) {
      this.sun.shadow.mapSize.set(g === 'high' ? 2048 : 1024, g === 'high' ? 2048 : 1024);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
  }

  updateSettings(s: Settings) {
    const gfx = s.graphics !== this.settings.graphics;
    this.settings = s;
    if (gfx) { this.applyGraphics(); this.resize(); }
  }

  private resize() {
    const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // keep the whole board in view on narrow (portrait) screens
    const a = w / h;
    this.camera.fov = a < 1 ? 50 : 38;
    this.camera.updateProjectionMatrix();
    // Pull the camera back on narrow screens so all eight files stay visible.
    if (this.controls?.enabled && this.controls.minDistance > 2) {
      const hfov = 2 * Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * a);
      const need = Math.max(13, 5.0 / Math.tan(hfov / 2));
      this.controls.maxDistance = Math.max(19, need + 4);
      const off = this.camera.position.clone().sub(this.controls.target);
      if (off.length() < need) { this.camera.position.copy(this.controls.target).add(off.setLength(need)); this.controls.update(); }
    }
  }

  // ───────────── board & theme ─────────────
  setTheme(id: string) {
    const th = BOARD_THEMES[id] ?? BOARD_THEMES.classic;
    this.themeId = BOARD_THEMES[id] ? id : 'classic';
    this.glow.set(th.glow);
    this.boardGroup.clear();
    for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
      const light = (f + r) % 2 === 1;
      const tile = new THREE.Mesh(G.box(1, 0.16, 1), toon(light ? th.light : th.dark));
      tile.position.set(f - 3.5, -0.08, 3.5 - r);
      tile.receiveShadow = true;
      this.boardGroup.add(tile);
    }
    const frame = inked(G.box(8.9, 0.3, 8.9), th.frame, { outline: 0, noShadow: true });
    frame.position.y = -0.2; frame.receiveShadow = true;
    this.boardGroup.add(frame);
    const trim = new THREE.Mesh(G.box(8.35, 0.05, 8.35), toon(th.glow, { emissive: th.glow, emissiveIntensity: 0.6 }));
    trim.position.y = -0.09;
    this.boardGroup.add(trim);
    const base = inked(G.cyl(7.2, 6.2, 1.2, 8), th.frame, { outline: 0, noShadow: true });
    base.position.y = -0.95; base.rotation.y = Math.PI / 8;
    this.boardGroup.add(base);
    // coordinates
    for (let i = 0; i < 8; i++) {
      for (const [txt, x, z] of [[String.fromCharCode(97 + i), i - 3.5, 4.22], [String(i + 1), -4.22, 3.5 - i]] as [string, number, number][]) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: labelTex(txt, th.glow), transparent: true, depthWrite: false }));
        m.rotation.x = -Math.PI / 2; m.position.set(x, -0.04, z);
        this.boardGroup.add(m);
      }
    }
    this.scene.background = skyTexture(th.frame, th.glow);
    this.scene.fog = new THREE.Fog(new THREE.Color(th.frame).lerp(new THREE.Color('#000000'), 0.2), 22, 60);
  }

  setOrientation(side: Side, animate = true) {
    this.orientation = side;
    const pos = new THREE.Vector3(0, 9.2, side === 'w' ? 9.2 : -9.2);
    if (!animate || this.settings.reducedMotion) { this.camera.position.copy(pos); this.controls.update(); return; }
    const start = this.camera.position.clone();
    void this.tween(1.0, (k) => {
      const e = k * k * (3 - 2 * k);
      const a = Math.atan2(start.x, start.z) + (Math.atan2(pos.x, pos.z) - Math.atan2(start.x, start.z)) * e;
      const r = Math.hypot(start.x, start.z);
      this.camera.position.set(Math.sin(a) * r, start.y + (pos.y - start.y) * e, Math.cos(a) * r);
    }, false);
  }

  // ───────────── pieces ─────────────
  load(fen: string, loadouts: Record<Side, Loadout>) {
    const list: { sq: string; color: Side; role: Role }[] = [];
    for (const row of new Chess(fen).board()) for (const c of row) if (c) list.push({ sq: c.square, color: c.color as Side, role: c.type as Role });
    this.loadPieces(list, loadouts);
  }

  /** Place an arbitrary set of pieces (used by the shop preview). */
  loadPieces(list: { sq: string; color: Side; role: Role }[], loadouts: Record<Side, Loadout>) {
    this.loadouts = loadouts;
    for (const p of this.pieces.values()) this.removePiece(p);
    this.pieces.clear();
    for (const c of list) this.pieces.set(c.sq, this.makePiece(c.color, c.role, c.sq));
  }

  /** Close-up camera on one square (shop preview). */
  focusOn(sq: string, dist = 3.2) {
    const p = sqPos(sq);
    // aim between the piece and the square in front of it (where preview captures happen)
    this.controls.target.set(p.x, 0.5, p.z - 1.0);
    this.controls.minDistance = 1.6;
    // 3/4 front-right view of a white piece (white characters face -z)
    this.camera.position.set(p.x + dist * 0.55, 2.3, p.z - 1.0 - dist * 1.05);
    this.controls.update();
  }

  /** Rebuild only if the visible pieces disagree with the FEN (safety net after reconnects). */
  sync(fen: string) {
    if (!this.loadouts) return;
    const chess = new Chess(fen);
    let ok = true;
    let count = 0;
    for (const row of chess.board()) for (const c of row) {
      if (!c) continue;
      count++;
      const p = this.pieces.get(c.square);
      if (!p || p.color !== c.color || p.role !== c.type) ok = false;
    }
    if (!ok || count !== this.pieces.size) this.load(fen, this.loadouts);
  }

  private makePiece(color: Side, role: Role, sq: string): Piece {
    const skin = SKIN_BY_ID[this.loadouts![color][role]] ?? SKIN_BY_ID[`arcane_${role}`];
    const rig = new CharacterRig(skin);
    const group = new THREE.Group();
    const pedestal = new THREE.Group();
    const plate = inked(G.cyl(0.36, 0.4, 0.08, 28), color === 'w' ? '#f4ecd8' : '#2a2232', { outline: 0.015 });
    plate.position.y = 0.04;
    plate.receiveShadow = true;
    const rimC = color === 'w' ? '#e8b64a' : '#d63a5a';
    const rim = new THREE.Mesh(G.torus(0.37, 0.025, 32), toon(rimC, { emissive: rimC, emissiveIntensity: 0.7 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.08;
    pedestal.add(plate, rim);
    rig.root.position.y = 0.08;
    group.add(pedestal, rig.root);
    group.position.copy(sqPos(sq));
    rig.root.rotation.y = FORWARD[color];
    this.scene.add(group);
    return { group, rig, pedestal, color, role, skin };
  }

  private removePiece(p: Piece) {
    p.group.removeFromParent();
    p.rig.dispose();
  }

  setHighlights(h: Highlights) {
    this.hl.clear();
    const add = (sq: string, kind: 'sel' | 'dot' | 'cap' | 'last') => {
      let m: THREE.Mesh;
      if (kind === 'dot') m = new THREE.Mesh(G.cyl(0.11, 0.11, 0.02, 20), new THREE.MeshBasicMaterial({ color: this.glow, transparent: true, opacity: 0.85 }));
      else if (kind === 'cap') { m = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.48, 32), new THREE.MeshBasicMaterial({ color: '#ff5a6a', transparent: true, opacity: 0.9, depthWrite: false })); m.rotation.x = -Math.PI / 2; }
      else { m = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshBasicMaterial({ color: kind === 'sel' ? this.glow : '#ffe27a', transparent: true, opacity: kind === 'sel' ? 0.55 : 0.3, depthWrite: false })); m.rotation.x = -Math.PI / 2; }
      m.position.copy(sqPos(sq, 0.012 + (kind === 'dot' ? 0.01 : 0)));
      m.userData.kind = kind;
      this.hl.add(m);
    };
    if (h.lastMove) { add(h.lastMove[0], 'last'); add(h.lastMove[1], 'last'); }
    if (h.selected) add(h.selected, 'sel');
    h.legal?.forEach((s) => add(s, 'dot'));
    h.captures?.forEach((s) => add(s, 'cap'));
    if (h.check) { this.checkRing.visible = true; this.checkRing.position.copy(sqPos(h.check, 0.02)); }
    else this.checkRing.visible = false;
  }

  private pick(e: PointerEvent) {
    if (!this.onSquare) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    let alt: string | null = null;
    const hits = ray.intersectObjects([...this.pieces.values()].map((p) => p.rig.hitbox), false);
    if (hits.length) for (const [sq, p] of this.pieces) if (p.rig.hitbox === hits[0].object) alt = sq;
    let sq: string | null = null;
    const pt = new THREE.Vector3();
    if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), pt)) {
      const f = Math.floor(pt.x + 4), rr = Math.floor(4 - pt.z);
      if (f >= 0 && f < 8 && rr >= 0 && rr < 8) sq = String.fromCharCode(97 + f) + (rr + 1);
    }
    if (sq || alt) this.onSquare(sq, alt === sq ? null : alt);
  }

  get animating() { return this.busyCount > 0; }

  // ───────────── animation primitives ─────────────
  private tween(d: number, fn: (k: number, dt: number) => void, scaled = true): Promise<void> {
    const dur = scaled ? d / animSpeed(this.settings) : d;
    return new Promise((resolve) => this.tweens.push({ t: 0, d: Math.max(0.001, dur), fn, resolve }));
  }

  private async turnTo(p: Piece, yaw: number) {
    const start = p.rig.root.rotation.y;
    let diff = yaw - start;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(diff) < 0.05) return;
    await this.tween(0.12 + Math.abs(diff) * 0.08, (k) => { p.rig.root.rotation.y = start + diff * k; });
  }

  private yawTo(from: THREE.Vector3, to: THREE.Vector3) { return Math.atan2(to.x - from.x, to.z - from.z); }

  private async walk(p: Piece, to: THREE.Vector3, hop: boolean) {
    const from = p.group.position.clone();
    const dist = from.distanceTo(to);
    if (dist < 0.01) return;
    p.rig.setMode('walk');
    let stepT = 0;
    const d = hop ? 0.55 + dist * 0.08 : Math.max(0.28, dist * 0.3);
    await this.tween(d, (k, dt) => {
      const e = hop ? k : k * k * (3 - 2 * k);
      p.group.position.lerpVectors(from, to, e);
      if (hop) p.group.position.y = Math.sin(k * Math.PI) * 0.9;
      stepT += dt;
      if (!hop && stepT > 0.22) { stepT = 0; SFX.step(); }
    });
    p.group.position.copy(to);
    p.rig.setMode('idle');
  }

  private async land(p: Piece) {
    SFX.land();
    const pos = p.group.position.clone();
    this.debris.emit(Math.round(14 * particleScale(this.settings)), (q) => {
      const a = rnd(0, Math.PI * 2);
      q.x = pos.x + Math.cos(a) * 0.3; q.y = 0.05; q.z = pos.z + Math.sin(a) * 0.3;
      q.vx = Math.cos(a) * 0.8; q.vz = Math.sin(a) * 0.8; q.vy = 0.3; q.drag = 3; q.max = 0.4; q.size = 0.12; q.size1 = 0.2;
      setColor(q, this.glow, this.glow);
    });
    await this.tween(0.16, (k) => {
      const s = 1 - Math.sin(k * Math.PI) * 0.12;
      p.rig.root.scale.set(2 - s, s, 2 - s);
    });
    p.rig.root.scale.set(1, 1, 1);
  }

  /** Queue a server-confirmed move for animation. Resolves when finished. */
  playMove(ev: MoveAnim): Promise<void> {
    this.busyCount++;
    this.queue = this.queue.then(() => this.animateMove(ev)).catch((e) => console.error(e)).finally(() => { this.busyCount--; });
    return this.queue;
  }

  private async animateMove(ev: MoveAnim) {
    const p = this.pieces.get(ev.from);
    if (!p || this.disposed) return;
    const victimSq = ev.captured ? (ev.capturedSquare ?? ev.to) : null;
    const victim = victimSq ? this.pieces.get(victimSq) : undefined;
    this.pieces.delete(ev.from);
    if (victimSq) this.pieces.delete(victimSq);
    this.pieces.set(ev.to, p);
    const to = sqPos(ev.to);
    const from = p.group.position.clone();
    const hop = ev.piece === 'n';

    const jobs: Promise<void>[] = [];
    if (ev.rookFrom && ev.rookTo) {
      const rook = this.pieces.get(ev.rookFrom);
      if (rook) {
        this.pieces.delete(ev.rookFrom);
        this.pieces.set(ev.rookTo, rook);
        const rt = sqPos(ev.rookTo);
        jobs.push((async () => {
          await this.turnTo(rook, this.yawTo(rook.group.position, rt));
          await this.walk(rook, rt, true);
          await this.land(rook);
          await this.turnTo(rook, FORWARD[rook.color]);
        })());
      }
    }

    jobs.push((async () => {
      await this.turnTo(p, this.yawTo(from, to));
      if (victim) {
        const dist = from.distanceTo(to);
        const approach = from.clone().lerp(to, Math.max(0, 1 - 0.85 / Math.max(dist, 0.01)));
        if (!hop) await this.walk(p, approach, false);
        await this.captureSequence(p, victim);
        await this.walk(p, to, hop);
      } else {
        await this.walk(p, to, hop);
      }
      await this.land(p);
      if (ev.promotion) await this.promote(ev.to, ev.color, ev.promotion as Role);
      const piece = this.pieces.get(ev.to)!;
      await this.turnTo(piece, FORWARD[piece.color]);
    })());
    await Promise.all(jobs);

    if (ev.check) {
      const king = [...this.pieces.values()].find((x) => x.role === 'k' && x.color !== ev.color);
      if (king) {
        SFX.check();
        king.rig.setMode('alarmed');
        setTimeout(() => { if (king.rig.mode === 'alarmed') king.rig.setMode('idle'); }, 1400);
      }
    }
  }

  private async captureSequence(att: Piece, vic: Piece) {
    const skin = att.skin;
    const cfg = skin.capture;
    const caster = att.role === 'k' || att.role === 'q' || att.role === 'b';
    att.rig.setMode(caster ? 'cast' : 'attack');
    vic.rig.expression = 'surprised';
    await this.turnTo(vic, this.yawTo(vic.group.position, att.group.position));
    playLayers(skin.sound, animSpeed(this.settings));
    const sp = animSpeed(this.settings);
    const env: FxEnv = {
      scene: this.scene, from: att.group.position.clone(), to: vic.group.position.clone(),
      colors: cfg.colors.map((c) => new THREE.Color(c)) as FxEnv['colors'],
      intensity: cfg.intensity, particleScale: particleScale(this.settings),
      shake: (a) => { if (!this.settings.reducedMotion) this.shakeAmt = Math.max(this.shakeAmt, a); },
    };
    const fx = createEffect(cfg.kind, env, cfg.duration);
    const cine = this.settings.cinematicCamera && !this.settings.reducedMotion ? this.cinematic(env.to, cfg.duration / sp) : null;
    let fateStarted = false;
    const fateLen = Math.max(0.3, fx.duration - fx.hitAt);
    await this.tween(fx.duration, (_k, dt) => {
      const t = _k * fx.duration;
      fx.update(t, dt * sp);
      if (t >= fx.hitAt) {
        if (!fateStarted) { fateStarted = true; this.beginFate(vic, cfg.victim, skin); }
        this.fate(vic, cfg.victim, Math.min(1, (t - fx.hitAt) / fateLen), att);
      }
    });
    fx.dispose();
    this.removePiece(vic);
    att.rig.setMode('idle');
    await cine;
  }

  private beginFate(v: Piece, fate: VictimFate, by: SkinDef) {
    const swap = (mat: THREE.Material) => v.rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.name !== 'outline' && m !== v.rig.hitbox) m.material = mat;
    });
    v.rig.timeScale = 0.3;
    if (fate === 'freeze') swap(toon('#cfefff', { emissive: '#57b7ff', emissiveIntensity: 0.35 }));
    if (fate === 'crystal') swap(toon(by.capture.colors[0], { emissive: by.capture.colors[1], emissiveIntensity: 0.5, opacity: 0.8 }));
    if (fate === 'burn') swap(toon('#3a2222', { emissive: by.capture.colors[0], emissiveIntensity: 0.25 }));
    if (fate === 'shatter' || fate === 'crystal' || fate === 'freeze') v.rig.timeScale = 0;
  }

  private fate(v: Piece, fate: VictimFate, k: number, att: Piece) {
    const r = v.rig.root, g = v.group;
    const fade = Math.max(0.001, 1 - k);
    switch (fate) {
      case 'burn': r.scale.setScalar(Math.max(0.001, 1 - k * k)); r.position.y = 0.08 - k * 0.2; break;
      case 'freeze': if (k > 0.6) { r.scale.setScalar(Math.max(0.001, 1 - (k - 0.6) / 0.4)); } break;
      case 'sink': r.position.y = 0.08 - k * 1.3; r.rotation.y += 0.15; g.children[0].scale.setScalar(fade); break;
      case 'lift': r.position.y = 0.08 + k * 1.6; r.rotation.y += 0.2 * k; r.scale.setScalar(Math.max(0.001, 1 - k * k)); break;
      case 'shatter': case 'crystal':
        if (k > 0.5 && r.visible) {
          r.visible = false;
          const c = new THREE.Color(v.skin.model.outfit), c2 = new THREE.Color(v.skin.model.accent);
          const pos = g.position.clone();
          this.debris.emit(Math.round(70 * particleScale(this.settings)), (q) => {
            const a = rnd(0, Math.PI * 2), s = rnd(1, 3);
            q.x = pos.x; q.y = rnd(0.2, 1); q.z = pos.z; q.vx = Math.cos(a) * s; q.vz = Math.sin(a) * s; q.vy = rnd(0.5, 3);
            q.grav = 8; q.max = rnd(0.4, 0.8); q.size = 0.12; q.size1 = 0.05; setColor(q, c, c2);
          });
        }
        break;
      case 'knockback': {
        const dir = g.position.clone().sub(att.group.position).setY(0).normalize();
        r.position.set(dir.x * k * 2.5, 0.08 + Math.sin(k * Math.PI) * 1.2, dir.z * k * 2.5);
        r.rotation.x = k * 6; r.scale.setScalar(Math.max(0.001, 1 - k * 0.8));
        break;
      }
      case 'dissolve': r.scale.set(fade, fade * (1 + Math.sin(k * 40) * 0.05), fade); r.visible = Math.floor(k * 25) % 2 === 0 || k < 0.3; break;
      case 'crush': r.scale.set(1 + k * 0.4, Math.max(0.02, 1 - k * 1.2), 1 + k * 0.4); if (k > 0.85) r.visible = false; break;
    }
    if (k > 0.7) g.children[0].scale.setScalar(Math.max(0.001, (1 - k) / 0.3));
  }

  private async cinematic(focus: THREE.Vector3, d: number) {
    const t0 = this.controls.target.clone(), c0 = this.camera.position.clone();
    const t1 = t0.clone().lerp(focus, 0.45);
    const c1 = c0.clone().lerp(focus.clone().add(new THREE.Vector3(0, 4.5, 0).add(c0.clone().sub(t0).setY(0).normalize().multiplyScalar(5))), 0.3);
    this.controls.enabled = false;
    await this.tween(Math.min(0.5, d * 0.25), (k) => { const e = k * k * (3 - 2 * k); this.controls.target.lerpVectors(t0, t1, e); this.camera.position.lerpVectors(c0, c1, e); }, false);
    await this.tween(Math.max(0.2, d * 0.55), () => {}, false);
    await this.tween(0.5, (k) => { const e = k * k * (3 - 2 * k); this.controls.target.lerpVectors(t1, t0, e); this.camera.position.lerpVectors(c1, c0, e); }, false);
    this.controls.enabled = true;
  }

  private async promote(sq: string, color: Side, role: Role) {
    const old = this.pieces.get(sq);
    if (!old) return;
    SFX.promote();
    const pos = old.group.position.clone();
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 4, 24, 1, true), new THREE.MeshBasicMaterial({ color: this.glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    pillar.position.copy(pos).setY(2);
    this.scene.add(pillar);
    await this.tween(0.4, (k) => { (pillar.material as THREE.MeshBasicMaterial).opacity = k * 0.7; old.rig.root.scale.setScalar(Math.max(0.001, 1 - k)); });
    this.removePiece(old);
    const np = this.makePiece(color, role, sq);
    np.rig.root.rotation.y = old.rig.root.rotation.y;
    this.pieces.set(sq, np);
    np.rig.root.scale.setScalar(0.001);
    await this.tween(0.5, (k) => { (pillar.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.7; np.rig.root.scale.setScalar(Math.max(0.001, k)); });
    pillar.removeFromParent(); pillar.geometry.dispose(); (pillar.material as THREE.Material).dispose();
    np.rig.root.scale.setScalar(1);
  }

  /** End-of-game poses. matedKing: square of the checkmated king. */
  async celebrate(winner: Side | null, matedKing?: string | null) {
    await this.queue;
    for (const p of this.pieces.values()) {
      p.rig.setMode(winner === null ? 'idle' : p.color === winner ? 'victory' : 'defeat');
    }
    if (matedKing) {
      SFX.checkmate();
      const k = this.pieces.get(matedKing);
      if (k) {
        const focus = k.group.position.clone();
        const cine = this.settings.cinematicCamera && !this.settings.reducedMotion ? this.cinematic(focus, 2.2) : Promise.resolve();
        await this.tween(1.2, (q) => { k.rig.root.rotation.z = q * 1.35; k.rig.root.position.y = 0.08 + Math.sin(q * Math.PI) * 0.15; });
        await cine;
      }
    }
    // Complete-set bonus: the winning king performs its signature effect as a victory flourish.
    if (winner && this.loadouts) {
      const lo = this.loadouts[winner];
      const col = SKIN_BY_ID[lo.k]?.collectionId;
      const full = !!col && (Object.values(lo) as string[]).every((id) => SKIN_BY_ID[id]?.collectionId === col);
      const king = [...this.pieces.values()].find((p) => p.role === 'k' && p.color === winner);
      if (full && king && !this.settings.reducedMotion) {
        const cfg = king.skin.capture;
        const pos = king.group.position.clone();
        const fx = createEffect(cfg.kind, {
          scene: this.scene, from: pos, to: pos.clone().add(new THREE.Vector3(0, 0, winner === 'w' ? -0.01 : 0.01)),
          colors: cfg.colors.map((c) => new THREE.Color(c)) as FxEnv['colors'], intensity: 0.6, particleScale: particleScale(this.settings), shake: () => {},
        }, cfg.duration);
        this.effects.push({ fx, t: 0 });
      }
    }
  }

  // ───────────── loop ─────────────
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const limit = this.settings.fpsLimit;
    if (limit && now - this.lastFrame < 1000 / limit - 1) return;
    this.lastFrame = now;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;

    for (const tw of [...this.tweens]) {
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.d);
      tw.fn(k, dt);
      if (k >= 1) { this.tweens.splice(this.tweens.indexOf(tw), 1); tw.resolve(); }
    }
    for (const e of [...this.effects]) {
      e.t += dt;
      e.fx.update(e.t, dt);
      if (e.t > e.fx.duration + 0.5) { e.fx.dispose(); this.effects.splice(this.effects.indexOf(e), 1); }
    }
    for (const p of this.pieces.values()) p.rig.update(dt);
    this.debris.update(dt);
    if (!this.settings.reducedMotion) this.ambient.emit(Math.random() < 0.3 * particleScale(this.settings) ? 1 : 0, (q) => {
      q.x = rnd(-6, 6); q.y = rnd(-0.5, 0.5); q.z = rnd(-6, 6); q.vy = rnd(0.15, 0.35); q.vx = rnd(-0.05, 0.05);
      q.max = rnd(4, 7); q.size = rnd(0.05, 0.1); q.size1 = 0; setColor(q, this.glow, this.glow);
    });
    this.ambient.update(dt);
    if (this.checkRing.visible) {
      const s = 1 + Math.sin(now / 160) * 0.08;
      this.checkRing.scale.setScalar(s);
      (this.checkRing.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(now / 160) * 0.3;
    }
    for (const m of this.hl.children) if (m.userData.kind === 'cap' || m.userData.kind === 'sel') (m as THREE.Mesh).scale.setScalar(1 + Math.sin(now / 200) * 0.04);

    if (this.controls.enabled) this.controls.update();
    let off: THREE.Vector3 | null = null;
    if (this.shakeAmt > 0.001) {
      off = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(this.shakeAmt);
      this.camera.position.add(off);
      this.shakeAmt *= Math.pow(0.02, dt);
    }
    this.renderer.render(this.scene, this.camera);
    if (off) this.camera.position.sub(off);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.controls.dispose();
    for (const p of this.pieces.values()) this.removePiece(p);
    this.effects.forEach((e) => e.fx.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.tweens.forEach((t) => t.resolve());
  }

  /** Screen-space position of a square (used by automated UI tests). */
  screenOf(sq: string): { x: number; y: number } {
    const v = sqPos(sq, 0.05).project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  get theme() { return this.themeId; }
  get side() { return this.orientation; }
}

const labelCache = new Map<string, THREE.CanvasTexture>();
function labelTex(txt: string, color: string) {
  const key = txt + color;
  let t = labelCache.get(key);
  if (!t) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = color; g.font = 'bold 44px Mitr, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, 32, 34);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    labelCache.set(key, t);
  }
  return t;
}

function skyTexture(base: string, glow: string) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 0, 256);
  const b = new THREE.Color(base);
  grd.addColorStop(0, '#' + b.clone().lerp(new THREE.Color('#05030c'), 0.5).getHexString());
  grd.addColorStop(0.55, '#' + b.clone().lerp(new THREE.Color(glow), 0.25).getHexString());
  grd.addColorStop(1, '#' + b.clone().lerp(new THREE.Color('#000000'), 0.4).getHexString());
  g.fillStyle = grd; g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
