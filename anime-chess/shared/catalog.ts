// ANIME CHESS: AWAKENING — cosmetic catalog shared by server (prices, ownership
// validation) and client (rendering, effects, sound). Cosmetics never affect chess.

export type Role = 'k' | 'q' | 'r' | 'b' | 'n' | 'p';
export const ROLES: Role[] = ['k', 'q', 'r', 'b', 'n', 'p'];
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic';
export type Archetype = 'arcane' | 'dragon' | 'frost' | 'shadow' | 'stick';

export interface Price { coins?: number; gems?: number }

export interface ModelSpec {
  archetype: Archetype;
  skin: string;
  hair: string;
  hairStyle: 'long' | 'short' | 'spiky' | 'twin' | 'pony' | 'hood' | 'bob';
  eye: string;
  outfit: string;
  accent: string;
  trim: string;
  /** Accessories / anatomy built by the procedural character builder. */
  parts: string[];
  /** Relative height; king ≈ 1.0 */
  scale: number;
  chibi?: boolean;
  /** Idle personality */
  idle: 'regal' | 'graceful' | 'stoic' | 'mystic' | 'eager' | 'bouncy';
}

export type CaptureKind =
  | 'fireBreath' | 'flameRoseVortex' | 'meteorSlam' | 'abyssOrb' | 'wyvernDive' | 'emberSpit'
  | 'freezeShatter' | 'blizzardSpiral' | 'glacierSpikes' | 'auroraBeam' | 'iceLance' | 'snowPuff'
  | 'darkPortal' | 'shadowTendrils' | 'eclipseCrush' | 'curseSigil' | 'phantomCross' | 'wispSwarm'
  | 'starfall' | 'runeBeam' | 'arcaneCage' | 'crystallize' | 'lightningSlash' | 'sparkBurst'
  | 'groundPound' | 'scepterBeam' | 'brickDrop' | 'potionSplash' | 'chargeDash' | 'stickCombo';

export type VictimFate = 'burn' | 'freeze' | 'sink' | 'lift' | 'shatter' | 'knockback' | 'crystal' | 'dissolve' | 'crush';

export interface CaptureFx {
  kind: CaptureKind;
  /** primary, secondary, highlight */
  colors: [string, string, string];
  /** seconds, effect body length */
  duration: number;
  victim: VictimFate;
  intensity: number;
}

export interface SfxLayer {
  wave: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'noise';
  f0: number; f1: number; dur: number; gain: number;
  delay?: number; filter?: number; q?: number;
}

export interface SkinDef {
  id: string;
  collectionId: string;
  role: Role;
  nameTh: string;
  nameEn: string;
  titleTh: string;
  descTh: string;
  rarity: Rarity;
  price: Price;
  model: ModelSpec;
  capture: CaptureFx;
  sound: SfxLayer[];
}

export interface CollectionDef {
  id: string;
  nameTh: string;
  nameEn: string;
  descTh: string;
  palette: [string, string, string];
  boardTheme: string;
  setBonusTh: string;
  tags: ('new' | 'popular' | 'limited' | 'starter' | 'featured')[];
  /** Free starter collection owned by every account */
  starter?: boolean;
  /** ISO date when a limited collection leaves the shop */
  limitedUntil?: string;
}

export const RARITY_INFO: Record<Rarity, { th: string; color: string; order: number }> = {
  common: { th: 'ธรรมดา', color: '#9fb4c7', order: 0 },
  rare: { th: 'หายาก', color: '#4fa3ff', order: 1 },
  epic: { th: 'มหากาพย์', color: '#b06bff', order: 2 },
  legendary: { th: 'Legendary', color: '#ffb547', order: 3 },
  mythic: { th: 'Mythic', color: '#ff4f7b', order: 4 },
};

export const ROLE_TH: Record<Role, string> = {
  k: 'คิง', q: 'ควีน', r: 'เรือ', b: 'บิชอป', n: 'อัศวิน', p: 'เบี้ย',
};

export const COLLECTIONS: CollectionDef[] = [
  {
    id: 'arcane',
    nameTh: 'อะคาเดมีเวทมนตร์',
    nameEn: 'Arcane Academy',
    descTh: 'เหล่านักเรียนและอาจารย์แห่งหอคอยเวทมนตร์ลอยฟ้า ชุดเริ่มต้นสำหรับผู้ตื่นรู้ทุกคน',
    palette: ['#3b4cc0', '#f2d27a', '#8fe3ff'],
    boardTheme: 'arcane',
    setBonusTh: 'กระดานธีมหอสมุดเวทมนตร์',
    tags: ['starter'],
    starter: true,
  },
  {
    id: 'dragon',
    nameTh: 'จักรพรรดิมังกร',
    nameEn: 'Dragon Emperor',
    descTh: 'ราชวงศ์มังกรดำแดงทองผู้ครองเปลวเพลิงนิรันดร์ ทุกการจับกินคือพิธีแห่งไฟ',
    palette: ['#1a0d12', '#d61f3c', '#f5c04a'],
    boardTheme: 'dragon',
    setBonusTh: 'กระดานบัลลังก์ลาวา + ท่าฉลองชัยมังกรคำราม',
    tags: ['featured', 'popular', 'new'],
  },
  {
    id: 'frost',
    nameTh: 'อาณาจักรน้ำแข็ง',
    nameEn: 'Frost Kingdom',
    descTh: 'ราชสำนักแห่งทุ่งน้ำแข็งนิรันดร์ ที่ความหนาวเหน็บสงบนิ่งดุจคริสตัล',
    palette: ['#e9f6ff', '#57b7ff', '#b9a7ff'],
    boardTheme: 'frost',
    setBonusTh: 'กระดานทะเลสาบน้ำแข็ง + หิมะโปรยเมื่อชนะ',
    tags: ['new'],
  },
  {
    id: 'shadow',
    nameTh: 'ห้วงเงามืด',
    nameEn: 'Shadow Abyss',
    descTh: 'เหล่าผู้ปกครองจากใต้ห้วงลึก ที่ซึ่งเงามืดกลืนกินแสงทุกดวง',
    palette: ['#120f1f', '#7a3cff', '#3cffd2'],
    boardTheme: 'shadow',
    setBonusTh: 'กระดานบัลลังก์ห้วงลึก + ประตูมิติฉลองชัย',
    tags: ['limited'],
    limitedUntil: '2027-03-01',
  },
  {
    id: 'stick',
    nameTh: 'ตำนานสติ๊กแมน',
    nameEn: 'Stickman Legends',
    descTh: 'เหล่าสติ๊กแมนหลากสีจากโลกแห่งบล็อก ถือดาบ อีเต้อ และขวดยา ลุยด้วยหมัดและพลังแห่งความสนุก',
    palette: ['#111111', '#ffcc00', '#2f80ff'],
    boardTheme: 'paper',
    setBonusTh: 'กระดานสมุดวาดเขียน + ท่าฉลองชัยทุบพื้น',
    tags: ['new', 'featured', 'popular'],
  },
];

