// Wake Runner: bootstrap, game state, scoring and the frame loop.
import * as THREE from 'three';
import { clamp, lerp, damp, setSeaState, waveUniforms, WAVES, waveHeight } from './util.js';
import { setAnisotropy } from './textures.js';
import { patchFog, makeSky, makeEnvironment, makeLights, updateSun, FOG_COLOR, FOG_DENSITY } from './sky.js';
import { WakeSystem } from './wakes.js';
import { Water } from './water.js';
import { initMaterials } from './models.js';
import { World } from './world.js';
import { Hazards } from './hazards.js';
import { Particles } from './particles.js';
import { Player } from './player.js';
import { ChaseCam } from './camera.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const TEST = window.__WR_TEST || null;
const lbar = $('lbar').firstElementChild;
const step = (p, msg) => new Promise((r) => { lbar.style.width = `${p}%`; if (msg) $('lmsg').textContent = msg; requestAnimationFrame(() => setTimeout(r, 0)); });

let best = 0;
try { best = +localStorage.getItem('wakeRunner.best') || 0; } catch (e) { /* storage unavailable */ }

async function boot() {
  patchFog();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const maxDpr = Math.min(window.devicePixelRatio || 1, 1.75);
  let dpr = maxDpr;
  renderer.setPixelRatio(dpr);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.prepend(renderer.domElement);
  setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xffffff, FOG_DENSITY);
  scene.fog.color.setRGB(...FOG_COLOR, THREE.LinearSRGBColorSpace);
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.2, 6000);
  await step(10, 'Lighting the sky…');
  const sky = makeSky();
  scene.add(sky);
  scene.environment = makeEnvironment(renderer);
  scene.environmentIntensity = 0.85;
  const { sun } = makeLights(scene);
  initMaterials();
  await step(25, 'Filling the harbor…');
  const wakes = new WakeSystem(renderer);
  const world = new World(scene, 1 + Math.floor(Math.random() * 9999));
  const water = new Water(renderer, scene, wakes, (z) => world.bank(z));
  const particles = new Particles(scene);
  const hazards = new Hazards(scene, world, wakes);
  const player = new Player(scene, wakes, particles);
  const chase = new ChaseCam(camera);
  const sound = new Sound();
  // build the first stretch of coast up front
  const chunkTotal = 18;
  for (let i = 0; i < chunkTotal; i++) {
    world.update(0);
    await step(30 + (i / chunkTotal) * 60, 'Building the coastline…');
  }
  world.buildAll(0);
  await step(95, 'Warming up engines…');

  // --- game state ---
  const S = {
    mode: 'title', t: 0, run: null, slow: 1, grace: 0, best,
    keys: {}, dirs: WAVES.map(() => new THREE.Vector4()), phases: new Array(WAVES.length).fill(0),
  };
  const newRun = () => ({ score: 0, dist: 0, startZ: player.z, chain: 0, mult: 1, comboT: 0, maxMult: 1, near: 0, gates: 0, tokens: 0, bestJump: 0, jumps: 0, reason: '' });

  function safeX(z) {
    const lim = world.limits(z);
    const cands = [0, -15, 15, -30, 30, -45, 45, lim.l + 20, lim.r - 20];
    for (const x of cands) {
      if (x < lim.l + 6 || x > lim.r - 6) continue;
      let ok = true;
      for (let dz = 30; dz >= -60; dz -= 10) if (!hazards.clearOf(x, z + dz, 7)) { ok = false; break; }
      if (ok) return x;
    }
    return clamp(0, lim.l + 10, lim.r - 10);
  }
  function startRun() {
    const z = player.z;
    const x = safeX(z);
    player.reset(x, z);
    player.speed = 26;
    hazards.reset(x, z);
    particles.clear();
    chase.snap(player);
    S.run = newRun();
    S.mode = 'play'; S.slow = 1; S.grace = 1.6;
    sound.init();
    setOverlay(null);
    hud.classList.add('on');
  }
  function crashOut(ev) {
    S.mode = 'crash'; S.slow = 0.35; S.crashT = 0;
    const R = S.run;
    const kinds = { speed: 'a speedboat', fishing: 'a fishing boat', yacht: 'a yacht', jetski: 'a rival jet ski', buoy: 'a channel buoy', rock: 'the rocks', debris: 'floating debris', pylon: 'a gate pylon', pillar: 'a bridge pier', dock: 'a dock', moored: 'a moored boat', ship: 'a cargo ship', shore: 'the shore' };
    R.reason = `You hit ${kinds[ev.kind] || 'something solid'}.`;
    sound.crash();
    chase.kick(0.25);
    const final = Math.floor(R.score);
    const isBest = final > S.best;
    if (isBest) { S.best = final; try { localStorage.setItem('wakeRunner.best', String(final)); } catch (e) { /* ignore */ } }
    setTimeout(() => {
      if (S.mode !== 'crash') return;
      $('why').textContent = R.reason;
      const st = [[final.toLocaleString(), 'Score'], [fmtDist(R.dist), 'Distance'], [`×${R.maxMult}`, 'Top combo'], [R.near, 'Near misses'], [R.gates, 'Gates'], [R.bestJump ? `${R.bestJump.toFixed(1)} s` : '–', 'Best air']];
      $('stats').innerHTML = st.map(([v, l]) => `<div><span class="num">${v}</span><small>${l}</small></div>`).join('');
      $('newbest').textContent = isBest ? 'New best score!' : `Best ${S.best.toLocaleString()}`;
      setOverlay('over');
    }, 1300);
  }

  // --- HUD ---
  const hud = $('hud');
  const el = { score: $('score'), mult: $('mult'), combo: $('combo'), cbar: $('cbar').firstElementChild, chain: $('chain'), dist: $('dist'), best: $('best'), speed: $('spdv'), boost: $('boost'), boostWrap: $('boostWrap'), pops: $('pops'), streak: $('streak') };
  const last = {};
  const setText = (k, v) => { if (last[k] !== v) { last[k] = v; el[k].textContent = v; } };
  const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.floor(m)} m`);
  function pop(label, pts, cls = '') {
    const d = document.createElement('div');
    d.className = `pop ${cls}`;
    d.textContent = label;
    if (pts) { const b = document.createElement('b'); b.textContent = `+${pts.toLocaleString()}`; d.appendChild(b); }
    el.pops.appendChild(d);
    while (el.pops.children.length > 4) el.pops.firstChild.remove();
    setTimeout(() => d.remove(), 1500);
  }
  function setOverlay(id) {
    for (const o of ['title', 'pause', 'over']) $(o).classList.toggle('on', o === id);
    hud.classList.toggle('on', !id && S.mode !== 'title');
  }

  // --- scoring ---
  function award(label, base, boost = 0, cls = '', chain = true) {
    const R = S.run;
    if (!R) return;
    if (!chain) {
      // small pickups score at the current multiplier and keep the combo alive
      const pts = Math.round(base * R.mult);
      R.score += pts;
      if (R.chain > 0) R.comboT = Math.min(6, R.comboT + 0.6);
      player.boost = Math.min(1, player.boost + boost);
      pop(label, pts, cls);
      return;
    }
    R.chain++;
    const m = Math.min(8, 1 + Math.floor(R.chain / 3));
    if (m > R.mult) { el.mult.classList.add('pop'); setTimeout(() => el.mult.classList.remove('pop'), 160); sound.combo(m); }
    R.mult = m; R.maxMult = Math.max(R.maxMult, m);
    R.comboT = 6;
    const pts = Math.round(base * R.mult);
    R.score += pts;
    player.boost = Math.min(1, player.boost + boost);
    pop(label, pts, cls);
  }
  hazards.onEvent = (type, e) => {
    if (S.mode !== 'play') return;
    const R = S.run;
    if (type === 'nearMiss') {
      R.near++;
      const close = e.dist < 0.8;
      const names = { speed: 'speedboat', fishing: 'fishing boat', yacht: 'yacht', jetski: 'jet ski', pillar: 'pier', moored: 'moored boat', ship: 'ship', dock: 'dock', rock: 'rocks', buoy: 'buoy', debris: 'debris', pylon: 'pylon' };
      award(close ? `Razor close · ${names[e.kind] || ''}` : `Near miss · ${names[e.kind] || ''}`, Math.round(200 + (2.6 - e.dist) * 160 + Math.min(e.rel || 0, 40) * 4), close ? 0.16 : 0.1, close ? 'big' : '');
      const dx = e.x - camera.position.x, dz = e.z - camera.position.z;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      sound.whoosh(clamp((dx * right.x + dz * right.z) / Math.max(Math.hypot(dx, dz), 1), -1, 1));
    } else if (type === 'token') {
      R.tokens++;
      award('Token', 60, 0.035, '', false);
      sound.token(R.tokens);
      for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 3; particles.emit(e.x, e.y, e.z, Math.cos(a) * s, Math.random() * 3, Math.sin(a) * s, 0.25, 0.6, 2, 0.3, 1, 1.5); }
    } else if (type === 'boost') {
      award('Boost', 120, 0.45, 'big');
      sound.boost();
      for (let i = 0; i < 50; i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 5; particles.emit(e.x, e.y, e.z, Math.cos(a) * s, (Math.random() - 0.3) * 4, Math.sin(a) * s, 0.3, 0.7, 3, 0.3, 1, 1.2); }
    } else if (type === 'gate') {
      R.gates++;
      award(e.streak > 1 ? `Gate streak ×${e.streak}` : 'Clean gate', 350 + 200 * (e.streak - 1), 0.1, e.streak > 2 ? 'big' : '');
      sound.gate(e.streak);
    } else if (type === 'gateMiss') {
      pop('Gate streak lost', 0, 'bad'); sound.miss();
    } else if (type === 'airOver') {
      award('Air over ' + (e.kind === 'debris' ? 'debris' : 'it'), 300, 0.08, 'big');
    }
  };

  function handlePlayerEvents() {
    for (const e of player.events) {
      if (e.type === 'crash') crashOut(e);
      else if (e.type === 'launch') { /* air begins */ }
      else if (e.type === 'land') {
        sound.land(clamp(e.impact / 8, 0.3, 1.2));
        chase.kick(clamp((e.impact - 4) / 40, 0, 0.12));
        if (S.mode === 'play' && e.airTime > 0.35) {
          const R = S.run;
          R.jumps++; R.bestJump = Math.max(R.bestJump, e.airTime);
          award(`Wake jump ${e.airTime.toFixed(1)}s`, Math.round(100 + e.airTime * 320 + e.peak * 120), 0.06 + e.airTime * 0.05, e.airTime > 1 ? 'big' : '');
          if (e.smooth) award('Smooth landing', 200, 0.08);
          else pop('Rough landing', 0, 'bad');
        }
      } else if (e.type === 'slap') sound.slap(e.k);
      else if (e.type === 'boostStart') sound.boostFire();
    }
  }

  // --- input ---
  const K = S.keys;
  const down = (e) => {
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
    if (e.repeat) { K[k] = true; return; }
    K[k] = true;
    if (k === 'shift') K.shift = true;
    if (k === 'enter' || k === 'r') {
      if (S.mode === 'title' || S.mode === 'crash' || S.mode === 'play' || S.mode === 'pause') startRun();
    } else if (k === 'p' || k === 'escape') {
      if (S.mode === 'play') { S.mode = 'pause'; setOverlay('pause'); sound.suspend(true); }
      else if (S.mode === 'pause') { S.mode = 'play'; setOverlay(null); sound.suspend(false); }
    } else if (k === 'm') sound.setMuted(!sound.muted);
    sound.init();
  };
  addEventListener('keydown', down);
  addEventListener('keyup', (e) => { K[e.key.toLowerCase()] = false; if (e.key === 'Shift') K.shift = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'play') { S.mode = 'pause'; setOverlay('pause'); sound.suspend(true); } });
  addEventListener('blur', () => { for (const k in K) K[k] = false; if (S.mode === 'play') { S.mode = 'pause'; setOverlay('pause'); sound.suspend(true); } });
  $('go').addEventListener('click', () => startRun());
  $('again').addEventListener('click', () => startRun());
  $('resume').addEventListener('click', () => { S.mode = 'play'; setOverlay(null); sound.suspend(false); });
  // touch: hold left / right of centre to steer (throttle is automatic), two fingers boost
  const touch = { on: false, steer: 0, n: 0 };
  const cv = renderer.domElement;
  const tUpdate = (e) => {
    touch.n = e.touches ? e.touches.length : 1;
    const x = (e.touches ? e.touches[0].clientX : e.clientX) / innerWidth;
    touch.steer = clamp((x - 0.5) / 0.28, -1, 1);
  };
  cv.addEventListener('touchstart', (e) => { touch.on = true; tUpdate(e); sound.init(); if (S.mode === 'title' || S.mode === 'crash') startRun(); e.preventDefault(); }, { passive: false });
  cv.addEventListener('touchmove', (e) => { tUpdate(e); e.preventDefault(); }, { passive: false });
  cv.addEventListener('touchend', (e) => { if (!e.touches.length) { touch.steer = 0; touch.n = 0; } else tUpdate(e); });
  const input = () => {
    const kb = ((K.d || K.arrowright) ? 1 : 0) - ((K.a || K.arrowleft) ? 1 : 0);
    return {
      steer: kb || (touch.on ? touch.steer * (touch.n ? 1 : 0) : 0),
      up: !!(K.w || K.arrowup) || (touch.on && touch.n > 0), down: !!(K.s || K.arrowdown), boost: !!K.shift || touch.n > 1,
    };
  };
  // keep the best score across page reloads in this viewer
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ best: S.best }));
  hot?.ready?.((d) => { if (d?.best > S.best) { S.best = d.best; $('tbest').textContent = `Best score ${S.best.toLocaleString()}`; } });

  // --- resize & quality ---
  function resize() {
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    const w = innerWidth * renderer.getPixelRatio(), h = innerHeight * renderer.getPixelRatio();
    water.setSize(w, h);
    particles.setViewport(h, camera.fov);
  }
  addEventListener('resize', resize);
  resize();
  const perf = { acc: 0, n: 0, level: 0, cooldown: 3 };
  function adaptQuality(dt) {
    perf.acc += dt; perf.n++;
    perf.cooldown -= dt;
    if (perf.acc < 2) return;
    const avg = perf.acc / perf.n;
    perf.acc = 0; perf.n = 0;
    if (perf.cooldown > 0 || avg < 0.024) return;
    perf.cooldown = 3;
    perf.level++;
    if (perf.level === 1) water.reflScale = 0.35;
    else if (perf.level <= 4) { dpr = Math.max(0.7, dpr - 0.25); renderer.setPixelRatio(dpr); }
    else if (perf.level === 5) { water.uniforms.uReflOn.value = 0; }
    else if (perf.level === 6) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
    resize();
  }

  // --- title attract mode: auto-ride gently ---
  function autopilot() {
    const ahead = player.z - 40;
    const lim = world.limits(ahead);
    let tx = clamp(hazards.routeX(-ahead), lim.l + 15, lim.r - 15);
    for (const b of hazards.boats) if (Math.abs(b.z - ahead) < 30 && Math.abs(b.x - tx) < 12) tx += b.x > tx ? -14 : 14;
    const want = Math.atan2(tx - player.x, 40);
    return { steer: clamp((want - player.heading) * 2.5, -1, 1), up: false, down: false, boost: false };
  }

  // --- frame loop ---
  let lastT = performance.now();
  const listener = { x: 0, z: 0, vx: 0, vz: 0, rx: 1, rz: 0 };
  const hideForRefl = [particles.points, hazards.pickGroup];
  let originZ = 0;
  S.run = newRun();
  setOverlay('title');
  $('tbest').textContent = S.best ? `Best score ${S.best.toLocaleString()}` : '';
  $('load').classList.add('off');
  if (TEST?.autostart) startRun();

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min((now - lastT) / 1000, 1 / 20);
    lastT = now;
    if (TEST?.fixedDt) dt = TEST.fixedDt;
    if (S.mode === 'pause') { renderer.render(scene, camera); return; }
    const n = TEST?.substeps || 1;
    for (let i = 0; i < n; i++) tick(dt, i === n - 1 && !TEST?.noRender);
  }
  function tick(dt, draw) {
    if (S.mode === 'crash') { S.crashT += dt; S.slow = damp(S.slow, 1, 0.8, dt); }
    const sdt = dt * S.slow;
    S.t += sdt;
    const t = S.t;
    const R = S.run;
    const dist = R ? Math.max(0, R.startZ - player.z) : 0;
    const diff = S.mode === 'play' ? clamp(Math.pow(dist / 6500, 0.9), 0, 1) + Math.max(0, (dist - 6500) / 25000) : 0.15;
    const sea = clamp(0.12 + Math.min(diff, 1) * 0.7 + 0.08 * Math.sin(t * 0.04), 0, 1);
    setSeaState(sea);
    // origin for shader-side precision: snapped, the shader phases absorb it
    if (Math.abs(player.z - originZ) > 512) originZ = Math.round(player.z / 512) * 512;
    waveUniforms(t, originZ, S.dirs, S.phases);

    world.update(player.z);
    const lim = world.limits(player.z);
    if (S.mode === 'play' || S.mode === 'title') {
      const inp = S.mode === 'title' ? autopilot() : (TEST?.input ? TEST.input(player, hazards) : input());
      player.update(sdt, t, inp, lim);
      if (S.mode === 'title' && player.crashed) { player.reset(safeX(player.z), player.z); }
    } else player.update(sdt, t, { steer: 0 }, lim);
    hazards.update(sdt, t, player, diff);
    if (S.mode === 'play') {
      S.grace -= sdt;
      const hit = hazards.interact(player, player.prevX, player.prevZ);
      if (hit && S.grace <= 0 && !TEST?.invincible) player.crash({ kind: hit.o.kind, x: player.x, z: player.z });
      else if (hit && S.grace > 0) { /* grace period after a restart */ }
      // scoring
      const dd = Math.max(0, R.startZ - player.z) - R.dist;
      R.dist += dd;
      R.score += dd * R.mult;
      R.comboT -= sdt;
      if (R.comboT <= 0 && R.chain > 0) { R.chain = 0; R.mult = 1; }
    } else if (S.mode === 'title') {
      hazards.interact(player, player.prevX, player.prevZ);
    }
    handlePlayerEvents();
    player.sync(t);
    particles.update(sdt);
    // boats throw bow spray when close
    for (const b of hazards.boats) {
      if (Math.abs(b.z - player.z) > 120 || b.speed < 8) continue;
      const fx = Math.sin(b.heading), fz = -Math.cos(b.heading);
      const n = (b.kind === 'jetski' ? 1.5 : 1) * b.speed * 0.6 * sdt;
      for (let i = 0; i < n; i++) {
        const s = Math.random() < 0.5 ? -1 : 1;
        const bx = b.x + fx * b.L * 0.3 + (-fz) * s * b.B * 0.45, bz = b.z + fz * b.L * 0.3 + fx * s * b.B * 0.45;
        particles.emit(bx, b.y + 0.1, bz, -fz * s * 3 + fx * b.speed * 0.6, 1 + Math.random() * 2.5, fx * s * 3 + fz * b.speed * 0.6, 0.3 + Math.random() * 0.3, 0.6, 0, 2, 0.6, 0.8);
      }
      if (b.kind !== 'yacht' && Math.random() < sdt * b.speed * 0.6) {
        const sx = b.x - fx * b.L * 0.5, sz = b.z - fz * b.L * 0.5;
        particles.emit(sx, b.y + 0.2, sz, -fx * 4 + fx * b.speed * 0.5, 1.5 + Math.random() * 2, -fz * 4 + fz * b.speed * 0.5, 0.5, 0.8, 0, 2.5, 0.5, 0.6);
      }
    }
    wakes.update(sdt);
    const collars = draw ? world.collarsNear(player.z - 120, 300, hazards.allCollars().slice()) : null;
    if (draw) wakes.render(player.x, player.z, collars);
    water.update(t, player, originZ, S.dirs, S.phases, sea, world.bridgesNear(player.z));
    sky.position.copy(camera.position);
    sky.material.uniforms.uCloudTime.value = t;
    updateSun(sun, new THREE.Vector3(player.x, 0, player.z - 12));
    chase.update(dt, player, t, S.mode === 'play' || S.mode === 'pause' ? 'play' : S.mode === 'crash' ? 'crash' : 'title');
    if (TEST?.cam) TEST.cam(camera, player, t);
    camera.updateMatrixWorld();
    // listener for 3D-ish audio
    const r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    Object.assign(listener, { x: camera.position.x, z: camera.position.z, vx: Math.sin(player.course) * player.speed, vz: -Math.cos(player.course) * player.speed, rx: r.x, rz: r.z });
    sound.update({ rpm: player.rpm, throttle: player.throttle, speed: player.speed, air: player.air, carve: player.carve, boost: player.boosting, active: !player.crashed && S.mode !== 'title' }, hazards.boats, listener);
    if (draw) {
      particles.setViewport(innerHeight * renderer.getPixelRatio(), camera.fov);
      if (water.uniforms.uReflOn.value > 0) water.renderReflection(scene, camera, hideForRefl);
      renderer.render(scene, camera);
    }
    if (!TEST) adaptQuality(dt);

    // HUD
    if (S.mode === 'play' || S.mode === 'crash') {
      setText('score', Math.floor(R.score).toLocaleString());
      setText('dist', fmtDist(R.dist));
      setText('best', `Best ${Math.max(S.best, Math.floor(R.score)).toLocaleString()}`);
      setText('speed', String(Math.round(player.speed * 3.6)));
      el.boost.style.transform = `scaleX(${player.boost.toFixed(3)})`;
      el.boostWrap.classList.toggle('full', player.boost > 0.98 || player.boosting);
      el.combo.classList.toggle('on', R.chain > 0);
      setText('mult', `×${R.mult}`);
      el.cbar.style.transform = `scaleX(${clamp(R.comboT / 6, 0, 1).toFixed(3)})`;
      setText('chain', R.chain > 0 ? `${R.chain} chain` : '');
      setText('streak', hazards.gateStreak > 1 ? `Gate streak ×${hazards.gateStreak}` : '');
    }
    if (TEST) TEST.frame?.({ S, player, hazards, world, camera, renderer });
  }
  if (TEST) window.__WR = { S, player, hazards, world, camera, renderer, startRun, scene, water, wakes };
  requestAnimationFrame(frame);
}

boot().catch((e) => {
  console.error(e);
  $('lmsg').innerHTML = '';
  const p = document.createElement('p'); p.id = 'err';
  p.textContent = `This game needs WebGL 2 and a reasonably recent browser. (${e.message})`;
  $('load').querySelector('.card').appendChild(p);
});
