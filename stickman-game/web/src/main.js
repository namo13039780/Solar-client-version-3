// Client: menu, input (touch + keyboard), local movement, rendering and HUD.
import * as THREE from 'three';
import { ITEMS, COLORS, BASE_SPEED, JUMP_V, ARENA, VOTE_TIME, HEIGHT, VERSION, RELEASE_API, TRACTOR, BOSS, POND, GIFTS } from './config.js';
import { BOXES, TREES, DECOR, MAPS, setMap, mapIndex, stepBody, raycast, surfaceColor, pushOutOfTractor, groundAt, inBunker, HATCHES, BUNKER, BUNKER_EXIT, HATCH_TOP, zoneAt, pond, inPond, PROPS, arena } from './world.js';
import { makeNightSky } from './sky.js';
import { LairView } from './lairView.js';
import { pushOutOfFish } from './boss.js';
import { makeProp, giftMaterial, bow, xmasPine, blink, makeRod } from './props.js';
import { LASH, IGNITE, WRAP, WHIP_SOUND_CRACK } from './whip.js';
import { AkView, RELOAD_CLIP } from './ak.js';
import { rodUnlocked, Lobby } from './net.js';
import { adminKey, checkKey } from './admin.js';
import { makeTractor } from './tractor.js';
import { makeRifle } from './rifle.js';
import { nukeHeight, eatRise } from './server.js';
import { Stickman, itemTextures } from './stickman.js';
import { Effects, sfx, unlockAudio, engineSound, FX_TEX } from './fx.js';
import { HostNet, ClientNet } from './net.js';

const $ = (id) => document.getElementById(id);

// iOS Safari: stop pinch-zoom / double-tap zoom from hijacking the game controls
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());
// PC = a mouse and no touch screen: mouse-look controls and no on-screen joystick
// fishing rod claims used today on this device ({ d: date, n: used })
function rodClaims() {
  const d = new Date().toLocaleDateString('en-CA');
  try { const c = JSON.parse(localStorage.getItem('rodClaims') || 'null'); if (c && c.d === d) return c; } catch (e) { /* bad data */ }
  return { d, n: 0 };
}
// graphics quality: high on computers by default, the lighter "mid" on phones (menu can change it)
const GFX = {
  low: { ratio: () => 1, shadow: 512, area: 24, soft: false, aniso: 1 },
  mid: { ratio: () => Math.min(devicePixelRatio, 1.5), shadow: 1024, area: 30, soft: false, aniso: 4 },
  high: { ratio: () => Math.min(2, Math.max(devicePixelRatio, 1.5)), shadow: 4096, area: 46, soft: true, aniso: 16 },
};
const gfxLevel = () => { const g = localStorage.getItem('gfx'); return GFX[g] ? g : (isPCDevice() ? 'high' : 'mid'); };
function isPCDevice() { return !matchMedia('(pointer: coarse)').matches && !('ontouchstart' in window); }
const isPC = !matchMedia('(pointer: coarse)').matches && !('ontouchstart' in window);
if (isPC) document.body.classList.add('pc');
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
if (isIOS && !standalone) $('iosHint').classList.remove('hidden');

// ---------------- menu ----------------
let myColor = localStorage.getItem('color') || COLORS[0];
$('name').value = localStorage.getItem('name') || '';
for (const c of COLORS) {
  const d = document.createElement('div');
  d.style.background = c;
  if (c === myColor) d.className = 'sel';
  d.onclick = () => { myColor = c; for (const e of $('colors').children) e.className = ''; d.className = 'sel'; };
  $('colors').appendChild(d);
}
function playerName() {
  const n = $('name').value.trim() || 'Player' + Math.floor(Math.random() * 100);
  localStorage.setItem('name', n); localStorage.setItem('color', myColor);
  return n;
}
$('btnHost').onclick = () => start('host');
$('btnJoin').onclick = () => {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 5) { $('menuMsg').textContent = 'ใส่รหัสห้อง 5 ตัว'; return; }
  start('join', code);
};
$('btnSolo').onclick = () => start('solo');
$('gfx').value = gfxLevel();
$('gfx').onchange = (e) => { try { localStorage.setItem('gfx', e.target.value); } catch (er) { /* storage off */ } };
$('bExit').onclick = () => { if (confirm('ออกจากเกม?')) location.reload(); };
// admin key: checked on the spot, kept only on this device
$('adminKeyMsg').textContent = adminKey() ? '✅ เครื่องนี้เป็นแอดมิน' : '';
$('btnLobby').classList.toggle('hidden', !adminKey());
// admin: list of every room that is open right now (rooms report to this list within ~20 s)
let lobby = null;
$('btnLobby').onclick = () => {
  const box = $('lobbyList');
  if (lobby) { lobby.close(); lobby = null; box.classList.add('hidden'); $('btnLobby').textContent = '🌐 ดูห้องที่เปิดอยู่ (เฉพาะแอดมิน)'; return; }
  box.classList.remove('hidden'); box.textContent = 'กำลังเปิดรายชื่อห้อง... ห้องที่เปิดอยู่จะขึ้นภายใน 20 วิ';
  $('btnLobby').textContent = '✕ ปิดรายชื่อห้อง';
  const show = (list) => {
    if (!lobby) return;
    box.innerHTML = list.length ? '' : '<p class="hint">ยังไม่เจอห้อง (รอสักครู่ ห้องจะรายงานตัวทุก 20 วิ)</p>';
    for (const r of list) {
      const row = document.createElement('div'); row.className = 'lobbyRow';
      const info = document.createElement('span');
      info.textContent = `${r.code} • ${r.host} • 👤${r.n}${r.bots ? ` 🤖${r.bots}` : ''} • ${r.map} • v${r.v}`;
      const go = document.createElement('button'); go.textContent = 'เข้า';
      go.onclick = () => { $('code').value = r.code; lobby?.close(); lobby = null; start('join', r.code); };
      row.append(info, go); box.appendChild(row);
    }
  };
  lobby = new Lobby(show, (st) => {
    if (st === 'busy') { box.textContent = '⚠️ มีแอดมินอีกเครื่องเปิดรายชื่อห้องอยู่'; lobby?.close(); lobby = null; $('btnLobby').textContent = '🌐 ดูห้องที่เปิดอยู่ (เฉพาะแอดมิน)'; }
    else if (st === 'error') box.textContent = '⚠️ เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง';
    else show([]);
  });
};
$('adminKeySave').onclick = async () => {
  const d = $('adminKeyIn').value.trim();
  if (!d) { try { localStorage.removeItem('adminKey'); } catch (e) { /* storage off */ } $('adminKeyMsg').textContent = 'ลบรหัสแอดมินออกจากเครื่องนี้แล้ว'; return; }
  if (await checkKey(d)) {
    try { localStorage.setItem('adminKey', d); } catch (e) { /* storage off */ }
    $('adminKeyIn').value = ''; $('adminKeyMsg').textContent = '✅ เครื่องนี้เป็นแอดมินแล้ว'; $('btnLobby').classList.remove('hidden');
  } else $('adminKeyMsg').textContent = '❌ รหัสไม่ถูกต้อง';
};

// ---------------- version + update check ----------------
try { const mm = sessionStorage.getItem('menuMsg'); if (mm) { $('menuMsg').textContent = '⚠️ ' + mm; sessionStorage.removeItem('menuMsg'); } } catch (e) { /* storage off */ }
$('ver').textContent = 'เวอร์ชัน ' + (VERSION === 'dev' ? 'dev' : 'v' + VERSION);
// the Android app and the Windows exe ask GitHub whether a newer build exists
if (location.protocol === 'file:' && VERSION !== 'dev') {
  const ext = /Electron/.test(navigator.userAgent) ? 'exe' : 'apk';
  fetch(RELEASE_API).then(r => r.ok ? r.json() : null).then((rel) => {
    for (const a of rel?.assets || []) {
      const mm = a.name.match(/^StickmanBrawl3D-v(\d+)\.(\w+)$/);
      if (mm && mm[2] === ext && +mm[1] > +VERSION) {
        const el = $('update');
        el.href = a.browser_download_url;
        el.textContent = `🆕 มีเวอร์ชันใหม่ v${mm[1]} — กดเพื่อโหลด`;
        el.classList.remove('hidden');
      }
    }
  }).catch(() => { /* offline */ });
}

let game = null;
function start(mode, code) {
  unlockAudio();
  const name = playerName();
  $('menuMsg').textContent = '';
  game = new Game(mode);
  // debug hook for automated tests only (local file + ?debug=1); never exposed in the apps
  if (location.protocol === 'file:' && new URLSearchParams(location.search).has('debug')) { window.__game = game; window.__world = { raycast, BOXES }; }
  const opts = { name, color: myColor, onMessage: (m) => game.onMessage(m), onStatus: (s, x) => game.onStatus(s, x) };
  if (mode === 'join') game.net = new ClientNet({ ...opts, code });
  else game.net = new HostNet({ ...opts, online: mode === 'host', bots: mode === 'solo' ? 3 : 0 });
  if (mode !== 'join') game.localId = 'host';
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  game.renderRoom();
  try { document.documentElement.requestFullscreen?.().catch(() => {}); } catch (e) { /* ignore */ }
}