const P = (coins?: number, gems?: number): Price => ({ coins, gems });

export const SKINS: SkinDef[] = [
  // ───────────── ARCANE ACADEMY (starter, free) ─────────────
  {
    id: 'arcane_k', collectionId: 'arcane', role: 'k', rarity: 'rare', price: P(0),
    nameTh: 'อธิการบดีเอลวาร์ด', nameEn: 'Headmaster Elward', titleTh: 'ผู้พิทักษ์หอคอยดารา',
    descTh: 'อธิการบดีผู้เรียกฝนดาวตกได้ด้วยการโบกไม้เท้าเพียงครั้งเดียว',
    model: { archetype: 'arcane', skin: '#f6dcc4', hair: '#e8e8f0', hairStyle: 'long', eye: '#3a7bff', outfit: '#2b3a9e', accent: '#f2d27a', trim: '#ffffff', parts: ['wizardHat', 'robe', 'staffStar', 'cape', 'beard'], scale: 1.0, idle: 'regal' },
    capture: { kind: 'starfall', colors: ['#fff2a8', '#7aa2ff', '#ffffff'], duration: 1.4, victim: 'crush', intensity: 1 },
    sound: [{ wave: 'triangle', f0: 1400, f1: 600, dur: 0.5, gain: 0.25 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.4, gain: 0.3, delay: 0.6, filter: 900 }],
  },
  {
    id: 'arcane_q', collectionId: 'arcane', role: 'q', rarity: 'rare', price: P(0),
    nameTh: 'อาจารย์ลูเมียร่า', nameEn: 'Professor Lumiera', titleTh: 'ปรมาจารย์อักขระแสง',
    descTh: 'จารึกวงเวทกลางอากาศแล้วยิงลำแสงอักขระลงมาอย่างแม่นยำ',
    model: { archetype: 'arcane', skin: '#ffe3cf', hair: '#5b6cff', hairStyle: 'long', eye: '#ffcf4a', outfit: '#3b4cc0', accent: '#f2d27a', trim: '#8fe3ff', parts: ['tiara', 'dress', 'floatingTome', 'cape'], scale: 0.95, idle: 'graceful' },
    capture: { kind: 'runeBeam', colors: ['#8fe3ff', '#3b4cc0', '#ffffff'], duration: 1.3, victim: 'lift', intensity: 1 },
    sound: [{ wave: 'sine', f0: 400, f1: 1600, dur: 0.6, gain: 0.2 }, { wave: 'sawtooth', f0: 220, f1: 220, dur: 0.5, gain: 0.08, delay: 0.5, filter: 1200 }],
  },
  {
    id: 'arcane_r', collectionId: 'arcane', role: 'r', rarity: 'common', price: P(0),
    nameTh: 'ผู้คุมหอสมุดบรูโน', nameEn: 'Librarian Bruno', titleTh: 'ผู้เฝ้าคลังตำราต้องห้าม',
    descTh: 'กักขังศัตรูไว้ในกรงอักขระแล้วผนึกให้หายไปในหน้าหนังสือ',
    model: { archetype: 'arcane', skin: '#e9c4a4', hair: '#6b4a2a', hairStyle: 'short', eye: '#6bd38a', outfit: '#47507a', accent: '#c89b4a', trim: '#f2d27a', parts: ['towerArmor', 'giantTome', 'glasses'], scale: 0.85, idle: 'stoic' },
    capture: { kind: 'arcaneCage', colors: ['#f2d27a', '#5b6cff', '#ffffff'], duration: 1.4, victim: 'dissolve', intensity: 1 },
    sound: [{ wave: 'square', f0: 300, f1: 150, dur: 0.15, gain: 0.12 }, { wave: 'square', f0: 300, f1: 150, dur: 0.15, gain: 0.12, delay: 0.25 }, { wave: 'sine', f0: 900, f1: 200, dur: 0.6, gain: 0.2, delay: 0.7 }],
  },
  {
    id: 'arcane_b', collectionId: 'arcane', role: 'b', rarity: 'common', price: P(0),
    nameTh: 'นักเล่นแร่แปรธาตุมีน่า', nameEn: 'Alchemist Mina', titleTh: 'ผู้แปรสสารเป็นผลึก',
    descTh: 'โยนขวดยาที่เปลี่ยนเป้าหมายให้กลายเป็นผลึกแล้วแตกกระจาย',
    model: { archetype: 'arcane', skin: '#ffe0c8', hair: '#ff8ac2', hairStyle: 'twin', eye: '#b06bff', outfit: '#5a3cc0', accent: '#8fe3ff', trim: '#f2d27a', parts: ['beret', 'robe', 'potion'], scale: 0.85, idle: 'mystic' },
    capture: { kind: 'crystallize', colors: ['#c9a7ff', '#8fe3ff', '#ffffff'], duration: 1.3, victim: 'crystal', intensity: 1 },
    sound: [{ wave: 'sine', f0: 2000, f1: 2400, dur: 0.3, gain: 0.15 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.35, gain: 0.25, delay: 0.7, filter: 4000 }],
  },
  {
    id: 'arcane_n', collectionId: 'arcane', role: 'n', rarity: 'common', price: P(0),
    nameTh: 'อัศวินกริฟฟินคาย', nameEn: 'Griffin Cadet Kai', titleTh: 'นักเรียนอัศวินเหินฟ้า',
    descTh: 'พุ่งลงมาพร้อมดาบสายฟ้าเร็วกว่าตาจะมองทัน',
    model: { archetype: 'arcane', skin: '#f3d2b6', hair: '#ffcc33', hairStyle: 'spiky', eye: '#3a7bff', outfit: '#3b4cc0', accent: '#ffffff', trim: '#f2d27a', parts: ['mount:griffin', 'sword', 'scarf'], scale: 0.9, idle: 'eager' },
    capture: { kind: 'lightningSlash', colors: ['#fff27a', '#7ad7ff', '#ffffff'], duration: 0.9, victim: 'knockback', intensity: 1 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 0.12, gain: 0.4, filter: 6000 }, { wave: 'sawtooth', f0: 1200, f1: 80, dur: 0.35, gain: 0.15, delay: 0.05 }],
  },
  {
    id: 'arcane_p', collectionId: 'arcane', role: 'p', rarity: 'common', price: P(0),
    nameTh: 'นักเรียนใหม่ปิปปี้', nameEn: 'Freshman Pippi', titleTh: 'ผู้ฝึกเวทปีหนึ่ง',
    descTh: 'คาถาแรกที่เรียนได้คือประกายไฟสีรุ้ง… ใช้ได้ผลดีเกินคาด',
    model: { archetype: 'arcane', skin: '#ffe6d2', hair: '#7a5cff', hairStyle: 'bob', eye: '#ff7aa8', outfit: '#3b4cc0', accent: '#f2d27a', trim: '#ffffff', parts: ['smallHat', 'robe', 'wand'], scale: 0.62, chibi: true, idle: 'bouncy' },
    capture: { kind: 'sparkBurst', colors: ['#ff7aa8', '#7ad7ff', '#fff27a'], duration: 0.9, victim: 'lift', intensity: 0.8 },
    sound: [{ wave: 'triangle', f0: 800, f1: 1600, dur: 0.12, gain: 0.18 }, { wave: 'triangle', f0: 1200, f1: 2000, dur: 0.12, gain: 0.15, delay: 0.12 }],
  },

  // ───────────── DRAGON EMPEROR (flagship) ─────────────
  {
    id: 'dragon_k', collectionId: 'dragon', role: 'k', rarity: 'mythic', price: P(undefined, 180),
    nameTh: 'จักรพรรดิมังกร ไรเซน', nameEn: 'Dragon Emperor Raizen', titleTh: 'ผู้ครองบัลลังก์เพลิงนิรันดร์',
    descTh: 'จักรพรรดิผู้ตื่นจากหลับใหลพันปี พ่นเพลิงสีชาดที่หลอมได้แม้แต่เหล็กกล้า',
    model: { archetype: 'dragon', skin: '#f4d2b8', hair: '#1a0d12', hairStyle: 'long', eye: '#ff3a3a', outfit: '#1a0d12', accent: '#d61f3c', trim: '#f5c04a', parts: ['dragonHorns', 'dragonWings', 'dragonTail', 'crown', 'armor', 'cape'], scale: 1.0, idle: 'regal' },
    capture: { kind: 'fireBreath', colors: ['#ff3a1a', '#ffb02e', '#fff3b0'], duration: 1.6, victim: 'burn', intensity: 1.3 },
    sound: [{ wave: 'sawtooth', f0: 90, f1: 55, dur: 0.6, gain: 0.25, filter: 500 }, { wave: 'noise', f0: 0, f1: 0, dur: 1.1, gain: 0.45, delay: 0.3, filter: 1400 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.5, gain: 0.6, delay: 1.3, filter: 300 }],
  },
  {
    id: 'dragon_q', collectionId: 'dragon', role: 'q', rarity: 'legendary', price: P(4200),
    nameTh: 'นางพญามังกรชาด ไรน่า', nameEn: 'Crimson Dragoness Ryna', titleTh: 'ราชินีกุหลาบเพลิง',
    descTh: 'ร่ายรำท่ามกลางพายุกลีบกุหลาบเพลิงที่หมุนวนกลืนศัตรู',
    model: { archetype: 'dragon', skin: '#ffe0cc', hair: '#d61f3c', hairStyle: 'long', eye: '#f5c04a', outfit: '#8a0f22', accent: '#1a0d12', trim: '#f5c04a', parts: ['dragonHorns', 'dragonWings', 'dragonTail', 'tiara', 'dress'], scale: 0.95, idle: 'graceful' },
    capture: { kind: 'flameRoseVortex', colors: ['#ff2a55', '#ff8a2e', '#ffd6e0'], duration: 1.5, victim: 'burn', intensity: 1.1 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 1.2, gain: 0.3, filter: 2200, q: 4 }, { wave: 'sine', f0: 660, f1: 990, dur: 0.8, gain: 0.12, delay: 0.2 }],
  },
  {
    id: 'dragon_r', collectionId: 'dragon', role: 'r', rarity: 'epic', price: P(2400),
    nameTh: 'ผู้พิทักษ์มังกรเหล็ก กอร์ดัน', nameEn: 'Iron Dragon Guardian Gordan', titleTh: 'กำแพงเกล็ดเหล็ก',
    descTh: 'กระโดดขึ้นฟ้าแล้วทิ้งตัวลงมาดุจอุกกาบาตหลอมเหลว',
    model: { archetype: 'dragon', skin: '#e2b89a', hair: '#3a2a2a', hairStyle: 'short', eye: '#ffb02e', outfit: '#2a2226', accent: '#8a0f22', trim: '#f5c04a', parts: ['dragonHorns', 'dragonTail', 'towerArmor', 'shield'], scale: 0.9, idle: 'stoic' },
    capture: { kind: 'meteorSlam', colors: ['#ff5a1a', '#4a2a1a', '#ffd27a'], duration: 1.4, victim: 'crush', intensity: 1.2 },
    sound: [{ wave: 'sine', f0: 200, f1: 600, dur: 0.5, gain: 0.12 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.7, gain: 0.7, delay: 0.7, filter: 250 }, { wave: 'sine', f0: 60, f1: 30, dur: 0.6, gain: 0.5, delay: 0.7 }],
  },
  {
    id: 'dragon_b', collectionId: 'dragon', role: 'b', rarity: 'epic', price: P(2400),
    nameTh: 'จอมเวทมังกรห้วงลึก เซฟิรา', nameEn: 'Abyssal Dragon Mage Sephira', titleTh: 'ผู้ปลุกเพลิงดำ',
    descTh: 'บีบอัดพลังมังกรเป็นลูกแก้วเพลิงดำ ก่อนจะระเบิดออกเข้าข้างใน',
    model: { archetype: 'dragon', skin: '#f6dccb', hair: '#2a1030', hairStyle: 'pony', eye: '#d61f3c', outfit: '#2a1030', accent: '#d61f3c', trim: '#f5c04a', parts: ['dragonHorns', 'dragonTail', 'robe', 'staffOrb'], scale: 0.88, idle: 'mystic' },
    capture: { kind: 'abyssOrb', colors: ['#5a0a1a', '#ff2a3a', '#ffcf7a'], duration: 1.5, victim: 'dissolve', intensity: 1.1 },
    sound: [{ wave: 'sine', f0: 120, f1: 40, dur: 1.0, gain: 0.35 }, { wave: 'sawtooth', f0: 60, f1: 240, dur: 0.4, gain: 0.15, delay: 1.0, filter: 900 }],
  },
  {
    id: 'dragon_n', collectionId: 'dragon', role: 'n', rarity: 'epic', price: P(2400),
    nameTh: 'อัศวินไวเวิร์นเพลิง คาเอล', nameEn: 'Flame Wyvern Rider Kael', titleTh: 'สายลมเพลิงแห่งฟากฟ้า',
    descTh: 'ไวเวิร์นคู่ใจดิ่งพสุธาทิ้งรอยเพลิงยาวเป็นทาง',
    model: { archetype: 'dragon', skin: '#f0caa8', hair: '#ff5a1a', hairStyle: 'spiky', eye: '#f5c04a', outfit: '#1a0d12', accent: '#d61f3c', trim: '#f5c04a', parts: ['dragonHorns', 'mount:wyvern', 'lance', 'scarf'], scale: 0.92, idle: 'eager' },
    capture: { kind: 'wyvernDive', colors: ['#ff6a1a', '#d61f3c', '#ffe27a'], duration: 1.2, victim: 'knockback', intensity: 1.1 },
    sound: [{ wave: 'sawtooth', f0: 900, f1: 200, dur: 0.5, gain: 0.12, filter: 2000 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.5, gain: 0.5, delay: 0.5, filter: 800 }],
  },
  {
    id: 'dragon_p', collectionId: 'dragon', role: 'p', rarity: 'rare', price: P(900),
    nameTh: 'ลูกมังกรน้อย โมจิ', nameEn: 'Dragon Hatchling Mochi', titleTh: 'ไข่มังกรที่เพิ่งฟัก',
    descTh: 'ยังพ่นไฟเป็นลูกกลม ๆ ได้แค่ทีละลูก… แต่ก็พ่นใส่ไม่ยั้ง',
    model: { archetype: 'dragon', skin: '#ffe6d6', hair: '#d61f3c', hairStyle: 'bob', eye: '#f5c04a', outfit: '#d61f3c', accent: '#1a0d12', trim: '#f5c04a', parts: ['dragonHorns', 'dragonWingsSmall', 'dragonTail', 'eggShell'], scale: 0.6, chibi: true, idle: 'bouncy' },
    capture: { kind: 'emberSpit', colors: ['#ff6a1a', '#ffb02e', '#ffffff'], duration: 1.0, victim: 'burn', intensity: 0.8 },
    sound: [{ wave: 'square', f0: 500, f1: 900, dur: 0.08, gain: 0.12 }, { wave: 'square', f0: 500, f1: 900, dur: 0.08, gain: 0.12, delay: 0.2 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.25, gain: 0.3, delay: 0.55, filter: 1500 }],
  },

  // ───────────── FROST KINGDOM ─────────────
  {
    id: 'frost_k', collectionId: 'frost', role: 'k', rarity: 'legendary', price: P(4500),
    nameTh: 'ราชาน้ำแข็ง ฮิเวิร์น', nameEn: 'Frost King Hivern', titleTh: 'ผู้หยุดเวลาแห่งฤดูหนาว',
    descTh: 'เพียงชี้นิ้ว ศัตรูก็ถูกแช่แข็งก่อนจะแตกเป็นเสี่ยง ๆ',
    model: { archetype: 'frost', skin: '#f2e6e8', hair: '#cfeaff', hairStyle: 'long', eye: '#57b7ff', outfit: '#e9f6ff', accent: '#57b7ff', trim: '#b9a7ff', parts: ['iceCrown', 'armor', 'cape', 'iceShards'], scale: 1.0, idle: 'regal' },
    capture: { kind: 'freezeShatter', colors: ['#bfe8ff', '#57b7ff', '#ffffff'], duration: 1.5, victim: 'freeze', intensity: 1.2 },
    sound: [{ wave: 'sine', f0: 3000, f1: 1200, dur: 0.6, gain: 0.12 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.5, gain: 0.5, delay: 0.9, filter: 5000 }],
  },
  {
    id: 'frost_q', collectionId: 'frost', role: 'q', rarity: 'legendary', price: P(4200),
    nameTh: 'ราชินีหิมะ เซเลสต์', nameEn: 'Snow Queen Celeste', titleTh: 'พายุหิมะร่ายรำ',
    descTh: 'หมุนกายเรียกพายุหิมะม้วนตัวยกศัตรูขึ้นสู่ฟ้าเยือกแข็ง',
    model: { archetype: 'frost', skin: '#fff0ee', hair: '#e9f6ff', hairStyle: 'twin', eye: '#b9a7ff', outfit: '#9ad4ff', accent: '#ffffff', trim: '#b9a7ff', parts: ['iceCrown', 'dress', 'iceShards'], scale: 0.95, idle: 'graceful' },
    capture: { kind: 'blizzardSpiral', colors: ['#ffffff', '#9ad4ff', '#b9a7ff'], duration: 1.5, victim: 'lift', intensity: 1.1 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 1.4, gain: 0.3, filter: 3000, q: 2 }, { wave: 'sine', f0: 1500, f1: 2500, dur: 0.6, gain: 0.08, delay: 0.4 }],
  },
  {
    id: 'frost_r', collectionId: 'frost', role: 'r', rarity: 'epic', price: P(2200),
    nameTh: 'ป้อมธารน้ำแข็ง บยอร์น', nameEn: 'Glacier Bastion Bjorn', titleTh: 'กำแพงธารน้ำแข็ง',
    descTh: 'กระแทกพื้นให้หนามน้ำแข็งพุ่งทะลุขึ้นมาจากใต้ดิน',
    model: { archetype: 'frost', skin: '#e8d2c8', hair: '#9ad4ff', hairStyle: 'short', eye: '#57b7ff', outfit: '#5b7ea8', accent: '#e9f6ff', trim: '#b9a7ff', parts: ['towerArmor', 'shield', 'furCollar'], scale: 0.9, idle: 'stoic' },
    capture: { kind: 'glacierSpikes', colors: ['#9ad4ff', '#e9f6ff', '#57b7ff'], duration: 1.3, victim: 'shatter', intensity: 1.2 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 0.3, gain: 0.5, filter: 400 }, { wave: 'triangle', f0: 1800, f1: 900, dur: 0.4, gain: 0.15, delay: 0.3 }],
  },
  {
    id: 'frost_b', collectionId: 'frost', role: 'b', rarity: 'epic', price: P(2200),
    nameTh: 'นักพรตแสงเหนือ ออโรร่า', nameEn: 'Aurora Oracle Aurora', titleTh: 'ผู้อ่านม่านฟ้า',
    descTh: 'ดึงม่านแสงเหนือลงมาเป็นลำแสงที่ส่องผ่านทุกสิ่ง',
    model: { archetype: 'frost', skin: '#fff0ea', hair: '#b9a7ff', hairStyle: 'pony', eye: '#3cffd2', outfit: '#6a5cc0', accent: '#3cffd2', trim: '#e9f6ff', parts: ['hoodVeil', 'robe', 'staffOrb'], scale: 0.88, idle: 'mystic' },
    capture: { kind: 'auroraBeam', colors: ['#3cffd2', '#b9a7ff', '#ffffff'], duration: 1.4, victim: 'dissolve', intensity: 1 },
    sound: [{ wave: 'sine', f0: 523, f1: 523, dur: 1.0, gain: 0.1 }, { wave: 'sine', f0: 784, f1: 784, dur: 1.0, gain: 0.08, delay: 0.1 }, { wave: 'sine', f0: 1046, f1: 1046, dur: 0.9, gain: 0.06, delay: 0.2 }],
  },
  {
    id: 'frost_n', collectionId: 'frost', role: 'n', rarity: 'rare', price: P(1400),
    nameTh: 'อัศวินหมาป่าหิมะ ฟรายา', nameEn: 'Snow-Wolf Knight Freya', titleTh: 'หอกแห่งพายุเหนือ',
    descTh: 'หมาป่าหิมะพุ่งทะยาน ปลายหอกน้ำแข็งแทงทะลุในพริบตา',
    model: { archetype: 'frost', skin: '#f7e2d8', hair: '#ffffff', hairStyle: 'pony', eye: '#57b7ff', outfit: '#57b7ff', accent: '#e9f6ff', trim: '#b9a7ff', parts: ['mount:wolf', 'lance', 'furCollar'], scale: 0.92, idle: 'eager' },
    capture: { kind: 'iceLance', colors: ['#bfe8ff', '#57b7ff', '#ffffff'], duration: 1.0, victim: 'shatter', intensity: 1 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 0.2, gain: 0.35, filter: 7000 }, { wave: 'triangle', f0: 2200, f1: 600, dur: 0.3, gain: 0.15, delay: 0.15 }],
  },
  {
    id: 'frost_p', collectionId: 'frost', role: 'p', rarity: 'common', price: P(500),
    nameTh: 'ทหารตุ๊กตาหิมะ ยูกิ', nameEn: 'Snowdrop Yuki', titleTh: 'ทหารน้อยหิมะแรก',
    descTh: 'ปาก้อนหิมะใส่ศัตรู ปุ! แล้วยิ้มแป้นอย่างภูมิใจ',
    model: { archetype: 'frost', skin: '#fff3ee', hair: '#bfe8ff', hairStyle: 'bob', eye: '#57b7ff', outfit: '#e9f6ff', accent: '#57b7ff', trim: '#b9a7ff', parts: ['earmuffs', 'scarf', 'robe'], scale: 0.6, chibi: true, idle: 'bouncy' },
    capture: { kind: 'snowPuff', colors: ['#ffffff', '#bfe8ff', '#57b7ff'], duration: 0.9, victim: 'freeze', intensity: 0.8 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 0.2, gain: 0.35, filter: 1200 }, { wave: 'sine', f0: 900, f1: 1400, dur: 0.1, gain: 0.1, delay: 0.25 }],
  },

  // ───────────── SHADOW ABYSS ─────────────
  {
    id: 'shadow_k', collectionId: 'shadow', role: 'k', rarity: 'legendary', price: P(4600),
    nameTh: 'จอมราชันเงา โนคเทิร์น', nameEn: 'Shadow Monarch Nocturne', titleTh: 'ผู้ปกครองห้วงลึก',
    descTh: 'เปิดประตูมิติแห่งความมืดที่กลืนกินทุกสิ่งไม่เหลือแม้เงา',
    model: { archetype: 'shadow', skin: '#e6d6e8', hair: '#120f1f', hairStyle: 'long', eye: '#3cffd2', outfit: '#120f1f', accent: '#7a3cff', trim: '#3cffd2', parts: ['shadowCrown', 'armor', 'cape', 'shadowWisps'], scale: 1.0, idle: 'regal' },
    capture: { kind: 'darkPortal', colors: ['#7a3cff', '#120f1f', '#3cffd2'], duration: 1.6, victim: 'sink', intensity: 1.2 },
    sound: [{ wave: 'sine', f0: 80, f1: 40, dur: 1.4, gain: 0.35 }, { wave: 'noise', f0: 0, f1: 0, dur: 1.2, gain: 0.2, delay: 0.2, filter: 600, q: 6 }],
  },
  {
    id: 'shadow_q', collectionId: 'shadow', role: 'q', rarity: 'legendary', price: P(4200),
    nameTh: 'ราชินีเงาจันทร์ ลิลิธ', nameEn: 'Umbral Queen Lilith', titleTh: 'นางพญาหนวดเงา',
    descTh: 'หนวดเงามืดนับร้อยพุ่งออกจากเงาของนาง รัดและลากศัตรูลงห้วงลึก',
    model: { archetype: 'shadow', skin: '#f2e0ee', hair: '#3a1a5a', hairStyle: 'long', eye: '#ff3c9a', outfit: '#2a1a40', accent: '#7a3cff', trim: '#ff3c9a', parts: ['shadowCrown', 'dress', 'shadowWisps'], scale: 0.95, idle: 'graceful' },
    capture: { kind: 'shadowTendrils', colors: ['#2a1a40', '#7a3cff', '#ff3c9a'], duration: 1.5, victim: 'sink', intensity: 1.1 },
    sound: [{ wave: 'sawtooth', f0: 70, f1: 50, dur: 1.2, gain: 0.15, filter: 400 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.8, gain: 0.25, delay: 0.3, filter: 900, q: 3 }],
  },
  {
    id: 'shadow_r', collectionId: 'shadow', role: 'r', rarity: 'epic', price: P(2300),
    nameTh: 'ป้อมสุริยคราส โมรัส', nameEn: 'Eclipse Bastion Morus', titleTh: 'ผู้แบกดวงอาทิตย์ดับ',
    descTh: 'เรียกทรงกลมสุริยคราสหนักอึ้งกระแทกลงทับศัตรูจนแหลก',
    model: { archetype: 'shadow', skin: '#d8c8d8', hair: '#2a2a3a', hairStyle: 'short', eye: '#ff3c3c', outfit: '#1e1a2e', accent: '#3cffd2', trim: '#7a3cff', parts: ['towerArmor', 'shield', 'mask'], scale: 0.9, idle: 'stoic' },
    capture: { kind: 'eclipseCrush', colors: ['#000000', '#7a3cff', '#ffe27a'], duration: 1.4, victim: 'crush', intensity: 1.2 },
    sound: [{ wave: 'sine', f0: 300, f1: 60, dur: 0.8, gain: 0.25 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.6, gain: 0.6, delay: 0.8, filter: 200 }],
  },
  {
    id: 'shadow_b', collectionId: 'shadow', role: 'b', rarity: 'epic', price: P(2300),
    nameTh: 'นักบวชสาปเงา เวสเปอร์', nameEn: 'Hex Priest Vesper', titleTh: 'ผู้จารึกตราคำสาป',
    descTh: 'วาดตราคำสาปหมุนวนใต้เท้าศัตรู แล้วดึงวิญญาณให้ลอยหายไป',
    model: { archetype: 'shadow', skin: '#ecdcea', hair: '#5a3c8a', hairStyle: 'hood', eye: '#3cffd2', outfit: '#2a1a40', accent: '#3cffd2', trim: '#7a3cff', parts: ['hoodVeil', 'robe', 'staffOrb'], scale: 0.88, idle: 'mystic' },
    capture: { kind: 'curseSigil', colors: ['#3cffd2', '#7a3cff', '#ffffff'], duration: 1.4, victim: 'lift', intensity: 1 },
    sound: [{ wave: 'square', f0: 110, f1: 110, dur: 1.0, gain: 0.06, filter: 600 }, { wave: 'sine', f0: 440, f1: 880, dur: 0.6, gain: 0.12, delay: 0.7 }],
  },
  {
    id: 'shadow_n', collectionId: 'shadow', role: 'n', rarity: 'rare', price: P(1400),
    nameTh: 'อัศวินภูตม้า ราเวน', nameEn: 'Phantom Rider Raven', titleTh: 'ดาบไขว้แห่งรัตติกาล',
    descTh: 'ฟันไขว้สองดาบในความมืด เหลือไว้เพียงรอยแสงรูปกากบาท',
    model: { archetype: 'shadow', skin: '#e6d6e8', hair: '#120f1f', hairStyle: 'spiky', eye: '#ff3c9a', outfit: '#1e1a2e', accent: '#7a3cff', trim: '#3cffd2', parts: ['mount:nightmare', 'sword', 'scarf'], scale: 0.92, idle: 'eager' },
    capture: { kind: 'phantomCross', colors: ['#ff3c9a', '#7a3cff', '#ffffff'], duration: 1.0, victim: 'shatter', intensity: 1.1 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 0.1, gain: 0.4, filter: 8000 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.1, gain: 0.4, delay: 0.18, filter: 8000 }, { wave: 'sine', f0: 200, f1: 60, dur: 0.4, gain: 0.2, delay: 0.35 }],
  },
  {
    id: 'shadow_p', collectionId: 'shadow', role: 'p', rarity: 'common', price: P(500),
    nameTh: 'ภูตเงาจิ๋ว ปุ๊กกี้', nameEn: 'Wisp Imp Pookie', titleTh: 'ภูตซนแห่งห้วงลึก',
    descTh: 'เรียกเพื่อนภูตไฟผีมารุมแทะ จนเป้าหมายจางหายไป',
    model: { archetype: 'shadow', skin: '#efe2f2', hair: '#7a3cff', hairStyle: 'hood', eye: '#3cffd2', outfit: '#2a1a40', accent: '#3cffd2', trim: '#7a3cff', parts: ['impHorns', 'robe', 'shadowWisps'], scale: 0.6, chibi: true, idle: 'bouncy' },
    capture: { kind: 'wispSwarm', colors: ['#3cffd2', '#7a3cff', '#ffffff'], duration: 1.1, victim: 'dissolve', intensity: 0.8 },
    sound: [{ wave: 'sine', f0: 1200, f1: 1800, dur: 0.1, gain: 0.08 }, { wave: 'sine', f0: 1400, f1: 2000, dur: 0.1, gain: 0.08, delay: 0.15 }, { wave: 'sine', f0: 1000, f1: 1600, dur: 0.1, gain: 0.08, delay: 0.3 }],
  },

  // ───────────── STICKMAN LEGENDS ─────────────
  {
    id: 'stick_k', collectionId: 'stick', role: 'k', rarity: 'legendary', price: P(4200),
    nameTh: 'ราชาส้ม เบลซ', nameEn: 'Blaze the Orange King', titleTh: 'ราชาหมัดสะเทือนแผ่นดิน',
    descTh: 'ชูดาบทองแล้วกระโดดทุบพื้นจนบล็อกแตกกระจาย คลื่นกระแทกปลิวทุกสิ่ง',
    model: { archetype: 'stick', skin: '#ff8a1a', hair: '#ff8a1a', hairStyle: 'short', eye: '#ffffff', outfit: '#ff8a1a', accent: '#c0392b', trim: '#ffcc00', parts: ['crown', 'cape', 'goldSword'], scale: 1.0, idle: 'regal' },
    capture: { kind: 'groundPound', colors: ['#ff8a1a', '#ffcc00', '#ffffff'], duration: 1.4, victim: 'crush', intensity: 1.2 },
    sound: [{ wave: 'sine', f0: 300, f1: 900, dur: 0.35, gain: 0.12 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.5, gain: 0.7, delay: 0.6, filter: 220 }, { wave: 'sine', f0: 70, f1: 35, dur: 0.6, gain: 0.5, delay: 0.6 }],
  },
  {
    id: 'stick_q', collectionId: 'stick', role: 'q', rarity: 'legendary', price: P(4000),
    nameTh: 'ราชินีเหลือง ซันนี่', nameEn: 'Sunny the Yellow Queen', titleTh: 'เจ้าแห่งคทาแสงทอง',
    descTh: 'ชูคทาเรียกพลังแสงทองแล้วยิงลำแสงซิกแซกเปรี้ยงเดียวจบ',
    model: { archetype: 'stick', skin: '#ffcc00', hair: '#ffcc00', hairStyle: 'short', eye: '#ffffff', outfit: '#ffcc00', accent: '#ff4fa0', trim: '#ffffff', parts: ['tiara', 'scepter'], scale: 0.96, idle: 'graceful' },
    capture: { kind: 'scepterBeam', colors: ['#ffcc00', '#fff6a8', '#ff4fa0'], duration: 1.3, victim: 'dissolve', intensity: 1.1 },
    sound: [{ wave: 'triangle', f0: 400, f1: 1800, dur: 0.45, gain: 0.15 }, { wave: 'sawtooth', f0: 900, f1: 600, dur: 0.5, gain: 0.08, delay: 0.45, filter: 3000 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.3, gain: 0.3, delay: 0.85, filter: 2500 }],
  },
  {
    id: 'stick_r', collectionId: 'stick', role: 'r', rarity: 'rare', price: P(1400),
    nameTh: 'นักขุดเขียว บล็อก', nameEn: 'Block the Green Miner', titleTh: 'นักขุดใต้ดินผู้ไม่เคยพัก',
    descTh: 'เหวี่ยงอีเต้อขุดแร่ทีเดียว บล็อกหิน ดิน หญ้า ก็ถล่มลงมาทับศัตรู',
    model: { archetype: 'stick', skin: '#2ecc40', hair: '#2ecc40', hairStyle: 'short', eye: '#ffffff', outfit: '#2ecc40', accent: '#b9c2cb', trim: '#8a5a2b', parts: ['helmet', 'pickaxe'], scale: 0.92, idle: 'stoic' },
    capture: { kind: 'brickDrop', colors: ['#8a8a8a', '#7a5a3a', '#e9e2cc'], duration: 1.4, victim: 'crush', intensity: 1 },
    sound: [{ wave: 'square', f0: 180, f1: 120, dur: 0.08, gain: 0.15, delay: 0.25 }, { wave: 'square', f0: 180, f1: 120, dur: 0.08, gain: 0.15, delay: 0.45 }, { wave: 'square', f0: 180, f1: 120, dur: 0.08, gain: 0.15, delay: 0.65 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.4, gain: 0.5, delay: 0.85, filter: 350 }],
  },
  {
    id: 'stick_b', collectionId: 'stick', role: 'b', rarity: 'epic', price: P(2200),
    nameTh: 'นักปรุงยาแดง สแปลช', nameEn: 'Splash the Red Alchemist', titleTh: 'เจ้าแห่งขวดยาสาด',
    descTh: 'ขว้างขวดยาสีม่วงใส่ศัตรู ขวดแตกเพล้ง ควันยาหมุนวนจนศัตรูสลายไป',
    model: { archetype: 'stick', skin: '#ff3b3b', hair: '#ff3b3b', hairStyle: 'short', eye: '#ffffff', outfit: '#ff3b3b', accent: '#a040ff', trim: '#ffcc00', parts: ['wizardHat', 'potion'], scale: 0.92, idle: 'mystic' },
    capture: { kind: 'potionSplash', colors: ['#a040ff', '#ff6ad5', '#d8f4ff'], duration: 1.4, victim: 'dissolve', intensity: 1 },
    sound: [{ wave: 'sine', f0: 600, f1: 900, dur: 0.3, gain: 0.08 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.25, gain: 0.45, delay: 0.5, filter: 6000 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.7, gain: 0.2, delay: 0.6, filter: 1500, q: 2 }],
  },
  {
    id: 'stick_n', collectionId: 'stick', role: 'n', rarity: 'epic', price: P(2400),
    nameTh: 'อัศวินฟ้า แดช', nameEn: 'Dash the Blue Rider', titleTh: 'นักบิดม้าความเร็วแสง',
    descTh: 'ควบม้าบล็อกพุ่งทะลุ ฟันดาบคริสตัลจนเหลือแต่เส้นความเร็วไว้ข้างหลัง',
    model: { archetype: 'stick', skin: '#2f80ff', hair: '#2f80ff', hairStyle: 'short', eye: '#ffffff', outfit: '#2f80ff', accent: '#ffffff', trim: '#ffcc00', parts: ['mount:horse', 'sword', 'scarf'], scale: 0.95, idle: 'eager' },
    capture: { kind: 'chargeDash', colors: ['#2f80ff', '#ffffff', '#ffcc00'], duration: 1.1, victim: 'knockback', intensity: 1.1 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 0.5, gain: 0.25, filter: 1800, q: 2 }, { wave: 'sawtooth', f0: 1400, f1: 300, dur: 0.3, gain: 0.08, delay: 0.3 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.25, gain: 0.5, delay: 0.5, filter: 600 }],
  },
  {
    id: 'stick_p', collectionId: 'stick', role: 'p', rarity: 'common', price: P(400),
    nameTh: 'สติ๊กแมนดำ', nameEn: 'Ink Stickman', titleTh: 'นักสู้หมึกดำ',
    descTh: 'ตัวเล็กแต่หมัดไว ปล่อยคอมโบชุดใหญ่ ปึก ปึก ปึก โป๊ก!',
    model: { archetype: 'stick', skin: '#151515', hair: '#151515', hairStyle: 'short', eye: '#ffffff', outfit: '#151515', accent: '#ff3b3b', trim: '#ffffff', parts: ['headband'], scale: 0.72, idle: 'bouncy' },
    capture: { kind: 'stickCombo', colors: ['#ffffff', '#ffcc00', '#111111'], duration: 1.1, victim: 'knockback', intensity: 0.9 },
    sound: [{ wave: 'noise', f0: 0, f1: 0, dur: 0.06, gain: 0.4, filter: 1200, delay: 0.15 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.06, gain: 0.4, filter: 1400, delay: 0.3 }, { wave: 'noise', f0: 0, f1: 0, dur: 0.06, gain: 0.4, filter: 1600, delay: 0.45 }, { wave: 'sine', f0: 200, f1: 60, dur: 0.3, gain: 0.4, delay: 0.6 }],
  },
];

