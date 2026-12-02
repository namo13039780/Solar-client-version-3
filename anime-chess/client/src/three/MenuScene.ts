// Animated main-menu backdrop: heroes from each collection on a floating stage.
import * as THREE from 'three';
import { SKIN_BY_ID } from '../../../shared/catalog.ts';
import { CharacterRig } from './characters/build.ts';
import { Particles, setColor, rnd } from './effects/core.ts';
import { inked, G } from './toon.ts';
import type { Settings } from '../settings.ts';

const HEROES = ['shadow_k', 'frost_q', 'dragon_k', 'dragon_q', 'arcane_n'];

export class MenuScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  private rigs: CharacterRig[] = [];
  private motes: Particles;
  private raf = 0;
  private last = performance.now();
  private ro: ResizeObserver;
  private stage = new THREE.Group();

  constructor(private el: HTMLElement, private settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ antialias: settings.graphics !== 'low', alpha: true });
    this.renderer.setPixelRatio(settings.graphics === 'high' ? Math.min(devicePixelRatio, 2) : 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(this.renderer.domElement);
    this.scene.add(new THREE.HemisphereLight('#ffeedd', '#4a3a7a', 1.6));
    const key = new THREE.DirectionalLight('#ffd9b0', 2.2); key.position.set(3, 5, 6); this.scene.add(key);
    const rim = new THREE.DirectionalLight('#8a7aff', 1.6); rim.position.set(-4, 3, -5); this.scene.add(rim);
    const disc = inked(G.cyl(2.6, 2.2, 0.35, 48), '#2a2350', { outline: 0.03 });
    disc.position.y = -0.18;
    const glow = new THREE.Mesh(G.torus(2.62, 0.04, 64), new THREE.MeshBasicMaterial({ color: '#f5c04a' }));
    glow.rotation.x = Math.PI / 2;
    this.stage.add(disc, glow);
    HEROES.forEach((id, i) => {
      const rig = new CharacterRig(SKIN_BY_ID[id]);
      const a = (i - 2) * 0.55;
      rig.root.position.set(Math.sin(a) * 1.7, 0, Math.cos(a) * 1.0 - 0.6 + (i === 2 ? 0.5 : 0));
      rig.root.rotation.y = -a * 0.5;
      rig.root.scale.setScalar(i === 2 ? 1.25 : 1);
      this.stage.add(rig.root);
      this.rigs.push(rig);
    });
    this.scene.add(this.stage);
    this.motes = new Particles(this.scene, 200);
    this.cam.position.set(0, 1.3, 5.6);
    this.cam.lookAt(0, 0.75, 0);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    this.loop();
  }

  private resize() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.cam.aspect = w / h;
    this.cam.position.z = w / h < 1 ? 8.5 : 5.6;
    this.cam.updateProjectionMatrix();
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const still = this.settings.reducedMotion;
    this.rigs.forEach((r, i) => {
      r.update(dt);
      if (!still && Math.random() < 0.002) { r.setMode(i % 2 ? 'victory' : 'cast'); setTimeout(() => r.setMode('idle'), 1600); }
    });
    if (!still) this.stage.rotation.y = Math.sin(now / 6000) * 0.25;
    const c = new THREE.Color(['#f5c04a', '#8fe3ff', '#ff5a8a', '#b9a7ff'][Math.floor(Math.random() * 4)]);
    if (!still) this.motes.emit(Math.random() < 0.5 ? 1 : 0, (p) => {
      p.x = rnd(-4, 4); p.y = rnd(-0.5, 0.5); p.z = rnd(-3, 1); p.vy = rnd(0.2, 0.5); p.max = rnd(3, 6); p.size = rnd(0.04, 0.09); p.size1 = 0;
      setColor(p, c, c);
    });
    this.motes.update(dt);
    this.renderer.render(this.scene, this.cam);
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.rigs.forEach((r) => r.dispose());
    this.motes.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
