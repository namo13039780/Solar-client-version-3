// Shared game constants (used by the host's authoritative logic and by every client).
import tntImg from '../assets/tnt.png';
import phoneImg from '../assets/phone.png';
import waterImg from '../assets/water.png';
import grapesImg from '../assets/grapes.png';
import maskImg from '../assets/mask.png';
import nukeImg from '../assets/nuke.png';
import clipperImg from '../assets/clipper.png';
import swordImg from '../assets/sword.png';
import rifleImg from '../assets/rifle.png';
import kingImg from '../assets/king.png';
export { default as swordSound } from '../assets/sword-swing.mp3';
export { default as nukeSiren } from '../assets/nuke-siren.mp3';   // first 20 s of the siren
export { default as rifleShot } from '../assets/rifle-shot.mp3';
export { default as rifleReload } from '../assets/rifle-reload.mp3';
export { default as tractorEngine } from '../assets/tractor-engine.mp3';   // seamless engine loop
export { default as teleportSound } from '../assets/teleport.mp3';         // King Chess skill

// build number from CI (GitHub run number); "dev" for local builds
export const VERSION = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev';
export const RELEASE_API = 'https://api.github.com/repos/namo13039780/Solar-client-version-3/releases/tags/stickman-apk';
export const MAX_HP = 100;
export const GRAVITY = 25;
export const BASE_SPEED = 6;
export const JUMP_V = 9;                 // ~1.6 m jump
export const RADIUS = 0.4;
export const HEIGHT = 1.8;
export const ARENA = 44;                 // half size of the play area
export const RESPAWN_TIME = 3;
export const MAP_TIME = 600;              // each map lasts 10 minutes
export const VOTE_TIME = 30;              // voting for the next map opens in the last 30 s

export const PUNCH = { damage: 10, range: 1.9, cooldown: 0.45, knock: 6 };

export const ITEMS = {
  tnt: {
    name: 'TNT', img: tntImg, cooldown: 5,
    damage: 20, radius: 4,
    desc: 'วางลงพื้น ระเบิด 20 ดาเมจ',
  },
  phone: {
    name: 'OPPO A5 Pro', img: phoneImg, cooldown: 10,
    damage: 100, callTime: 2, distance: 12, busSpeed: 32, busLen: 80,
    desc: 'โทรเรียกรถโรงเรียน 100 ดาเมจ',
  },
  water: {
    name: 'น้ำสิงห์', img: waterImg, cooldown: 120,
    drinkTime: 1.2, buff: 60, speedMul: 1, jumpMul: 5, throwDamage: 20, grabRange: 7,
    desc: 'กระโดด x5 มือยาว จับโยน 20',
  },
  grapes: {
    name: 'องุ่นเขียว', img: grapesImg, cooldown: 50,
    eatTime: 1, buff: 20,
    desc: 'เมา อมตะ 20 วิ',
  },
  mask: {
    name: 'หน้ากาก Fake Smile', img: maskImg, cooldown: 80,
    sadTime: 3, surviveChance: 0.3, wearTime: 60,
    regenTime: 30, regenPerSec: 6, punchDamage: 20, speedMul: 1.8,
    desc: 'เศร้า 70% ตาย / 30% รอด กลายเป็นร่างโมโห',
  },
  clipper: {
    name: 'ที่โกนหัว', img: clipperImg, cooldown: 2,
    range: 1.7, shameTime: 30, sunDamagePerSec: 4,
    desc: 'เข้าใกล้คนอื่นเพื่อโกนหัว เขาต้องหลบแดด',
  },
  sword: {
    name: 'ดาบเพชร', img: swordImg, cooldown: 0,
    damage: 15, range: 2.4, knock: 18, knockUp: 8,
    desc: 'ตี 15 ดาเมจ ศัตรูกระเด็นไกล',
  },
  rifle: {
    // sniper: the shot goes exactly where you aim; you can fire again once the bolt is reloaded
    name: 'Rifle', img: rifleImg, cooldown: 1.6,
    damage: 50, range: 180, reloadDelay: 0.45, reloadTime: 1.14,
    crouchSpeed: 0.35, crouchHeight: 1.15, zoomFov: 14, camoDelay: 0.6,
    desc: 'สไนเปอร์ ยิงตรงจุดที่เล็ง 50 ดาเมจ หมอบพรางตัวได้',
  },
  king: {
    // everybody else turns into a chess pawn: every effect on them ends, they can only walk and
    // jump, and only the King's punches (+30) can hurt them
    name: 'King Chess', img: kingImg, cooldown: 60, chance: 0.1,   // 10% on every respawn
    pawnTime: 25, punchBonus: 30,
    desc: 'ทุกคนกลายเป็นเบี้ย 25 วิ เดินกับกระโดดได้อย่างเดียว ต่อยเบี้ยแรงขึ้น +30',
  },
  nuke: {
    name: 'นิวเคลียร์', img: nukeImg, cooldown: 80, chance: 0.05,
    riseTime: 1.4, hangTime: 0.5, fallTime: 0.6, height: 30, flash: 2,
    desc: 'กดแล้วทุกคนตาย',
  },
};
export const ITEM_KEYS = Object.keys(ITEMS);

// the tractor: falls from the sky when a map starts, anyone can drive it
export const TRACTOR = {
  scale: 0.75,              // the model is a real-size Case Magnum (6.5 m long)
  radius: 1.55,             // collision circle against boxes
  speed: 9, reverse: 4,     // m/s
  accel: 5, brake: 12, turn: 1.5,
  enterRange: 3.6,          // how close you must stand to get in
  dropHeight: 45,
  crushDamage: 100, crushRadius: 2.4,
  // ploughing: whoever is in front of the moving tractor takes 5 again and again, is stunned
  // and gets shoved along in front of it
  plowDamage: 5, plowEvery: 0.2, plowSpeed: 1.5, stun: 1.2,
  seat: [0, 1.15, -0.62],   // where the driver's feet go (cab floor), tractor space (after scale)
  stepUp: 0.8,              // big wheels climb low steps
  half: [1.2, 2.45], height: 2.7,   // body box for people bumping into it (after scale)
};
export const ENGINE_LOOP = { start: 0.1, len: 12 };   // seconds inside tractor-engine.mp3
export const FIRST_ITEM = 'tnt';

export const COLORS = ['#ff4d4d', '#3d8bff', '#33cc66', '#ffcc00', '#c056ff', '#ff8a00', '#00d5d5', '#ffffff'];

export const PEER_PREFIX = 'stkbrawl3d-';
// ?peerhost=...&peerport=... lets you use your own PeerJS server instead of the free cloud one
const q = new URLSearchParams(location.search);
export const PEER_OPTIONS = {
  debug: 1,
  ...(q.get('peerhost') ? { host: q.get('peerhost'), port: +(q.get('peerport') || 9000), path: '/', secure: q.get('peersecure') === '1' } : {}),
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:global.stun.twilio.com:3478' },
    ],
  },
};