export const SKIN_BY_ID: Record<string, SkinDef> = Object.fromEntries(SKINS.map((s) => [s.id, s]));
export const COLLECTION_BY_ID: Record<string, CollectionDef> = Object.fromEntries(COLLECTIONS.map((c) => [c.id, c]));

export function skinsOf(collectionId: string): SkinDef[] {
  return SKINS.filter((s) => s.collectionId === collectionId);
}

export const STARTER_SKINS = SKINS.filter((s) => COLLECTION_BY_ID[s.collectionId].starter).map((s) => s.id);
export type Loadout = Record<Role, string>;
export const DEFAULT_LOADOUT: Loadout = { k: 'arcane_k', q: 'arcane_q', r: 'arcane_r', b: 'arcane_b', n: 'arcane_n', p: 'arcane_p' };

/** Price of the full set: 20% off the sum of the pieces the player does not own yet. */
export function setPrice(collectionId: string, owned: Set<string>): Price {
  let coins = 0, gems = 0;
  for (const s of skinsOf(collectionId)) {
    if (owned.has(s.id)) continue;
    coins += s.price.coins ?? 0;
    gems += s.price.gems ?? 0;
  }
  return { coins: Math.round(coins * 0.8), gems: Math.round(gems * 0.8) };
}

export function isPurchasable(c: CollectionDef, now = new Date()): boolean {
  if (c.starter) return false;
  if (c.limitedUntil && now > new Date(c.limitedUntil)) return false;
  return true;
}