// ---------------- game ----------------
class Game {
  constructor(mode) {
    this.mode = mode;
    this.localId = null;
    this.players = new Map();     // id -> { sm, s (latest snapshot), pos, ry }
    this.me = null;               // my latest snapshot entry
    this.body = { p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, onGround: true, kb: 0 };
    this.ry = 0; this.yaw = 0; this.pitch = 0.35;
    this.fps = localStorage.getItem('view') !== 'tp'; this.fpPitch = 0; this.punchT = 0;
    this.sendT = 0; this.launchedAt = -9;
    this.scoped = false; this.crouch = false; this.eyeH = 1.62; this.recoil = 0; this.rifleReadyAt = 0;
    this.driving = false; this.vry = 0; this.vspeed = 0;   // tractor (when I drive it)
    this.trS = null;                                       // latest tractor snapshot from the host
    this.feed = [];
    this.centerMsg = ''; this.centerUntil = 0;
    this.clock = new THREE.Clock();
    this.time = 0;
    this.initScene();
    this.initInput();
    this.fx = new Effects(this.scene);
    this.pd = null; this.bs = null; this.eatAnim = null; this.zone = 'surface';   // pond / boss snapshots
    this.lair = new LairView(this);
    this.akView = new AkView();   // first-person AK-47 (arms + reload animations)
    this.rifleView = new AkView('rifle');   // the sniper, held by the same gloved hands
    this.trigger = false; this.akNext = 0; this.akLocal = 0; this.akWasReloading = false;
    this.lair.buildPond(this.surfaceGroup);
    this.tractor = { obj: makeTractor(), pos: new THREE.Vector3(), ry: 0, rx: 0, rz: 0, speed: 0, ready: false };
    this.tractor.obj.visible = false;
    this.scene.add(this.tractor.obj);
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ---------- scene ----------
  initScene() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const q = this.gfx = GFX[gfxLevel()];
    r.setPixelRatio(q.ratio());
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    $('game').appendChild(r.domElement);
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x8fd3ff);
    s.fog = new THREE.Fog(0x8fd3ff, 60, 130);
    this.camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 300);
    addEventListener('resize', () => {
      r.setSize(innerWidth, innerHeight);
      this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    });

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x557744, 1.6);
    s.add(this.hemi);
    // first-person hand + held item, drawn on top of the world
    s.add(this.camera);
    const vm = this.viewModel = new THREE.Group();
    this.vmArmMat = new THREE.MeshBasicMaterial({ color: myColor, depthTest: false });
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.7, 8), this.vmArmMat);
    arm.rotation.x = Math.PI / 2 - 0.35; arm.position.set(0.05, -0.12, 0.3); arm.renderOrder = 50;
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), this.vmArmMat); fist.renderOrder = 50;
    this.vmItem = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.1, depthTest: false }));
    this.vmItem.scale.set(0.19, 0.19, 1); this.vmItem.position.set(-0.03, 0.08, -0.02); this.vmItem.renderOrder = 51;
    this.vmArm = arm;
    this.vmRifle = makeRifle({ onTop: true });
    this.vmRifle.rotation.y = Math.PI; this.vmRifle.position.set(-0.02, 0, 0.12); this.vmRifle.scale.setScalar(0.5);
    this.vmRod = makeRod(true);
    this.vmRod.scale.setScalar(0.2); this.vmRod.position.set(0.02, -0.04, 0.05);
    vm.add(arm, fist, this.vmItem, this.vmRifle, this.vmRod);
    vm.position.set(0.34, -0.3, -0.7);
    this.camera.add(vm);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(30, 50, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(q.shadow, q.shadow);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -q.area, right: q.area, top: q.area, bottom: -q.area, near: 1, far: 130 });
    s.add(sun); s.add(sun.target);

    this.mapIndex = -1;
    this.buildMap(mapIndex);
  }

  // ---------- map (rebuilt whenever the host switches maps) ----------
  buildMap(i) {
    if (i === this.mapIndex) return;
    setMap(i);
    this.mapIndex = i;
    const m = MAPS[i], s = this.scene;
    if (this.mapGroup) {
      s.remove(this.mapGroup);
      this.mapGroup.traverse(o => { o.geometry?.dispose(); const mt = o.material; if (mt) { mt.map?.dispose(); mt.dispose(); } });
    }
    const g = this.mapGroup = new THREE.Group();
    s.add(g);
    s.background = new THREE.Color(m.sky);
    s.fog = new THREE.Fog(m.sky, m.fog || 60, (m.fog || 60) + 70);
    this.mapSky = m.sky; this.mapFog = m.fog || 60;
    // night maps: moonlight, a starry sky with aurora, glowing lamps
    if (m.night) {
      this.hemi.color.setHex(0x9fb4ff); this.hemi.groundColor.setHex(0x1c2440); this.hemi.intensity = 1.25;
      this.sun.color.setHex(0xbcccff); this.sun.intensity = 0.9;
      if (!this.nightSky) { this.nightSky = makeNightSky(); s.add(this.nightSky); }
    } else {
      this.hemi.color.setHex(0xffffff); this.hemi.groundColor.setHex(0x557744); this.hemi.intensity = 1.6;
      this.sun.color.setHex(0xffffff); this.sun.intensity = 1.8;
    }
    this.night = !!m.night;
    const flat = (w, d, mat, x, y, z) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); p.receiveShadow = true; g.add(p); return p; };

    // checkered ground so movement is readable
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d');
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { x.fillStyle = m.ground[(a + b) % 2]; x.fillRect(a * 32, b * 32, 32, 32); }
    const gt = new THREE.CanvasTexture(c); gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(arena / 4, arena / 4); gt.colorSpace = THREE.SRGBColorSpace;
    gt.anisotropy = Math.min(this.gfx.aniso, this.renderer.capabilities.getMaxAnisotropy());   // sharp ground into the distance
    flat(arena * 2 + 2, arena * 2 + 2, new THREE.MeshLambertMaterial({ map: gt }), 0, 0, 0);
    flat(400, 400, new THREE.MeshLambertMaterial({ color: m.outside }), 0, -0.02, 0);
    // the bunker room is only drawn while you are inside it (and the surface only while you are not)
    const bg = this.bunkerGroup = new THREE.Group(), sg = this.surfaceGroup = new THREE.Group();
    g.add(bg, sg);
    DECOR.forEach((d, k) => (d.bunker ? bg : sg).add(flat(d.w, d.d, d.glow ? new THREE.MeshBasicMaterial({ color: d.color }) : new THREE.MeshLambertMaterial({ color: d.color }), d.x, 0.01 + k * 0.002, d.z)));
    for (const [lx, lz] of [[-6, 0], [6, 0], [0, -4]]) {      // ceiling lamps
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.4), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }));
      lamp.position.set(BUNKER.x + lx, BUNKER.h - 0.06, BUNKER.z + lz); bg.add(lamp);
      const l = new THREE.PointLight(0xffe7b0, 14, 22, 1.2); l.position.set(BUNKER.x + lx, BUNKER.h - 0.5, BUNKER.z + lz); bg.add(l);
    }
    const sign = (text, w, h, bgc, fg) => {
      const c2 = document.createElement('canvas'); c2.width = 256; c2.height = Math.round(256 * h / w);
      const x2 = c2.getContext('2d'); x2.fillStyle = bgc; x2.fillRect(0, 0, c2.width, c2.height);
      x2.fillStyle = fg; x2.font = `bold ${Math.round(c2.height * 0.55)}px sans-serif`; x2.textAlign = 'center'; x2.textBaseline = 'middle';
      x2.fillText(text, c2.width / 2, c2.height / 2 + 2);
      const t2 = new THREE.CanvasTexture(c2); t2.colorSpace = THREE.SRGBColorSpace; return t2;
    };
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: sign('⬆ ทางออก', 2.4, 0.6, '#1b8a3a', '#fff') }));
    exitSign.position.set(BUNKER_EXIT.x, BUNKER.h - 0.7, BUNKER.z + BUNKER.d / 2 - 0.02); exitSign.rotation.y = Math.PI; bg.add(exitSign);
    // hatches: yellow/black hazard lid and a sign post
    const hc = document.createElement('canvas'); hc.width = hc.height = 128;
    const hx = hc.getContext('2d');
    for (let k = -8; k < 8; k++) { hx.fillStyle = k % 2 ? '#222' : '#f2c200'; hx.beginPath(); hx.moveTo(k * 16, 0); hx.lineTo(k * 16 + 16, 0); hx.lineTo(k * 16 + 144, 128); hx.lineTo(k * 16 + 128, 128); hx.fill(); }
    hx.fillStyle = '#4b5159'; hx.beginPath(); hx.arc(64, 64, 42, 0, 7); hx.fill();
    hx.strokeStyle = '#2a2e33'; hx.lineWidth = 5; hx.beginPath(); hx.arc(64, 64, 30, 0, 7); hx.stroke();
    hx.fillStyle = '#f2c200'; hx.font = 'bold 34px sans-serif'; hx.textAlign = 'center'; hx.textBaseline = 'middle'; hx.fillText('☢', 64, 66);
    const hTex = new THREE.CanvasTexture(hc); hTex.colorSpace = THREE.SRGBColorSpace;
    const lidMat = new THREE.MeshLambertMaterial({ map: hTex }), postMat = new THREE.MeshLambertMaterial({ color: 0x444a52 });
    const tagMat = new THREE.SpriteMaterial({ map: sign('☢ บังเกอร์', 2.4, 0.7, '#f2c200', '#222') });
    for (const [x0, z0] of HATCHES) {
      const lid = flat(2.3, 2.3, lidMat, x0, HATCH_TOP + 0.01, z0); sg.add(lid);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), postMat); post.position.set(x0 + 1.25, 1.1, z0 + 1.25); sg.add(post);
      const tag = new THREE.Sprite(tagMat); tag.scale.set(2, 0.58, 1); tag.position.set(x0 + 1.25, 2.4, z0 + 1.25); sg.add(tag);
    }

    const fenceMat = new THREE.MeshLambertMaterial({ color: m.fence || (i === 4 ? 0x2b2222 : 0xffffff) });
    for (const [w, d, px, pz] of [[arena * 2, 0.3, 0, arena + 0.6], [arena * 2, 0.3, 0, -arena - 0.6], [0.3, arena * 2, arena + 0.6, 0], [0.3, arena * 2, -arena - 0.6, 0]]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d), fenceMat); f.position.set(px, 0.5, pz); g.add(f);
    }
    const geo = new THREE.BoxGeometry(1, 1, 1), mats = {};
    for (const b of BOXES) {
      if (b.hidden) continue;   // colliders of props that are drawn their own way
      const mt = b.ribbon ? giftMaterial(b.color, b.ribbon) : mats[b.color] || (mats[b.color] = new THREE.MeshLambertMaterial({ color: b.color }));
      const mesh = new THREE.Mesh(geo, mt);
      if (b.ribbon) { const bw = bow(b.ribbon, Math.min(2.2, 0.6 + Math.min(b.w, b.d) * 0.35)); bw.position.set(b.x, b.y + b.h, b.z); sg.add(bw); }
      mesh.scale.set(b.w, b.h, b.d); mesh.position.set(b.x, b.y + b.h / 2, b.z);
      mesh.castShadow = !b.bunker; mesh.receiveShadow = true;
      (b.bunker ? bg : sg).add(mesh);
    }
    // tree tops in the map's style
    for (const [tx, tz] of TREES) {
      const t = new THREE.Group(); t.position.set(tx, 0, tz); g.add(t);
      if (m.leaves === 'xmas') {
        t.add(xmasPine());
      } else if (m.leaves === 'round') {
        const l = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 0), new THREE.MeshLambertMaterial({ color: 0x2f8f3a })); l.position.y = 4.2; t.add(l);
      } else if (m.leaves === 'palm') {
        const lm = new THREE.MeshLambertMaterial({ color: 0x3fa34d });
        for (let k = 0; k < 6; k++) {
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 2.6), lm);
          const a = k / 6 * Math.PI * 2; leaf.position.set(Math.sin(a) * 1.2, 3.3, Math.cos(a) * 1.2); leaf.rotation.y = a; leaf.rotation.x = 0.35; t.add(leaf);
        }
      } else if (m.leaves === 'pine') {
        const lm = new THREE.MeshLambertMaterial({ color: 0x1f5e3a }), sm = new THREE.MeshLambertMaterial({ color: 0xffffff });
        [[2.4, 2.6], [1.8, 3.8], [1.2, 4.9]].forEach(([r, y], k) => { const cn = new THREE.Mesh(new THREE.ConeGeometry(r, 1.8, 8), lm); cn.position.y = y; t.add(cn); if (k === 2) { const cap = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.6, 8), sm); cap.position.y = 5.7; t.add(cap); } });
      } else {   // dead, burnt branches
        const bm = new THREE.MeshLambertMaterial({ color: 0x2b2222 });
        for (const [rz, ry] of [[0.7, 0], [-0.8, 1.2], [0.6, 2.4]]) { const br = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.8, 0.2), bm); br.position.y = 3.4; br.rotation.set(0, ry, rz); t.add(br); }
      }
      t.traverse(o => { if (o.isMesh) o.castShadow = true; });
    }
    for (const p of PROPS) {   // Christmas tree, candy canes, snowmen... (the reef's own are drawn by LairView)
      if (p.reef) continue;
      const o = makeProp(p);
      if (!o) continue;
      o.position.set(p.x, 0, p.z);
      o.traverse(c => { if (c.isMesh && c.material.blending !== THREE.AdditiveBlending && !c.material.isMeshBasicMaterial) c.castShadow = true; });
      sg.add(o);
      // at night the lamps and the big tree really light up the snow (lamps only on high graphics)
      if (m.night && (p.type === 'bigtree' || (p.type === 'lamp' && this.gfx.shadow >= 4096))) {
        const l = new THREE.PointLight(p.type === 'lamp' ? 0xffc070 : 0xffd9a0, p.type === 'lamp' ? 18 : 60, p.type === 'lamp' ? 13 : 26, 1.6);
        l.position.set(p.x, p.type === 'lamp' ? 3.6 : 7, p.z); sg.add(l);
      }
    }
    this.lair?.buildPond(sg);
    // Christmas gift boxes to open (the host says which are open in every snapshot)
    this.giftObjs = (m.gifts || []).map(([gx, gz], k) => {
      const cols = [['#d62d2d', '#ffd54a'], ['#2f9e4f', '#ffffff'], ['#3d6fd8', '#ffd54a'], ['#b04ad6', '#ffffff'], ['#f2b632', '#d62d2d']][k % 5];
      const o = new THREE.Group(); o.position.set(gx, 0, gz); o.rotation.y = k * 0.7;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), giftMaterial(cols[0], cols[1])); box.position.y = 0.4; box.castShadow = true; o.add(box);
      const bw = bow(cols[1], 0.9); bw.position.y = 0.8; o.add(bw);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: FX_TEX.star, color: 0xfff2a0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.setScalar(0.5); sp.position.y = 1.3; o.add(sp); o.userData.spark = sp;
      sg.add(o);
      return o;
    });
  }

  // ---------- input ----------
  initInput() {
    this.joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 };
    this.look = { id: null, x: 0, y: 0 };
    this.keys = {};
    const cv = this.renderer.domElement;
    const stick = $('stick'), knob = $('knob');
    stick.style.pointerEvents = 'none';
    const R = 60;
    if (isPC) this.initMouse(cv);
    cv.addEventListener('pointerdown', (e) => {
      unlockAudio();
      if (isPC) return;
      if (e.clientX < innerWidth * 0.4 && this.joy.id === null && e.pointerType !== 'mouse') {
        this.joy.id = e.pointerId; this.joy.ox = e.clientX; this.joy.oy = e.clientY;
        stick.style.left = (e.clientX - 70) + 'px'; stick.style.top = (e.clientY - 70) + 'px'; stick.style.bottom = 'auto';
      } else if (this.look.id === null) {
        this.look.id = e.pointerId; this.look.x = e.clientX; this.look.y = e.clientY;
      }
      cv.setPointerCapture?.(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.joy.id) {
        let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.joy.x = dx / R; this.joy.y = -dy / R;
        knob.style.left = (45 + dx) + 'px'; knob.style.top = (45 + dy) + 'px';
      } else if (e.pointerId === this.look.id) {
        const ls = this.scoped ? 0.22 : 1;
        this.yaw -= (e.clientX - this.look.x) * 0.006 * ls;
        this.pitch = Math.max(-0.2, Math.min(1.2, this.pitch + (e.clientY - this.look.y) * 0.004));
        this.fpPitch = Math.max(-1.3, Math.min(1.3, this.fpPitch - (e.clientY - this.look.y) * 0.004 * ls));
        this.look.x = e.clientX; this.look.y = e.clientY;
        this.lastLook = this.time;
      }
    });
    const up = (e) => {
      if (e.pointerId === this.joy.id) {
        this.joy.id = null; this.joy.x = this.joy.y = 0;
        knob.style.left = knob.style.top = '45px';
        stick.style.left = ''; stick.style.top = ''; stick.style.bottom = '';
      }
      if (e.pointerId === this.look.id) this.look.id = null;
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);

    const btn = (el, fn) => el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); unlockAudio(); fn(); });
    btn($('bAtk'), () => this.action('atk'));
    btn($('bItem'), () => { if (this.hasAk()) this.trigger = true; else this.action('use'); });   // AK: hold to fire
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('bItem').addEventListener(ev, () => { this.trigger = false; });
    btn($('bReload'), () => this.akReload());
    btn($('bJump'), () => { this.jumpQueued = true; });
    btn($('bScope'), () => this.toggleScope());
    btn($('bCrouch'), () => this.toggleCrouch());
    btn($('bCar'), () => this.toggleCar());
    btn($('bRod'), () => this.claimRod());
    btn($('bView'), () => { this.fps = !this.fps; localStorage.setItem('view', this.fps ? 'fp' : 'tp'); });
    // admin panel: shown once the host has checked this device's admin key ('adminOk')
    {
      btn($('bAdmin'), () => this.toggleAdmin());
      btn($('adminClose'), () => this.toggleAdmin(false));
      const grid = $('adminItems');
      for (const [k, it] of Object.entries(ITEMS)) {
        const b = document.createElement('button');
        b.innerHTML = `<img src="${it.img}" alt=""><span>${it.name}</span>`;
        btn(b, () => { this.net.send({ t: 'admin', give: k, to: $('adminTo').value }); });
        grid.appendChild(b);
      }
      btn($('adminHeal'), () => this.net.send({ t: 'admin', heal: 1, to: $('adminTo').value }));
      btn($('adminNoCd'), () => this.net.send({ t: 'admin', nocd: this.me && this.me.nc ? 0 : 1 }));   // only ever for yourself
    }

    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      this.keys[e.code] = true;
      if (e.code === 'Space') this.jumpQueued = true;
      if (e.code === 'KeyF' || e.code === 'KeyJ') this.action('atk');
      if (e.code === 'KeyE' || e.code === 'KeyK') { if (this.hasAk()) this.trigger = true; else this.action('use'); }
      if (e.code === 'KeyR' && this.hasAk()) this.akReload();
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.toggleCrouch();
      if (e.code === 'KeyG') this.toggleCar();
      if (e.code === 'KeyH') this.claimRod();
      if (e.code === 'KeyP' && this.isAdmin) this.toggleAdmin();
      if (e.code === 'KeyV') { this.fps = !this.fps; localStorage.setItem('view', this.fps ? 'fp' : 'tp'); }
      const n = '12345'.indexOf(e.key);
      if (n >= 0 && this.vote) { this.myVote = n; this.net.send({ t: 'vote', m: n }); this.lastVoteKey = ''; }   // vote with 1-5
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys[e.code] = false; if (e.code === 'KeyE' || e.code === 'KeyK') this.trigger = false; });
  }

  // PC: click to capture the mouse (pointer lock) then move to look, left click hit, right click item
  initMouse(cv) {
    const locked = () => document.pointerLockElement === cv;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('mousedown', (e) => {
      unlockAudio();
      if (!locked()) { cv.requestPointerLock?.(); return; }
      const rifle = this.me && this.me.it === 'rifle';
      if (this.hasAk()) { if (e.button === 0) this.trigger = true; else if (e.button === 2) this.akReload(); return; }   // AK: hold left to fire, right to reload
      if (e.button === 0) this.action(rifle ? 'use' : 'atk');
      else if (e.button === 2) { if (rifle) this.toggleScope(); else this.action('use'); }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.trigger = false; });
    document.addEventListener('mousemove', (e) => {
      if (!locked()) return;
      const sens = 0.0025 * (this.scoped ? 0.22 : 1);
      this.yaw -= e.movementX * sens;
      this.pitch = Math.max(-0.2, Math.min(1.2, this.pitch + e.movementY * sens));
      this.fpPitch = Math.max(-1.3, Math.min(1.3, this.fpPitch - e.movementY * sens));
      this.lastLook = this.time;
    });
    document.addEventListener('pointerlockchange', () => { $('pcHint').classList.toggle('locked', locked()); });
  }

  // get in when standing next to the tractor, get out while driving (the host decides)
  toggleCar() {
    if (!this.net || !this.me || this.me.dead) return;
    if (!this.driving && this.nearHatch()) { unlockAudio(); this.sendState(); this.net.send({ t: 'bunker' }); return; }
    if (!this.driving && this.nearGift()) { unlockAudio(); this.sendState(); this.net.send({ t: 'openGift' }); return; }
    if (!this.driving && !this.nearTractor()) return;
    unlockAudio();
    this.sendState();
    this.net.send({ t: 'veh' });
  }

  // standing on a bunker hatch ('down') or at the ladder inside ('up')
  nearHatch() {
    const me = this.me, b = this.body.p;
    if (!me || me.dead || me.gb || me.gr || me.sn > 0 || me.pw > 0 || this.nukeAnim) return null;
    if (inBunker(b.x, b.z)) return Math.hypot(b.x - BUNKER_EXIT.x, b.z - BUNKER_EXIT.z) < 2.3 ? 'up' : null;
    for (const [x, z] of HATCHES) if (Math.hypot(b.x - x, b.z - z) < 2 && b.y < HATCH_TOP + 1.1) return 'down';
    return null;
  }

  nearTractor() {
    const t = this.trS, me = this.me;
    if (!t || t.d || t.f || !me || me.dead || me.gb || me.gr || me.sn > 0 || me.pw > 0) return false;
    const b = this.body.p;
    return Math.hypot(b.x - t.p[0], b.z - t.p[2]) < TRACTOR.enterRange - 0.3 && Math.abs(b.y - t.p[1]) < 2.3;
  }

  action(kind) {
    if (!this.net || !this.me || this.me.dead || this.driving || this.me.sn > 0 || this.me.pw > 0) return;   // pawns: walk and jump only
    // standing still -> face where the camera looks so you can aim
    if (Math.hypot(this.inputX || 0, this.inputY || 0) < 0.1) this.ry = this.yaw;
    this.sendState();
    if (kind === 'use' && this.me.it === 'rifle') { this.fireRifle(); return; }
    this.net.send({ t: kind });
    const swordSwing = this.me.it === 'sword';
    if ((kind === 'atk' || swordSwing) && this.me.it !== 'whip') { if (swordSwing) sfx.sword(1); else sfx.punch(); this.punchT = 0.25; }   // the whip has its own sound
    if (kind === 'use' && this.me) {
      const ready = this.me.cd <= 0;
      if (ready && this.me.it === 'phone') sfx.ring();
      if (ready && this.me.it === 'water') sfx.gulp();
      if (ready && this.me.it === 'grapes') { sfx.pop(); setTimeout(sfx.hic, 700); }
      if (ready && this.me.it === 'mask') sfx.sad();
    }
  }

  sendState() {
    const b = this.body;
    const m = { t: 'st', p: [+b.p.x.toFixed(3), +b.p.y.toFixed(3), +b.p.z.toFixed(3)], ry: this.ry, mv: this.mv || 0, g: b.onGround ? 1 : 0, cr: this.crouch ? 1 : 0, sc: this.scoped ? 1 : 0 };
    if (this.driving) m.vr = +this.vry.toFixed(3);
    this.net.send(m);
  }

  // ---------- Rifle ----------
  hasRifle() { return !!this.me && this.me.it === 'rifle' && !this.me.dead && !this.me.gb && !this.driving && !(this.me.pw > 0); }
  toggleScope() { if (this.hasRifle()) { this.scoped = !this.scoped; unlockAudio(); this.sendState(); } }
  toggleCrouch() { if (this.hasRifle()) { this.crouch = !this.crouch; this.sendState(); } }

  // the bullet goes where the centre of the screen points: find that spot from the camera,
  // then send the direction from the eye to it; the host traces the shot
  fireRifle() {
    if (this.time < this.rifleReadyAt || this.me.cd > 0.05) return;
    const it = ITEMS.rifle;
    this.ry = this.yaw;
    this.updateCamera(0);
    const cam = this.camera, o = cam.getWorldPosition(new THREE.Vector3());
    const dir = cam.getWorldDirection(new THREE.Vector3());
    const bodies = [];
    for (const [id, pl] of this.players) {
      if (id === this.localId || pl.s.dead) continue;
      if (pl.s.dv) bodies.push({ id, x: pl.s.p[0], y: pl.s.p[1] + TRACTOR.seat[1] - 0.2, z: pl.s.p[2], h: 1.3 });
      else bodies.push({ id, x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, h: pl.s.cr ? it.crouchHeight : HEIGHT });
    }
    const hit = raycast(o, dir, it.range + 20, bodies);
    const p = o.addScaledVector(dir, hit.t);
    const b = this.body.p;
    const d = [p.x - b.x, p.y - (b.y + (this.crouch ? 1.0 : 1.6)), p.z - b.z];
    this.sendState();
    this.net.send({ t: 'use', d: d.map((v) => +v.toFixed(3)) });
    this.rifleReadyAt = this.time + (this.me.nc ? 0.2 : it.cooldown);
    this.rifleView.shot();   // admin with cooldowns off: rapid fire
    sfx.rifleShot(1);
    if (!this.me.nc) setTimeout(() => sfx.rifleReload(0.9), it.reloadDelay * 1000);
    this.recoil = 1;
  }

  // ---------- AK-47 ----------
  hasAk() { return !!this.me && this.me.it === 'ak' && !this.me.dead && !this.me.gb && !this.driving && !(this.me.pw > 0); }

  akReload() {
    const me = this.me;
    if (!this.hasAk() || me.rl > 0 || this.akLocal >= ITEMS.ak.mag || !(me.ar > 0)) return;
    this.net.send({ t: 'reload' });
  }

  // one shot (called while the trigger is held): aim at the centre of the screen like the rifle
  fireAk() {
    const A = ITEMS.ak, me = this.me;
    if (this.time < this.akNext || me.rl > 0 || me.sn > 0) return;
    if (this.akLocal <= 0) { this.akReload(); return; }
    this.akNext = this.time + A.rate;
    this.akLocal--;
    this.ry = this.yaw;
    this.updateCamera(0);
    const cam = this.camera, o = cam.getWorldPosition(new THREE.Vector3()), dir = cam.getWorldDirection(new THREE.Vector3());
    const bodies = [];
    for (const [id, pl] of this.players) {
      if (id === this.localId || pl.s.dead) continue;
      bodies.push({ id, x: pl.pos.x, y: pl.pos.y, z: pl.pos.z, h: pl.s.cr ? ITEMS.rifle.crouchHeight : HEIGHT });
    }
    const hit = raycast(o, dir, A.range + 20, bodies);
    const p = o.clone().addScaledVector(dir, hit.t), b = this.body.p;
    const d = [p.x - b.x, p.y - (b.y + 1.55), p.z - b.z];
    this.sendState();
    this.net.send({ t: 'use', d: d.map((v) => +v.toFixed(3)) });
    sfx.akShot(0.9);
    // kick: the view climbs a little and wanders sideways while spraying
    const climb = 0.012 + Math.random() * 0.008, side = (Math.random() - 0.5) * 0.012;
    if (this.fps) this.fpPitch = Math.min(1.3, this.fpPitch + climb); else this.pitch = Math.max(-0.2, this.pitch - climb * 0.6);
    this.yaw += side;
    this.fx.shake = Math.max(this.fx.shake, 0.06);
    this.akView.shot();
    const muzzle = this.fps && this.akView.ok ? this.akView.muzzleWorld(new THREE.Vector3(), this.camera) : this.akMuzzle(this.localId);
    if (muzzle) {
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      this.fx.shell(muzzle.clone().addScaledVector(dir, -0.45), right.negate());
    }
  }

  // where a player's AK muzzle is in the world (third person)
  akMuzzle(id) {
    const pl = this.players.get(id);
    const m = pl?.sm.ak?.muzzle;
    return m ? m.getWorldPosition(new THREE.Vector3()) : pl ? new THREE.Vector3(pl.pos.x, pl.pos.y + 1.4, pl.pos.z) : null;
  }

  // ---------- network ----------
  onStatus(s, x) {
    if (s === 'ready') {
      if (this.mode === 'host') this.roomText = `ห้อง: <b>${x}</b> • ส่งรหัสให้เพื่อน`;
      else if (this.mode === 'join') { this.roomText = `ห้อง: <b>${x}</b>`; this.localId = this.net.localId; }
    } else if (s === 'error') {
      this.showCenter('⚠️ ' + x, 5);
      if (this.mode === 'join' && !this.localId) {
        try { sessionStorage.setItem('menuMsg', x); } catch (e) { /* storage off */ }   // still shown on the menu after the reload
        setTimeout(() => location.reload(), 3500);
      }
    } else this.roomText = s;
    this.renderRoom();
  }

  bindWhitelist() {
    if (this.mode !== 'host') return;
    const el = $('board');
    el.classList.add('hostBoard');
    el.onclick = (e) => {
      const row = e.target.closest('[data-wl]');
      if (!row) return;
      const p = this.board?.find(q => q.id === row.dataset.wl);
      if (!p) return;
      const q = p.wl ? `เอา ${p.n} ออกจากไวท์ลิสต์?` : `ให้ ${p.n} อยู่ในไวท์ลิสต์?\n(ระบบกันโปรจะไม่ตรวจ/ไม่เตะคนนี้)`;
      if (confirm(q)) this.net.toggleWhitelist(p.id);
    };
  }

  renderRoom() {
    const el = $('roomInfo');
    let html = this.roomText || (this.mode === 'solo' ? '🤖 โหมดบอท' : '');
    el.innerHTML = html;
    this.bindWhitelist();
    if (this.mode !== 'join') {
      const b = document.createElement('button');
      b.textContent = '+🤖'; b.className = 'small';
      b.style.cssText = 'width:auto;margin:0 0 0 8px;padding:2px 8px;font-size:13px;pointer-events:auto';
      b.onclick = () => this.net.addBot();
      el.appendChild(b);
      el.style.pointerEvents = 'auto';
    }
  }

  onMessage(m) {
    switch (m.t) {
      case 'snap':
        if (m.mi !== undefined) this.buildMap(m.mi);
        this.mapTime = m.mt; this.vote = m.vote;
        this.applySnap(m.ps);
        this.trS = m.tr || null;
        this.pd = m.pd || null; this.bs = m.bs || null; this.gf = m.gf || '';
        break;
      case 'veh':
        this.driving = !!m.on;
        if (m.on) {
          const b = this.body; b.p.x = m.p[0]; b.p.y = m.p[1]; b.p.z = m.p[2];
          b.v.x = b.v.y = b.v.z = 0; b.kb = 0; b.r = TRACTOR.radius; b.step = TRACTOR.stepUp;
          this.vry = this.ry = this.yaw = m.ry; this.vspeed = 0;
          this.scoped = false; this.crouch = false;
        } else { delete this.body.r; delete this.body.step; this.vspeed = 0; }
        break;
      case 'tp': {
        const b = this.body;
        if (inBunker(m.p[0], m.p[2]) && !inBunker(b.p.x, b.p.z)) { this.yaw = this.ry = Math.PI; this.pitch = 0.25; this.fpPitch = 0; }
        b.p.x = m.p[0]; b.p.y = m.p[1]; b.p.z = m.p[2];
        b.v.x = b.v.y = b.v.z = 0; b.kb = 0;
        break;
      }
      case 'launch': {
        const b = this.body; b.v.x = m.v[0]; b.v.y = m.v[1]; b.v.z = m.v[2];
        b.onGround = false; b.kb = 1.0; b.p.y += 0.05; this.launchedAt = this.time;
        break;
      }
      case 'cheat': this.showCenter('⚠️ ตรวจพบการเคลื่อนที่ผิดปกติ', 1.5); break;
      case 'kicked':
        this.showCenter(`🚫 คุณถูกเตะออกจากห้อง\n(${m.reason})`, 30);
        this.net.close();
        setTimeout(() => location.reload(), 5000);
        break;
      case 'newItem':
        if (m.item === 'ak') { this.akView.draw(); this.akLocal = ITEMS.ak.mag; }
        this.showCenter(`ได้ไอเทมใหม่: ${ITEMS[m.item].name}!`, 2.5);
        if (m.claim) { const c = rodClaims(); c.n++; try { localStorage.setItem('rodClaims', JSON.stringify(c)); } catch (e) { /* storage off */ } }
        break;
      case 'adminOk':
        this.isAdmin = true;
        $('bAdmin').classList.remove('hidden');
        this.showCenter('🛠️ คุณเป็นแอดมิน', 2);
        break;
      case 'unlock':
        if (m.k === 'whip') {
          try { localStorage.setItem('whipUnlocked', '1'); } catch (e) { /* storage off */ }
          setTimeout(() => this.showCenter('🪢 ปลดล็อคแส้หนาม!\nต่อไปตายแล้วมีโอกาสสุ่มได้แส้ 7%', 4), 4500);
          break;
        }
        try { localStorage.setItem('rodUnlocked', '1'); } catch (e) { /* storage off */ }
        setTimeout(() => this.showCenter('🎣 ปลดล็อคอาวุธลิมิเต็ด: เบ็ดตกปลา!\nสุ่มได้ 2% ตอนเกิดใหม่ • กดขอเบ็ดได้วันละ 2 ครั้ง', 5), 2500);
        break;
      case 'feed':
        this.feed.unshift({ msg: m.msg, until: this.time + 5 });
        this.feed.length = Math.min(this.feed.length, 5);
        break;
      case 'fx': this.onFx(m); break;
    }
  }

  onFx(m) {
    if (this.lair.onFx(m, this.zone)) return;
    if (m.k === 'center') { if (m.id === this.localId) this.showCenter(m.s, m.sec || 3); return; }
    const cam = this.camera.position;
    const pl = this.players.get(m.id);
    const head = pl ? new THREE.Vector3(pl.pos.x, pl.pos.y + 2.2, pl.pos.z) : null;
    switch (m.k) {
      case 'tnt': this.fx.tnt(m.id, m.p, m.v); break;
      case 'map': this.buildMap(m.i); this.myVote = -1; this.showCenter(`🗺️ ${MAPS[m.i].emoji} ${MAPS[m.i].name}`, 3); break;
      case 'swing':
        if (m.id !== this.localId && pl) sfx.sword(Math.max(0.1, 1 - cam.distanceTo(pl.pos) / 30));
        if (pl && (m.id !== this.localId || !this.fps)) this.fx.swingArc(pl.pos, pl.ry);
        break;
      case 'boom': this.fx.boom(m.id, m.p, cam); break;
      case 'tractorLand': this.fx.thud(m.p, cam); break;
      case 'chess': {
        sfx.teleport();
        for (const id of m.ids) { const o = this.players.get(id); if (o) this.fx.puff([o.pos.x, o.pos.y, o.pos.z]); }
        if (pl) this.fx.puff([pl.pos.x, pl.pos.y, pl.pos.z], 0xffd34d);
        if (m.ids.includes(this.localId)) {
          if (this.nukeAnim) { this.body.p.y = this.nukeAnim.y0; this.nukeAnim = null; }   // the nuke is called off
          this.scoped = false; this.crouch = false;
          this.showCenter(`♟️ ${pl ? pl.s.n : ''} ใช้ King Chess!\nคุณกลายเป็นเบี้ย ${m.time} วิ (เดิน/กระโดดได้อย่างเดียว)`, 3);
        } else if (m.id === this.localId) this.showCenter(`♚ ทุกคนกลายเป็นเบี้ย!\nต่อยเบี้ยแรงขึ้น +${ITEMS.king.punchBonus}`, 3);
        break;
      }
      case 'tractorHit': this.fx.crash(m.p, cam); break;
      case 'lash': case 'ignite': {   // the whip: start its animation and line the cracks up with the sound
        pl?.sm.whip?.play(m.k);
        const vol = pl ? Math.max(0.12, 1 - cam.distanceTo(pl.pos) / 35) : 0.5;
        const cracks = m.k === 'lash' ? [LASH.crack] : [0, 1, 2].map((n) => IGNITE.start + n * IGNITE.each + IGNITE.crack);
        for (const c of cracks) setTimeout(() => sfx.whip(vol), Math.max(0, c - WHIP_SOUND_CRACK) * 1000);
        break;
      }
      case 'wrap': {   // the whip is thrown round a street lamp
        const lamp = new THREE.Vector3(m.p[0], 0, m.p[1]);
        pl?.sm.whip?.play('wrap', lamp);
        if (m.id === this.localId) this.ry = Math.atan2(lamp.x - this.body.p.x, lamp.z - this.body.p.z);
        const vol = pl ? Math.max(0.12, 1 - cam.distanceTo(pl.pos) / 35) : 0.5;
        setTimeout(() => sfx.whip(vol), Math.max(0, WRAP.grab - WHIP_SOUND_CRACK) * 1000);
        break;
      }
      case 'elec': {   // the whip comes back electric
        const vol = pl ? Math.max(0.15, 1 - cam.distanceTo(pl.pos) / 30) : 0.5;
        sfx.electric(vol);
        if (pl) { this.fx.flare(new THREE.Vector3(pl.pos.x, pl.pos.y + 1.2, pl.pos.z), 0x8fe0ff, 3, 0.3); this.fx.light(pl.pos, 0x7fd0ff, 6, 0.5); }
        if (m.id === this.localId) this.showCenter('⚡ แส้ไฟฟ้า! ตีโดนช็อตต่อคนข้างๆ', 2.5);
        break;
      }
      case 'shock': {   // lightning from the whip's tip to the victim and on to the next ones
        const chest = (id) => { const o = this.players.get(id); return o ? new THREE.Vector3(o.pos.x, o.pos.y + 1.1, o.pos.z) : null; };
        let from = pl?.sm.whip?.ready ? pl.sm.whip.tip(new THREE.Vector3()) : chest(m.a);
        for (const id of m.ids) { const to = chest(id); if (from && to) this.fx.bolt(from, to); from = to || from; }
        const d = pl ? cam.distanceTo(pl.pos) : 10;
        sfx.zap(Math.max(0.2, 1 - d / 30));
        if (m.ids.length > 1) sfx.electric(Math.max(0.1, 0.5 - d / 60));
        break;
      }
      case 'ak': {   // a bullet: tracer, muzzle flash and impact (my own: just the tracer and impact)
        const me = m.id === this.localId;
        const from = me && this.fps && this.akView.ok ? this.akView.muzzleWorld(new THREE.Vector3(), this.camera) : this.akMuzzle(m.id);
        if (from) this.fx.bullet(from, new THREE.Vector3(...m.b), m.hit);
        if (!me && pl) {
          pl.sm.akShot();
          const d = cam.distanceTo(pl.pos);
          if (d < 90) sfx.akShot(Math.max(0.08, 0.8 - d / 110));
        } else if (me) pl?.sm.akShot();
        break;
      }
      case 'akReload': {   // the magazine sounds line up with the animation (scaled to the reload time)
        const A = ITEMS.ak, sc = A.reloadTime / (m.empty ? RELOAD_CLIP.lenEmpty : RELOAD_CLIP.len);
        const vol = m.id === this.localId ? 0.9 : pl ? Math.max(0, 0.7 - cam.distanceTo(pl.pos) / 30) : 0;
        if (m.id === this.localId) this.akView.reload(A.reloadTime, !!m.empty);
        if (vol > 0.02) {
          setTimeout(() => sfx.akOut(vol), RELOAD_CLIP.magOut * sc * 1000);
          setTimeout(() => sfx.akIn(vol), RELOAD_CLIP.magIn * sc * 1000);
          if (m.empty) setTimeout(() => sfx.akBolt(vol), RELOAD_CLIP.bolt * sc * 1000);
        }
        break;
      }
      case 'bound':
        if (head) this.fx.floatText(head, '🪢🔥 โดนแส้มัด!', '#ff9a3a');
        if (m.id === this.localId) this.showCenter('🪢🔥 โดนแส้มัด! ขยับไม่ได้', 2);
        break;
      case 'gift': this.openGiftFx(m); break;
      case 'giftBack': { const o = this.giftObjs?.[m.i]; if (o) this.fx.puff([o.position.x, 0, o.position.z], 0xffe28a); break; }
      case 'hatch': {
        const d = Math.min(cam.distanceTo(new THREE.Vector3(...m.p)), pl ? cam.distanceTo(pl.pos) : 99);
        if (m.id === this.localId || d < 25) sfx.hatch(m.id === this.localId ? 1 : Math.max(0.1, 1 - d / 25));
        break;
      }
      case 'shot': {
        // tracer from the shooter's muzzle (or eye) to where the bullet stopped
        let from = m.a;
        if (pl && pl.sm.rifle && pl.sm.group.visible) { const v = pl.sm.rifle.localToWorld(new THREE.Vector3(0, 0.03, 0.8)); from = [v.x, v.y, v.z]; }
        if (m.id === this.localId) { const v = cam.clone().add(new THREE.Vector3(0, -0.15, 0)); if (this.fps || this.scoped) from = [v.x, v.y, v.z]; }
        this.fx.shot(from, m.b, m.hit);
        if (m.id !== this.localId) {
          const d = cam.distanceTo(new THREE.Vector3(...m.a));
          sfx.rifleShot(Math.max(0.15, 1 - d / 140));
          if (d < 30) setTimeout(() => sfx.rifleReload(0.6 * (1 - d / 30)), ITEMS.rifle.reloadDelay * 1000);
        }
        break;
      }
      case 'warn': this.fx.warn(m.id, m.p, m.d, m.time, m.len); break;
      case 'bus': this.fx.bus(m.id, m.p, m.d, m.speed, m.len, cam); break;
      case 'hit':
        if (head) this.fx.floatText(head, '-' + m.n, m.n >= 50 ? '#ff2d2d' : '#ff6b5b');
        if (pl && !(m.id === this.localId && this.fps)) this.fx.hitSpark(new THREE.Vector3(pl.pos.x, pl.pos.y + 1.1, pl.pos.z), m.n >= 20);
        if (m.id === this.localId) { sfx.hit(); this.hurtFlash = 0.3; }
        break;
      case 'immune': if (head) this.fx.floatText(head, 'อมตะ! 🥴', '#b6ff4d'); break;
      case 'say': if (head) this.fx.floatText(head, m.s, '#ffffff'); break;
      case 'nuke':
        if (m.id === this.localId) this.nukeAnim = { t0: this.time, y0: this.body.p.y, total: m.time };
        sfx.siren();
        this.showCenter(`☢️ ${pl ? pl.s.n : ''} กำลังทิ้งนิวเคลียร์!`, m.time);
        break;
      case 'nukeget':
        sfx.nukeSiren();
        this.showCenter(m.id === this.localId ? '☢️ คุณได้นิวเคลียร์!' : `☢️ ${pl ? pl.s.n : ''} ได้นิวเคลียร์!`, 3);
        break;
      case 'nukeboom': {
        // the bomb lands in front of the thrower so they get to watch the mushroom cloud
        const ry = pl ? pl.ry : 0;
        this.fx.nukeBoom([m.p[0] + Math.sin(ry) * 22, m.p[1], m.p[2] + Math.cos(ry) * 22]);
        if (this.zone !== 'surface') {   // underground / underwater: only the rumble gets through
          this.fx.shake = Math.max(this.fx.shake, 1.2); sfx.boom(0.6);
          break;
        }
        const f = $('flash');
        f.style.transition = 'none'; f.style.opacity = '1';
        setTimeout(() => { f.style.transition = 'opacity 0.8s'; f.style.opacity = '0'; }, m.flash * 1000);
        break;
      }
      case 'shave':
        if (head) this.fx.floatText(head, '✂️ โดนโกนหัว!', '#ffe14d');
        sfx.buzz();
        if (m.id === this.localId) this.showCenter('โดนโกนหัว! 😳\nหลบแดด ไปอยู่ใต้ต้นไม้หรือที่ร่ม!', 3);
        break;
      case 'rage': if (m.id === this.localId) { sfx.roar(); this.showCenter('รอดแล้ว! ร่างโมโห 😡', 2.5); } break;
      case 'grab': if (m.b === this.localId) this.showCenter('โดนจับ! 😱', 1.5); break;
    }
  }

  applySnap(ps) {
    const seen = new Set();
    for (const s of ps) {
      seen.add(s.id);
      let pl = this.players.get(s.id);
      if (!pl) {
        pl = { sm: new Stickman(this.scene, s.c, s.n), pos: new THREE.Vector3(...s.p), ry: s.ry };
        this.players.set(s.id, pl);
      }
      if (pl.s && !pl.s.dead && s.dead) this.fx.death(pl.pos, new THREE.Color(s.c).getHex());
      if (pl.s && pl.s.dead && !s.dead) this.fx.respawn(new THREE.Vector3(...s.p), new THREE.Color(s.c).getHex());
      pl.s = s;
      pl.sm.setItem(s.it);
      if (s.id === this.localId) {
        const was = this.me;
        this.me = s;
        if (was && !was.dead && s.dead) this.showCenter('', 0);
      }
    }
    for (const [id, pl] of this.players) if (!seen.has(id)) { pl.sm.dispose(); this.players.delete(id); }
    this.board = ps;
  }

  showCenter(msg, sec) { this.centerMsg = msg; this.centerUntil = this.time + sec; }

  flashScreen(color, sec) {
    const f = $('flash');
    f.style.background = color; f.style.transition = 'none'; f.style.opacity = '0.9';
    setTimeout(() => { f.style.transition = 'opacity 0.8s'; f.style.opacity = '0'; setTimeout(() => { f.style.background = ''; }, 900); }, sec * 1000);
  }

  toggleAdmin(on) {
    const el = $('admin'), show = on ?? el.classList.contains('hidden');
    el.classList.toggle('hidden', !show);
    if (!show) return;
    document.exitPointerLock?.();
    const sel = $('adminTo'), keep = sel.value;
    sel.innerHTML = '';
    for (const [id, pl] of this.players) {
      const o = document.createElement('option');
      o.value = id; o.textContent = (id === this.localId ? '⭐ ' : '') + (pl.s?.n || id);
      sel.appendChild(o);
    }
    sel.value = this.players.has(keep) ? keep : this.localId;
  }

  // ask the host for today's sure fishing rod (2 a day once unlocked)
  claimRod() {
    if (!this.net || !this.me || this.me.dead || !rodUnlocked() || this.me.it === 'rod' || rodClaims().n >= ITEMS.rod.dailyClaims) return;
    this.net.send({ t: 'claimRod' });
  }

  // ---------- per-frame ----------
  loop() {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.time += dt;
    this.updateLocal(dt);
    this.updateTractor(dt);
    this.updatePlayers(dt);
    this.lair.update(dt, this.time, this.zone);
    if (this.giftObjs) this.giftObjs.forEach((o, i) => {   // closed boxes bob and twinkle
      o.visible = (this.gf || '')[i] !== '1';
      o.children[0].position.y = 0.4 + Math.sin(this.time * 2 + i) * 0.04;
      o.userData.spark.material.opacity = 0.4 + 0.4 * Math.sin(this.time * 4 + i * 1.7);
    });
    if (this.nightSky) {
      this.nightSky.visible = this.night && this.zone === 'surface';
      if (this.nightSky.visible) this.nightSky.userData.update(this.time, this.camera, this.renderer.getPixelRatio());
    }
    blink(this.time);
    this.fx.update(dt);
    this.updateCamera(dt);
    this.updateHud();
    this.renderer.render(this.scene, this.camera);
    if (this.gunView && (this.akFp || this.rifleFp)) this.gunView.render(this.renderer);   // the first-person gun over the world
  }

  updateLocal(dt) {
    const me = this.me, b = this.body;
    let ix = this.joy.x, iy = this.joy.y;
    const k = this.keys;
    if (k.KeyW || k.ArrowUp) iy += 1;
    if (k.KeyS || k.ArrowDown) iy -= 1;
    if (k.KeyA || k.ArrowLeft) ix -= 1;
    if (k.KeyD || k.ArrowRight) ix += 1;
    if (k.KeyQ) this.yaw += dt * 2.5;
    if (k.KeyR && !this.hasAk()) this.yaw -= dt * 2.5;
    const il = Math.hypot(ix, iy);
    if (il > 1) { ix /= il; iy /= il; }
    if (me && me.sn > 0 && !this.driving) { ix = iy = 0; this.jumpQueued = false; }   // stunned: no control
    this.inputX = ix; this.inputY = iy;
    if (!me) return;
    if (!this.hasRifle() && (this.scoped || this.crouch)) { this.scoped = false; this.crouch = false; }
    if (this.crouch && this.jumpQueued) { this.crouch = false; this.jumpQueued = false; }   // jump = stand up

    const grabbed = me.gb && this.time - this.launchedAt > 0.6;
    if (this.eatAnim && !me.dead) {   // in the giant fish's mouth, going up
      const e = this.time - this.eatAnim.t0, [x0, y0, z0] = this.eatAnim.base;
      b.p.x = x0; b.p.z = z0; b.p.y = y0 + eatRise(e);
      b.v.x = b.v.y = b.v.z = 0; this.mv = 0;
      if (e > 4) this.eatAnim = null;
    } else if (this.nukeAnim && !me.dead) {
      const e = this.time - this.nukeAnim.t0;
      b.p.y = this.nukeAnim.y0 + nukeHeight(e, ITEMS.nuke);
      b.v.x = b.v.y = b.v.z = 0; this.mv = 0;
      if (e >= this.nukeAnim.total) { b.p.y = this.nukeAnim.y0; this.nukeAnim = null; }
    } else if (me.dead) {
      this.nukeAnim = null; this.eatAnim = null;
      b.v.x = b.v.z = 0; this.mv = 0;
      if (this.driving) { this.driving = false; delete b.r; delete b.step; }
    } else if (this.driving) {
      // stick up/down = gas/reverse, left/right = steer (steering needs the wheels rolling)
      const T = TRACTOR;
      const want = iy > 0.1 ? iy * T.speed : iy < -0.1 ? iy * T.reverse : 0;
      const rate = Math.sign(want - this.vspeed) === Math.sign(this.vspeed) || !want ? T.accel : T.brake;
      this.vspeed += Math.max(-rate * dt, Math.min(rate * dt, want - this.vspeed));
      if (!want && Math.abs(this.vspeed) < 0.3) this.vspeed = 0;
      const grip = Math.min(1, Math.abs(this.vspeed) / 3) * Math.sign(this.vspeed);
      this.vry -= ix * T.turn * dt * grip;
      const fx = Math.sin(this.vry), fz = Math.cos(this.vry);
      b.v.x = fx * this.vspeed; b.v.z = fz * this.vspeed;
      stepBody(b, dt);
      this.vspeed = b.v.x * fx + b.v.z * fz;   // a wall stops it
      this.ry = this.vry; this.mv = 0;
      // the camera swings round behind the tractor while it drives (unless you are looking around)
      if (Math.abs(this.vspeed) > 1 && this.look.id === null && this.time - (this.lastLook || -9) > 1.2) {
        let d = this.vry - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        this.yaw += d * Math.min(1, dt * 1.8);
      }
    } else if (grabbed) {
      const g = this.players.get(me.gb);
      if (g) {
        const fx = Math.sin(g.ry), fz = Math.cos(g.ry);
        b.p.x = g.pos.x + fx * 1.6; b.p.y = g.pos.y + 2.2; b.p.z = g.pos.z + fz * 1.6;
      }
      b.v.x = b.v.y = b.v.z = 0; b.kb = 0; this.mv = 0;
    } else {
      const buffed = me.wb > 0, drunk = me.db > 0;
      const speed = BASE_SPEED * (buffed ? ITEMS.water.speedMul : 1) * (me.rg > 0 ? ITEMS.mask.speedMul : 1) * (me.sd > 0 ? 0.4 : 1) * (this.crouch ? ITEMS.rifle.crouchSpeed : 1);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
      let mx = fx * iy - fz * ix, mz = fz * iy + fx * ix;
      if (drunk && (mx || mz)) { // wobbly drunk walking
        const a = Math.sin(this.time * 1.7) * 0.7, c = Math.cos(a), s = Math.sin(a);
        [mx, mz] = [mx * c - mz * s, mx * s + mz * c];
      }
      if (b.kb > 0) {
        b.kb -= dt;
        b.v.x += (mx * speed - b.v.x) * dt * 0.8;
        b.v.z += (mz * speed - b.v.z) * dt * 0.8;
        if (b.onGround && b.kb < 0.7) b.kb = 0;
      } else if (b.onGround) {
        b.v.x = mx * speed; b.v.z = mz * speed;
      } else {
        b.v.x += (mx * speed - b.v.x) * Math.min(1, dt * 6);
        b.v.z += (mz * speed - b.v.z) * Math.min(1, dt * 6);
      }
      if (this.jumpQueued && b.onGround) {
        b.v.y = JUMP_V * (buffed ? Math.sqrt(ITEMS.water.jumpMul) : 1);
        b.onGround = false;
      }
      if (this.fps || this.scoped) this.ry = this.yaw;   // first person: body faces where you look
      else if (mx || mz) {
        const want = Math.atan2(mx, mz);
        let d = want - this.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
        this.ry += d * Math.min(1, dt * 12);
      }
      // the whirlpool turns you round and round (and a nuke can't go in: it pushes you out)
      const P = pond();
      if (P && this.pd && this.pd[0] && inPond(b.p.x, b.p.z) && b.p.y < 1.5) {
        const dx = b.p.x - P.x, dz = b.p.z - P.z, d = Math.hypot(dx, dz) || 1;
        if (me.it === 'nuke') { b.p.x += dx / d * 5 * dt; b.p.z += dz / d * 5 * dt; }
        else { b.p.x += (-dz / d * 1.1 - dx / d * 0.25) * dt; b.p.z += (dx / d * 1.1 - dz / d * 0.25) * dt; }
      }
      stepBody(b, dt);
      const tr = this.tractor;
      if (tr.ready) pushOutOfTractor(b.p, { x: tr.pos.x, y: tr.pos.y, z: tr.pos.z, ry: tr.ry }, TRACTOR.half, TRACTOR.height);
      const bs = this.bs;
      if (bs && !bs.sk.startsWith('d') && this.zone === 'reef') pushOutOfFish(b.p, bs.p[0], bs.p[1], bs.p[2], bs.ry);
      this.mv = Math.hypot(b.v.x, b.v.z) / BASE_SPEED;
    }
    if (this.trigger && this.hasAk()) this.fireAk();   // AK: keeps firing while the trigger is held
    this.jumpQueued = false;
    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT = 1 / 20; this.sendState(); }
  }

  // tractor: follows the host's snapshot, or my own driving when I am in it
  updateTractor(dt) {
    const tr = this.tractor, t = this.trS, o = tr.obj;
    if (!t) { o.visible = false; tr.ready = false; engineSound(0); return; }
    const prev = tr.pos.clone();
    if (this.driving) {
      tr.pos.set(this.body.p.x, this.body.p.y, this.body.p.z); tr.ry = this.vry; tr.rx = tr.rz = 0;
    } else {
      const want = new THREE.Vector3(t.p[0], t.p[1], t.p[2]);
      if (!tr.ready || tr.pos.distanceTo(want) > 12) tr.pos.copy(want);
      else tr.pos.lerp(want, Math.min(1, dt * 12));
      let d = t.r[1] - tr.ry; d = Math.atan2(Math.sin(d), Math.cos(d));
      tr.ry += d * Math.min(1, dt * 12);
      tr.rx += (t.r[0] - tr.rx) * Math.min(1, dt * 12); tr.rz += (t.r[2] - tr.rz) * Math.min(1, dt * 12);
    }
    tr.speed += ((tr.ready ? Math.hypot(tr.pos.x - prev.x, tr.pos.z - prev.z) / Math.max(dt, 1e-3) : 0) - tr.speed) * Math.min(1, dt * 4);
    tr.ready = true;
    o.visible = true;
    o.position.copy(tr.pos);
    o.rotation.set(tr.rx, tr.ry, tr.rz, 'YXZ');
    o.userData.blob.visible = !t.f && tr.pos.y - groundAt(tr.pos.x, tr.pos.z, tr.pos.y + 0.5) < 0.6;
    // engine sound while somebody drives it: louder close by, higher when fast
    if (t.d && !(this.me && this.me.dead && t.d === this.localId)) {
      const dist = this.camera.position.distanceTo(tr.pos);
      engineSound(Math.max(0, 1 - dist / 55) * 0.8, 0.85 + Math.min(1, tr.speed / TRACTOR.speed) * 0.45);
    } else engineSound(0);
  }

  // where a driver sits: the seat, turned with the tractor
  seatPos(out) {
    const tr = this.tractor, [sx, sy, sz] = TRACTOR.seat;
    return out.set(sx, sy, sz).applyEuler(new THREE.Euler(tr.rx, tr.ry, tr.rz, 'YXZ')).add(tr.pos);
  }

  updatePlayers(dt) {
    const myZone = this.zone = zoneAt(this.body.p.x, this.body.p.z);
    if (this.bunkerGroup) { this.bunkerGroup.visible = myZone === 'bunker'; this.surfaceGroup.visible = myZone === 'surface'; }
    if (this.tractor.obj) this.tractor.obj.visible = this.tractor.obj.visible && myZone === 'surface';
    // underwater the sky turns into deep blue water
    const reef = myZone === 'reef', bg = reef ? 0x0b4c78 : this.mapSky;
    if (this.scene.background.getHex() !== bg) {
      this.scene.background.setHex(bg); this.scene.fog.color.setHex(reef ? 0x0f5d8c : this.mapSky);
      this.scene.fog.near = reef ? 6 : this.mapFog; this.scene.fog.far = reef ? 62 : this.mapFog + 70;
    }
    for (const [id, pl] of this.players) {
      const s = pl.s;
      const isMe = id === this.localId;
      if (isMe) {
        pl.pos.set(this.body.p.x, this.body.p.y, this.body.p.z);
        pl.ry = this.ry;
      } else {
        const tx = s.p[0], ty = s.p[1], tz = s.p[2];
        const d = Math.hypot(tx - pl.pos.x, ty - pl.pos.y, tz - pl.pos.z);
        if (d > 12) pl.pos.set(tx, ty, tz);
        else pl.pos.lerp(new THREE.Vector3(tx, ty, tz), Math.min(1, dt * 14));
        let dr = s.ry - pl.ry; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        pl.ry += dr * Math.min(1, dt * 12);
      }
      const st = isMe ? { ...s, mv: this.mv, g: this.body.onGround, cr: this.crouch ? 1 : 0, sc: this.scoped ? 1 : 0, dv: this.driving ? 1 : 0 } : { ...s };
      if (st.dv && this.tractor.ready && !st.dead) {   // drivers sit in the seat
        this.seatPos(pl.sm.group.position);
        pl.sm.group.rotation.set(this.tractor.rx, this.tractor.ry, this.tractor.rz, 'YXZ');
        st.g = 1; st.mv = 0;
      } else {
        pl.sm.group.position.copy(pl.pos);
        pl.sm.group.rotation.set(0, pl.ry, 0);
      }
      // camouflage: crouched and still with the rifle for a moment -> blend into the block underneath
      const still = st.cr && st.it === 'rifle' && !st.dead && (st.mv || 0) < 0.05 && st.g;
      pl.still = still ? (pl.still || 0) + dt : 0;
      pl.camo = (pl.camo || 0) + ((pl.still > ITEMS.rifle.camoDelay ? 1 : 0) - (pl.camo || 0)) * Math.min(1, dt * 3);
      if (pl.camo > 0.01) { st.camo = pl.camo; st.camoColor = surfaceColor(pl.pos.x, pl.pos.y, pl.pos.z); }
      pl.sm.update(dt, st, !isMe);
      this.whipFx(pl, st, isMe);
      if (!isMe && zoneAt(pl.pos.x, pl.pos.z) !== myZone) { pl.sm.group.visible = false; pl.sm.itemSprite.visible = false; if (pl.sm.rod) pl.sm.rod.visible = false; if (pl.sm.whip) pl.sm.whip.show = false; }   // other side of the bunker walls / under the ice
      if (isMe && (this.fps || this.scoped) && !s.dead && !this.driving) { pl.sm.group.visible = false; pl.sm.itemSprite.visible = false; if (pl.sm.rod) pl.sm.rod.visible = false; }   // first person: only the hand-held one
    }
  }

  // a gift box opens: the box bursts into confetti and what was inside pops out
  openGiftFx(m) {
    const o = this.giftObjs?.[m.i];
    if (!o) return;
    const at = o.position.clone(); at.y += 0.6;
    o.visible = false;
    this.fx.burst(at, 30, { tex: 'star', speed: [3, 7], life: [0.6, 1.1], size: [0.35, 0.1], color: [[0xff4d4d, 0xffd23f, 0x4dff7a, 0x3fa9ff, 0xff6ad5][Math.floor(Math.random() * 5)], 0xffffff], add: true, gravity: 6, up: 0.6 });
    this.fx.puff([at.x, 0, at.z], 0xfff0c0);
    const label = { none: '💨 ว่างเปล่า...', burger: `🍔 เบอร์เกอร์ +${GIFTS.heal.burger}`, pizza: `🍕 พิซซ่า +${GIFTS.heal.pizza}`, fish: `🐟 ปลาสด +${GIFTS.heal.fish}`, whip: '🪢 แส้หนาม!!' }[m.c];
    this.fx.floatText(at.clone().setY(at.y + 1.4), label, m.c === 'whip' ? '#ffb340' : m.c === 'none' ? '#cccccc' : '#7dff7a');
    if (m.c === 'fish') this.lair.smallFish(o.position);
    if (m.c === 'whip') { this.fx.light(at, 0xffb040, 8, 0.6); sfx.fanfare(); }
    else sfx.pop?.();
    if (m.id === this.localId && m.c === 'whip') this.showCenter('🎁 ได้แส้หนาม! (0.5%)\nปุ่มต่อย = ฟาด • ปุ่มไอเทม = ฟาดพื้นให้ไฟลุก', 4);
  }

  nearGift() {
    const me = this.me, b = this.body.p;
    if (!me || me.dead || me.pw > 0 || !this.giftObjs || this.zone !== 'surface') return false;
    return this.giftObjs.some((o) => o.visible && Math.hypot(o.position.x - b.x, o.position.z - b.z) < GIFTS.range - 0.2 && b.y < 2);
  }

  // fire on burning people, flames along a burning whip, and the whip's cracks
  whipFx(pl, st, isMe) {
    const fx = this.fx, vis = pl.sm.group.visible || isMe;
    if (st.bn > 0 && !st.dead && vis && zoneAt(pl.pos.x, pl.pos.z) === this.zone) {
      const n = st.bh ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const at = new THREE.Vector3(pl.pos.x + (Math.random() - 0.5) * 0.5, pl.pos.y + 0.2 + Math.random() * 1.5, pl.pos.z + (Math.random() - 0.5) * 0.5);
        fx.spawn({ pos: at, vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 1.8 + Math.random() * 1.5, (Math.random() - 0.5) * 0.6), life: 0.45 + Math.random() * 0.25, size: [st.bh ? 0.9 : 0.6, 0.1], color: [0xffe08a, 0xff2a00], add: true });
      }
      if (Math.random() < (st.bh ? 0.25 : 0.08)) fx.spawn({ tex: 'smoke', pos: new THREE.Vector3(pl.pos.x, pl.pos.y + 1.6, pl.pos.z), vel: new THREE.Vector3(0, 1.5, 0), life: 1, size: [0.6, 1.6], color: 0x555555, opacity: [0.5, 0] });
    }
    if (st.sw === 'shock' && st.sn > 0 && vis) {
      fx.spawn({ tex: 'star', pos: new THREE.Vector3(pl.pos.x + (Math.random() - 0.5) * 0.6, pl.pos.y + Math.random() * 1.8, pl.pos.z + (Math.random() - 0.5) * 0.6), life: 0.15, size: [0.45, 0.05], color: [0xffffff, 0x6fd8ff], add: true });
    }
    const w = pl.sm.whip;
    if (!w || !w.ready) return;
    if (!w.onCrack) {
      w.onCrack = (tip, n) => {
        if (!w.visible) return;
        const p = tip.clone(), fire = w.fire > 0.5 || (w.act === 'ignite' && n === 2);
        if (n === 'grab') { fx.burst(p, 14, { tex: 'star', speed: [2, 6], life: [0.2, 0.4], size: [0.4, 0.05], color: [0xffffff, 0x8fe0ff], add: true }); fx.flare(p, 0xbfefff, 2, 0.15); return; }
        if (n === 'release') {   // pulled off the lamp, crackling with electricity
          for (let i = 0; i < 4; i++) { const a = w.randomPoint(new THREE.Vector3()); fx.bolt(a, a.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2)), 0.25); }
          fx.light(p, 0x7fd0ff, 8, 0.4);
          return;
        }
        fx.burst(p, 8, { tex: 'star', speed: [2, 6], life: [0.15, 0.3], size: [0.4, 0.05], color: [0xffffff, fire ? 0xff7a1a : 0xd8e8ff], add: true });
        fx.flare(p, fire ? 0xffa040 : 0xffffff, 1.2, 0.1);
        if (w.act === 'ignite') {   // cracking the ground: a ring of snow, and on the last one the whip catches fire
          fx.groundRing(p, n === 2 ? 0xffa040 : 0xffffff, 2.2, 0.4, 0.2, 0.8);
          fx.burst(p.clone().setY(p.y + 0.2), 6, { tex: 'smoke', speed: [1, 3], life: [0.5, 0.8], size: [0.6, 1.5], color: 0xeef3fa, opacity: [0.7, 0], drag: 2, up: 0.3 });
          if (n === 2) { for (let i = 0; i < 20; i++) fx.spawn({ pos: w.randomPoint(new THREE.Vector3()), vel: new THREE.Vector3(0, 2.5, 0), life: 0.6, size: [0.8, 0.1], color: [0xffe08a, 0xff3000], add: true }); fx.light(p, 0xff7a20, 6, 0.4); }
        }
      };
    }
    if (w.elec > 0.05 && w.visible) {   // sparks crawling along the electric lash, now and then a little arc
      for (let i = 0; i < 2; i++) fx.spawn({ tex: 'star', pos: w.randomPoint(new THREE.Vector3()), vel: new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2), life: 0.15, size: [0.35 * w.elec, 0.05], color: [0xffffff, 0x6fd8ff], add: true });
      if (Math.random() < 0.06) { const a = w.randomPoint(new THREE.Vector3()); fx.bolt(a, a.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2)), 0.12); }
    }
    if (w.fire > 0.05 && w.visible) {   // flames along the burning lash
      for (let i = 0; i < 2; i++) fx.spawn({ pos: w.randomPoint(new THREE.Vector3()), vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.2 + Math.random(), (Math.random() - 0.5) * 0.4), life: 0.35, size: [0.4 * w.fire, 0.05], color: [0xffe08a, 0xff2a00], add: true });
    }
  }

  updateMapHud() {
    const m = MAPS[this.mapIndex];
    const t = Math.max(0, Math.ceil(this.mapTime || 0));
    const txt = m ? `${m.emoji} ${m.name} • เปลี่ยนแมพใน ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '';
    if (txt !== this.lastMapTxt) { $('mapInfo').textContent = txt; this.lastMapTxt = txt; }
    const v = this.vote;
    $('vote').classList.toggle('hidden', !v);
    if (!v) { this.myVote = -1; return; }
    const title = `🗳️ โหวตแมพถัดไป • ${Math.max(0, Math.ceil((this.mapTime || 0)))} วิ`;
    if (title !== this.lastVoteTitle) { $('voteTitle').textContent = title; this.lastVoteTitle = title; }
    const key = v.join(',') + '|' + this.myVote;
    if (key === this.lastVoteKey) return;
    this.lastVoteKey = key;
    const box = $('voteBtns');
    box.innerHTML = '';
    MAPS.forEach((mp, i) => {
      const b = document.createElement('button');
      b.className = i === this.myVote ? 'mine' : '';
      b.innerHTML = `<b>${isPC ? `[${i + 1}] ` : ''}${mp.emoji} ${v[i]}</b>${mp.name}`;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.myVote = i; this.net.send({ t: 'vote', m: i }); this.lastVoteKey = ''; });
      box.appendChild(b);
    });
  }

  updateViewModel(dt) {
    const me = this.me, vm = this.viewModel;
    vm.visible = this.fps && !!me && !me.dead && !this.scoped && !this.driving && !(me.pw > 0);
    this.akFp = vm.visible && me.it === 'ak';
    this.rifleFp = vm.visible && me.it === 'rifle';
    this.gunView = this.akFp ? this.akView : this.rifleFp ? this.rifleView : null;
    if (this.gunView) {
      vm.visible = false;
      this.gunView.setColor(me.rg > 0 ? '#111111' : (this.players.get(this.localId)?.s.c || '#ffffff'));   // arms in my colour (black in rage form)
      this.gunView.update(dt, this.camera);
    }
    this.recoil = Math.max(0, this.recoil - dt * 5);
    if (!vm.visible) return;
    const rifle = me.it === 'rifle';
    this.vmRifle.visible = rifle;
    this.vmArm.visible = !rifle; this.vmArm.parent.children[1].visible = !rifle;   // arm + fist
    if (this.vmItemKind !== me.it) { this.vmItem.material.map = itemTextures[me.it]; this.vmItem.material.needsUpdate = true; this.vmItemKind = me.it; }
    const rod = me.it === 'rod' && !me.gr;
    this.vmRod.visible = rod;
    if (rod) {   // leaning forward; swung back and over when casting
      let tilt = -0.55;
      if (me.act === 'cast') { const k = 1 - Math.min(1, (me.at || 0) / 0.8); tilt = k < 0.35 ? -0.55 - k / 0.35 * 1.0 : -1.55 + Math.min(1, (k - 0.35) / 0.25) * 1.9; }
      this.vmRod.rotation.set(tilt, 0, -0.15);
      for (const d of this.vmRod.userData.dangle) d.visible = me.act !== 'cast';
    }
    this.vmItem.visible = !rifle && !rod && me.it !== 'whip' && !(me.it === 'mask' && me.mk > 0) && !me.gr;
    this.vmItem.material.rotation = me.it === 'sword' ? (this.punchT > 0 ? -0.6 + (0.25 - this.punchT) * 8 : 0.5) : 0;
    this.vmArmMat.color.set(me.rg > 0 ? 0x111111 : (this.players.get(this.localId)?.s.c || '#fff'));
    this.vmArm.scale.y = me.wb > 0 ? 1.8 : 1;
    const big = me.it === 'nuke';
    this.vmItem.scale.setScalar(big ? 0.45 : me.it === 'sword' ? 0.3 : 0.19);
    this.vmItem.position.set(big ? -0.12 : -0.03, big ? -0.02 : 0.08, -0.02);
    this.punchT = Math.max(0, this.punchT - dt);
    const bob = Math.sin(this.time * 9) * Math.min(1, this.mv || 0) * 0.02;
    let x = 0.34, y = -0.3 + bob, z = -0.7;
    if (me.it === 'sword' && this.punchT > 0) { const k = 1 - this.punchT / 0.25; x = 0.35 - k * 0.5; y = -0.05 - k * 0.3; z = -0.75; }
    else if (this.punchT > 0 || me.act === 'punch') { z = -0.95; x = 0.12; y = -0.2; }
    if (me.act === 'call') { x = 0.18; y = -0.05; z = -0.4; }
    if (me.act === 'drink' || me.act === 'eat' || me.act === 'wear') { x = 0.02; y = -0.12 + Math.sin(this.time * 12) * 0.02; z = -0.35; }
    if (me.act === 'drop') { y = -0.5; }
    if (me.act === 'shave') { x = 0.15 + Math.sin(this.time * 50) * 0.01; y = -0.15; z = -0.5; }
    if (me.gr) { x = 0; y = -0.1; z = -1.0; }
    if (rifle) { x = 0.24; y = -0.24 + bob; z = -0.5 + this.recoil * 0.08; }
    this.vmRifle.rotation.x = -this.recoil * 0.25;
    vm.position.x += (x - vm.position.x) * Math.min(1, dt * 18);
    vm.position.y += (y - vm.position.y) * Math.min(1, dt * 18);
    vm.position.z += (z - vm.position.z) * Math.min(1, dt * 18);
  }

  updateCamera(dt) {
    const p = this.body.p;
    const me = this.me;
    this.updateViewModel(dt);
    // scope zoom
    const fov = this.scoped ? ITEMS.rifle.zoomFov : 65;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 14 || 1);
      this.camera.updateProjectionMatrix();
    }
    this.eyeH += ((this.crouch ? 1.05 : 1.62) - this.eyeH) * Math.min(1, dt * 10);
    if ((this.fps || this.scoped) && !(me && me.dead) && !this.nukeAnim && !this.eatAnim && !this.driving) {
      const cam = this.camera;
      cam.rotation.order = 'YXZ';
      cam.position.set(p.x + Math.sin(this.yaw) * 0.12, p.y + this.eyeH, p.z + Math.cos(this.yaw) * 0.12);
      cam.rotation.set(this.fpPitch + this.recoil * (this.scoped ? 0.03 : 0.06), this.yaw + Math.PI, me && me.db > 0 ? Math.sin(this.time * 1.3) * 0.12 : 0);
      if (this.fx.shake > 0) { const k = this.fx.shake; cam.position.x += (Math.random() - 0.5) * k; cam.position.y += (Math.random() - 0.5) * k; }
      if (this.night) this.sun.position.set(p.x - 40, 46, p.z - 40); else this.sun.position.set(p.x + 30, 50, p.z + 20);
      this.sun.target.position.set(p.x, 0, p.z);
      return;
    }
    const dist = this.nukeAnim || this.eatAnim ? 14 : this.zone === 'reef' && !this.fps ? 7.5 : this.driving ? 10 : me && me.wb > 0 ? 7.5 : 6;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const lift = this.driving ? 2.6 : 1.6;
    const target = new THREE.Vector3(p.x, p.y + lift, p.z);
    const want = new THREE.Vector3(p.x - fx * dist * cp, p.y + lift + dist * sp, p.z - fz * dist * cp);
    if (want.y < 0.3) want.y = 0.3;
    // pull the camera in front of walls/boxes so the player stays visible
    const dir = want.clone().sub(target), len = dir.length(); dir.divideScalar(len);
    for (let d = 0.6; d < len; d += 0.25) {
      const px = target.x + dir.x * d, py = target.y + dir.y * d, pz = target.z + dir.z * d;
      if (BOXES.some(k => Math.abs(px - k.x) < k.w / 2 + 0.2 && Math.abs(pz - k.z) < k.d / 2 + 0.2 && py > k.y - 0.2 && py < k.y + k.h + 0.2)) {
        want.copy(target).addScaledVector(dir, Math.max(0.6, d - 0.4));
        break;
      }
    }
    this.camera.position.lerp(want, Math.min(1, dt * 12));
    this.camera.lookAt(target);
    if (me && me.db > 0) this.camera.rotation.z += Math.sin(this.time * 1.3) * 0.12; // drunk camera
    if (this.fx.shake > 0) {
      const s = this.fx.shake;
      this.camera.position.x += (Math.random() - 0.5) * s; this.camera.position.y += (Math.random() - 0.5) * s;
    }
    if (this.night) this.sun.position.set(p.x - 40, 46, p.z - 40); else this.sun.position.set(p.x + 30, 50, p.z + 20);
    this.sun.target.position.set(p.x, 0, p.z);
  }

  updateHud() {
    const me = this.me;
    if (!me) return;
    $('hpBar').style.width = me.hp + '%';
    $('hpBar').style.background = me.hp > 50 ? 'linear-gradient(#5f5,#2b2)' : me.hp > 25 ? 'linear-gradient(#fd5,#c90)' : 'linear-gradient(#f66,#c22)';
    $('hpText').textContent = Math.ceil(me.hp);

    const buffs = [];
    if (me.wb > 0) buffs.push(`💧 น้ำสิงห์ กระโดด x5 มือยาว • ${Math.ceil(me.wb)}s`);
    if (me.db > 0) buffs.push(`🥴 เมา (อมตะ) • ${Math.ceil(me.db)}s`);
    if (me.sd > 0) buffs.push(`😢 เศร้า... (รอด 30%) • ${me.sd.toFixed(1)}s`);
    if (me.rg > 0) buffs.push(`😡 ร่างโมโห ต่อย 20 วิ่งไว • หน้ากากหล่นใน ${Math.ceil(me.rg)}s`);
    if (me.it === 'nuke' && !me.dead) buffs.push('☢️ ถือนิวเคลียร์ • ระวังโดนตี!');
    if (me.sh > 0) buffs.push(me.sun ? `🥵 โดนโกนหัว อายแดด! -4/วิ หาที่ร่ม • ${Math.ceil(me.sh)}s` : `😳 โดนโกนหัว • อยู่ในร่ม ปลอดภัย • ${Math.ceil(me.sh)}s`);
    if (me.rr > 0) buffs.push(`💚 รีเลือดไว • ${Math.ceil(me.rr)}s`);
    if (me.pw > 0) buffs.push(`♟️ เป็นเบี้ย • เดิน/กระโดดได้อย่างเดียว • ${Math.ceil(me.pw)}s`);
    if (me.kg > 0) buffs.push(`♚ King • ต่อยเบี้ยแรงขึ้น +${ITEMS.king.punchBonus} • ${Math.ceil(me.kg)}s`);
    if (inBunker(this.body.p.x, this.body.p.z) && !me.dead) buffs.push('☢️ อยู่ในบังเกอร์ • นิวเคลียร์ทำอะไรไม่ได้');
    if (this.eatAnim) buffs.push('🐟 โดนปลายักษ์คาบ!');
    if (me.wf > 0) buffs.push(`🔥 แส้ติดไฟ • ตีติดไฟ • ${Math.ceil(me.wf)}s`);
    if (me.we > 0) buffs.push(`⚡ แส้ไฟฟ้า • ช็อตต่อคนข้างๆ • ${Math.ceil(me.we)}s`);
    if (me.bd > 0) buffs.push(`🪢 โดนแส้มัด! • ${me.bd.toFixed(1)}s`);
    else if (me.bn > 0) buffs.push(me.bh ? '🔥🔥 ไฟไหม้หนัก!' : '🔥 ไฟไหม้!');
    const P = pond(), pd = this.pd;
    if (P && pd && pd[0] && inPond(this.body.p.x, this.body.p.z) && !me.dead) {
      buffs.push(me.it === 'nuke' ? '☢️ ถือนิวเคลียร์ลงน้ำวนไม่ได้' : pd[3] > 0 ? `🌀 ดำลงไปสู้บอสใน ${Math.ceil(pd[3])} วิ (มีคนเพิ่มจะนับใหม่)` : `🌀 รอเพื่อนอีกคน (${pd[2]}/${POND.minPlayers})`);
    }
    // boss bar
    const bs = this.bs, inReef = this.zone === 'reef';
    $('bossBar').classList.toggle('hidden', !(bs && inReef));
    if (bs && inReef) {
      const key = `${bs.hp}|${bs.tl}|${me.lv}`;
      if (key !== this.lastBossKey) {
        this.lastBossKey = key;
        $('bossHp').style.width = (bs.hp / BOSS.hp * 100) + '%';
        $('bossHpText').textContent = `${bs.hp} / ${BOSS.hp}`;
        $('bossTime').textContent = `⏱ ${Math.floor(bs.tl / 60)}:${String(bs.tl % 60).padStart(2, '0')}`;
        $('bossLives').textContent = me.lv ? (BOSS.lives > 1 ? `ชีวิต ${'❤️'.repeat(me.lv)}${'🖤'.repeat(Math.max(0, BOSS.lives - me.lv))}` : '❤️ ชีวิตเดียว • ตายแล้วโดนเตะออก') : '';
      }
    }
    if (this.isAdmin) {
      const t = me.nc ? '⏱️ คูลดาวน์อาวุธของฉัน: ปิดอยู่ (ใช้รัวได้)' : '⏱️ คูลดาวน์อาวุธของฉัน: เปิดอยู่';
      if (t !== this.lastNoCd) { $('adminNoCd').textContent = t; $('adminNoCd').classList.toggle('on', !!me.nc); this.lastNoCd = t; }
      if (me.nc) buffs.push('⏱️ ไม่มีคูลดาวน์ (แอดมิน)');
    }
    const canClaim = rodUnlocked() && !me.dead && me.it !== 'rod' && rodClaims().n < ITEMS.rod.dailyClaims;
    $('bRod').classList.toggle('hidden', !canClaim);
    if (canClaim) { const left = ITEMS.rod.dailyClaims - rodClaims().n, txt = `${isPC ? 'H ' : ''}ขอเบ็ด ${left}`; if (txt !== this.lastRodTxt) { $('bRod').querySelector('span').textContent = txt; this.lastRodTxt = txt; } }
    if (this.driving) buffs.push(`🚜 กำลังขับรถไถ • ${isPC ? 'กด G' : 'กดปุ่ม 🚜'} เพื่อลง`);
    if (this.hasRifle()) {
      const camo = this.players.get(this.localId)?.camo || 0;
      if (this.crouch) buffs.push(camo > 0.7 ? '🫥 พรางตัวอยู่ (หมอบนิ่งๆ)' : '🧎 หมอบ • อยู่นิ่งๆ เพื่อพรางตัว');
      if (me.cd > 0 || this.time < this.rifleReadyAt) buffs.push('🔄 กำลังรีโหลด...');
    }
    const bh = buffs.map(b => `<div>${b}</div>`).join('');
    if (bh !== this.lastBuffs) { $('buffs').innerHTML = bh; this.lastBuffs = bh; }

    const it = ITEMS[me.it];
    if (this.lastItem !== me.it) { $('itemImg').src = it.img; $('itemName').textContent = it.name; this.lastItem = me.it; }
    $('itemCd').style.display = me.cd > 0 ? 'flex' : 'none';
    $('itemCd').textContent = me.cd > 0 ? Math.ceil(me.cd) : '';
    $('bAtk').textContent = me.gr ? '🤾' : me.wb > 0 ? '✊' : me.it === 'sword' ? '🗡️' : me.it === 'whip' ? '🪢' : '👊';
    const rifle = this.hasRifle();
    document.body.classList.toggle('rifle', rifle);
    const hatch = !this.driving && this.nearHatch();
    const gift = !this.driving && !hatch && this.nearGift();
    const near = hatch || gift || (!this.driving && this.nearTractor());
    document.body.classList.toggle('drive', this.driving);
    document.body.classList.toggle('pawn', me.pw > 0 && !me.dead);
    document.body.classList.toggle('nearCar', !!near);
    document.body.classList.toggle('nearHatch', !!hatch);
    const carTxt = (isPC ? 'G ' : '') + (hatch === 'down' ? '⬇️ ลงบังเกอร์' : hatch === 'up' ? '⬆️ ขึ้นข้างบน' : gift ? 'เปิดกล่อง' : this.driving ? 'ลงรถ' : 'ขึ้นรถ');
    if (carTxt !== this.lastCarTxt) { $('bCar').querySelector('span').textContent = carTxt; $('bCar').firstChild.textContent = hatch ? '☢️' : gift ? '🎁' : '🚜'; this.lastCarTxt = carTxt; }
    $('bScope').classList.toggle('on', this.scoped);
    $('bCrouch').classList.toggle('on', this.crouch);
    $('scope').classList.toggle('hidden', !this.scoped);
    $('xhair').classList.toggle('hidden', !(rifle || this.hasAk()) || this.scoped);
    // AK: ammo counter and reload button
    const ak = this.hasAk();
    document.body.classList.toggle('ak', ak);
    $('ammo').classList.toggle('hidden', !ak);
    if (ak) {
      if (me.rl > 0) this.akWasReloading = true;
      else if (this.akWasReloading) { this.akWasReloading = false; this.akLocal = me.am; }
      if (!(me.rl > 0)) this.akLocal = Math.min(this.akLocal, me.am);
      if (me.am > this.akLocal + 0 && !(me.rl > 0) && this.time > this.akNext + 0.6) this.akLocal = me.am;   // caught up with the host
      const t = me.rl > 0 ? `🔄 รีโหลด... • สำรอง ${me.ar}` : `${this.akLocal} / ${me.ar}`;
      if (t !== this.lastAmmo) { $('ammo').textContent = t; $('ammo').classList.toggle('low', this.akLocal <= 5); this.lastAmmo = t; }
    } else this.trigger = false;
    this.updateMapHud();

    let center = '';
    if (me.dead) center = `💀 คุณตาย\nเกิดใหม่ใน ${me.rs.toFixed(1)}\n(สุ่มไอเทมใหม่)`;
    else if (me.gb) center = 'โดนจับ! 😱';
    else if (me.sn > 0) center = { bind: '🪢🔥 โดนแส้มัด! ขยับไม่ได้', shock: '⚡ โดนไฟช็อต!', bubble: '🫧 ติดฟองสบู่!', plow: '😵 โดนรถไถไถ! ติดสตั้น' }[me.sw] || '😵 ติดสตั้น!';
    else if (me.sd > 0) center = '😢 เศร้า...';
    else if (this.time < this.centerUntil) center = this.centerMsg;
    if (center !== this.lastCenter) { $('center').textContent = center; this.lastCenter = center; }

    const fh = this.feed.filter(f => f.until > this.time).map(f => `<div>${esc(f.msg)}</div>`).join('');
    if (fh !== this.lastFeed) { $('feed').innerHTML = fh; this.lastFeed = fh; }

    if (this.board) {
      // the host can tap a friend's name to whitelist them (anti-cheat leaves them alone)
      const host = this.mode === 'host';
      const bh2 = [...this.board].sort((a, b) => b.k - a.k).map(p => {
        const tap = host && p.id !== this.localId && !String(p.id).startsWith('bot');
        return `<div style="color:${p.c}"${tap ? ` data-wl="${esc(p.id)}" class="tap"` : ''}><span>${p.id === this.localId ? '▶ ' : ''}${p.wl ? '⭐' : ''}${esc(p.n)}</span><span>${p.k}/${p.d}</span></div>`;
      }).join('');
      if (bh2 !== this.lastBoard) {
        $('board').innerHTML = '<div><b>ผู้เล่น</b><b>ฆ่า/ตาย</b></div>' + bh2 +
          (host && this.board.length > 1 ? '<div class="wlHint">แตะชื่อเพื่อน = ⭐ไวท์ลิสต์ (ไม่ตรวจโปร)</div>' : '');
        this.lastBoard = bh2;
      }
    }
    if (this.hurtFlash > 0) {
      this.hurtFlash -= 1 / 60;
      this.renderer.domElement.style.filter = `brightness(1.2) sepia(${this.hurtFlash * 2}) saturate(${1 + this.hurtFlash * 6}) hue-rotate(-30deg)`;
    } else if (me.sd > 0) {
      this.renderer.domElement.style.filter = 'grayscale(0.85) brightness(0.8)';
    } else if (me.rg > 0) {
      this.renderer.domElement.style.filter = 'contrast(1.15) saturate(1.3) brightness(0.95)';
    } else if (me.db > 0) {
      this.renderer.domElement.style.filter = `hue-rotate(${Math.sin(this.time) * 40}deg) saturate(1.4)`;
    } else this.renderer.domElement.style.filter = '';
  }
}

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
