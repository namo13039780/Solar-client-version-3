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
import rodImg from '../assets/rod.png';
import shrimpImg from '../assets/shrimp.png';
import whipImg from '../assets/whip.png';
import akImg from '../assets/ak47.png';
export { default as swordSound } from '../assets/sword-swing.mp3';
export { default as nukeSiren } from '../assets/nuke-siren.mp3';   // first 20 s of the siren
export { default as rifleShot } from '../assets/rifle-shot.mp3';
export { default as rifleReload } from '../assets/rifle-reload.mp3';
export { default as tractorEngine } from '../assets/tractor-engine.mp3';   // seamless engine loop
export { default as teleportSound } from '../assets/teleport.mp3';         // King Chess skill
export { default as whipSnap } from '../assets/whip-snap.mp3';             // whoosh + crack (crack 0.26 s in)
export { default as electricSound } from '../assets/electric.mp3';         // the whip turns electric
export { default as akShotSound } from '../assets/ak-shot.mp3';            // AK-47: one shot
export { default as akMagOutSound } from '../assets/ak-magout.mp3';        // reload: magazine out
export { default as akMagInSound } from '../assets/ak-magin.mp3';          // reload: magazine in
export { default as akBoltSound } from '../assets/ak-bolt.mp3';            // reload (empty): bolt

// build number from CI (GitHub run number); "dev" for local builds
export const VERSION = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev';
// public half of the admin key: only the device holding the private half can prove it is the admin
export const ADMIN_PUB = { x: 'JxuSxX2WZz5h0K-rZOSsGsYrxp6ihQOHNThDctEKSUo', y: '71lOHDaAcoRFCxF2R9xCAsZNGiFXksoNx5LzFc7Ax4w' };
export const RELEASE_API = 'https://api.github.com/repos/namo13039780/Solar-client-version-3/releases/tags/stickman-apk';
export const MAX_HP = 100;
export const GRAVITY = 25;
export const BASE_SPEED = 6;
export const JUMP_V = 9;                 // ~1.6 m jump
export const RADIUS = 0.4;
export const HEIGHT = 1.8;
export const ARENA = 44;                 // half size of the play area
export const RESPAWN_TIME = 3;
export const MAP_TIME = 900;              // each map lasts 15 minutes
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
  rod: {
    // limited: only people who hit SCP-5650 before can get it (2% on respawn, or 2 sure claims a day).
    // A giant fish comes head-first out of a cloud, grabs one random person, takes them up and eats them.
    name: 'เบ็ดตกปลา', img: rodImg, cooldown: 75, chance: 0.02, dailyClaims: 2, limited: true,
    desc: 'ลิมิเต็ด: ปลายักษ์ลงมาจากเมฆ กินคนแบบสุ่ม 1 คน',
  },
  whip: {
    // only from the Christmas gift boxes (0.5%). Attack = a 13-damage lash with a long reach. Skill:
    // three cracks on the ground set it on fire for a while; burning lashes set people alight, and
    // three burning lashes in a row tie them up in it (can't move) and burn them harder
    name: 'แส้หนาม', img: whipImg, cooldown: 30, boxOnly: true, chance: 0.07,   // 7% on respawn, only once found in a box
    damage: 13, range: 4.3, lashCd: 0.55, hitAt: 0.28, igniteTime: 2.0, fireTime: 15,
    burnDps: 4, burnTime: 4, bindHits: 3, bindWindow: 5, bindTime: 2.5, heavyDps: 12, heavyTime: 3,
    // skill next to a street lamp: the whip wraps round the lamp post and comes back electric
    lampRange: 3.5, wrapTime: 1.4, elecTime: 15,
    shockDamage: 10, shockStun: 0.6, chainRange: 5, chainMax: 3, chainDamage: 8, chainStun: 0.4,
    desc: 'ฟาด 13 ระยะไกล • สกิล: ฟาดพื้น 3 ทีแส้ติดไฟ ตีติดไฟ ตีรัวๆ โดนแส้มัด',
  },
  ak: {
    // automatic rifle: hold to fire. 30 in the magazine + 50 spare; every kill with it gives 30 more.
    // Reloading pulls the magazine out and puts a new one in (the animation of the FPS pack)
    name: 'AK-47', img: akImg, cooldown: 0, chance: 0.03,   // 3% on every respawn
    damage: 7, rate: 0.1, mag: 30, reserve: 50, killAmmo: 30, reloadTime: 2.6, range: 140,
    spread: 0.012, bloom: 0.004, maxSpread: 0.045,
    desc: 'ปืนกล ยิงรัว นัดละ 7 • แม็ก 30 + สำรอง 50 • ฆ่าได้ +30',
  },
  shrimp: {
    // admin only (never rolled): thrown like TNT; where it lands the giant fish comes down and
    // flops about for 10 s: 60 damage around it when it lands, anyone touching it bounces off
    name: 'เนื้อกุ้ง', img: shrimpImg, cooldown: 2, adminOnly: true,
    damage: 60, radius: 7, fishTime: 10, drop: 0.35, half: [2.3, 6.6], bounce: 12,
    desc: 'แอดมินเท่านั้น: โยนแล้วปลายักษ์มานอนดิ้น 60 ดาเมจ',
  },
  nuke: {
    name: 'นิวเคลียร์', img: nukeImg, cooldown: 80, chance: 0.05,
    riseTime: 1.4, hangTime: 0.5, fallTime: 0.6, height: 30, flash: 2,
    desc: 'กดแล้วทุกคนตาย',
  },
};
export const ITEM_KEYS = Object.keys(ITEMS);

// timeline of the fishing rod's giant fish (seconds after the cast), shared by host and clients
export const ROD_T = { cloud: 0.8, dive: 2.4, bite: 3.3, gulp: 4.9, end: 5.8, height: 32 };

// the frozen pond on the Christmas map and SCP-5650 underneath it
// Christmas gift boxes: what is inside (chances add up to 1) and how long until a box comes back
export const GIFTS = { respawn: 120, range: 2.2, odds: [['whip', 0.005], ['none', 0.3], ['burger', 0.25], ['pizza', 0.2], ['fish', 0.245]], heal: { burger: 30, pizza: 50, fish: 10 } };
export const POND = { breakCooldown: 300, wait: 15, minPlayers: 2 };
export const BOSS = {
  name: 'SCP-5650', hp: 1000, length: 14, y: 2.5,     // swims with its body centre 2.5 m up
  fightTime: 600, lives: 1,                            // 10 minutes, then the beam; die once and you are out
  halfWidth: 0.85, head: 6.2, tail: 4.6,               // body: from 6.2 m in front of its centre to 4.6 m behind
  speed: 3.2,
  swipe: { damage: 20, radius: 9, windup: 0.9, time: 1.7 },
  bubbles: { damage: 8, count: 6, speed: 5.5, radius: 1.3, time: 3 },
  flop: { damage: 15, radius: 6, rise: 1.2, fall: 0.45, time: 3.2, height: 11 },
  kiss: { damage: 10, range: 14, pull: 7, time: 3.4, smooch: 2.6 },
  sardines: { damage: 6, count: 3, radius: 1.6, warn: 1.1, time: 3 },
  beam: { charge: 2.6, fire: 1.6, time: 4.6 },
};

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