export const BOARD_THEMES: Record<string, { nameTh: string; light: string; dark: string; frame: string; glow: string; requires?: string }> = {
  classic: { nameTh: 'คลาสสิกงาช้าง', light: '#efe2c6', dark: '#8a6a4a', frame: '#3a2a1e', glow: '#ffd27a' },
  arcane: { nameTh: 'หอสมุดเวทมนตร์', light: '#d8dcf5', dark: '#4a55a8', frame: '#1e2350', glow: '#8fe3ff', requires: 'arcane' },
  dragon: { nameTh: 'บัลลังก์ลาวา', light: '#e8c9a0', dark: '#5a1a22', frame: '#140a0c', glow: '#ff5a2a', requires: 'dragon' },
  frost: { nameTh: 'ทะเลสาบน้ำแข็ง', light: '#f2f9ff', dark: '#6ea6d6', frame: '#2a4a6a', glow: '#bfe8ff', requires: 'frost' },
  shadow: { nameTh: 'บัลลังก์ห้วงลึก', light: '#9a8ab8', dark: '#2a1f40', frame: '#0a0812', glow: '#7a3cff', requires: 'shadow' },
  paper: { nameTh: 'สมุดวาดเขียน', light: '#fffdf4', dark: '#a9c6ea', frame: '#6b4a2a', glow: '#ffcc00', requires: 'stick' },
};
