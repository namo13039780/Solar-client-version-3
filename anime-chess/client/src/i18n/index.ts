// Thai is the default language; English is optional. Missing English keys fall back to Thai.
const th = {
  appName: 'ANIME CHESS: AWAKENING',
  tagline: 'หมากรุกแห่งการตื่นรู้ — ต่อสู้ สะสม และจับกินอย่างมีสไตล์',
  // auth
  login: 'เข้าสู่ระบบ', register: 'สมัครสมาชิก', logout: 'ออกจากระบบ',
  username: 'ชื่อผู้ใช้', email: 'อีเมล', password: 'รหัสผ่าน', passwordConfirm: 'ยืนยันรหัสผ่าน',
  loginId: 'ชื่อผู้ใช้หรืออีเมล', forgot: 'ลืมรหัสผ่าน?', sendReset: 'ส่งลิงก์ตั้งรหัสผ่านใหม่',
  resetSent: 'หากอีเมลนี้มีบัญชีอยู่ เราได้ส่งลิงก์ตั้งรหัสผ่านใหม่ไปแล้ว (หมดอายุใน 30 นาที)',
  newPassword: 'รหัสผ่านใหม่', setNewPassword: 'ตั้งรหัสผ่านใหม่', resetDone: 'ตั้งรหัสผ่านใหม่สำเร็จ กรุณาเข้าสู่ระบบอีกครั้ง',
  pwMismatch: 'รหัสผ่านไม่ตรงกัน', pwHint: 'อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข', userHint: '3–20 ตัว: ไทย อังกฤษ ตัวเลข หรือ _',
  haveAccount: 'มีบัญชีอยู่แล้ว?', noAccount: 'ยังไม่มีบัญชี?', backToLogin: 'กลับไปหน้าเข้าสู่ระบบ',
  guestPractice: 'ฝึกซ้อมกับบอทแบบออฟไลน์ (ไม่ต้องเข้าสู่ระบบ)', serverAddress: 'เซิร์ฟเวอร์', notSet: 'ยังไม่ได้ตั้งค่า', thisSite: 'เว็บไซต์นี้',
  chooseSet: 'เลือกชุดตัวละครที่จะใช้เล่น',
  testConnection: 'ทดสอบการเชื่อมต่อ',
  needServerHelp: 'บัญชีผู้ใช้และการเล่นออนไลน์ต้องมีเซิร์ฟเวอร์เกมเปิดอยู่ (บนคอมในวง Wi-Fi เดียวกัน หรือบนโฮสต์อินเทอร์เน็ต) — ถ้ายังไม่มี เล่น "ฝึกซ้อมออฟไลน์" ได้เลยโดยไม่ต้องสมัคร',
  serverInvalid: 'ที่อยู่เซิร์ฟเวอร์ไม่ถูกต้อง', serverSaved: 'บันทึกที่อยู่เซิร์ฟเวอร์แล้ว',
  serverHint: 'ใส่ที่อยู่เซิร์ฟเวอร์เกม เช่น https://chess.example.com หรือ http://192.168.1.10:3001 (คอมพิวเตอร์ที่รันเซิร์ฟเวอร์ในวง Wi-Fi เดียวกัน)',
  // menu
  playOnline: 'เล่นออนไลน์', matchmaking: 'จับคู่แข่งขัน', challengeFriend: 'ท้าดวลเพื่อน', privateRoom: 'ห้องส่วนตัว',
  collection: 'คลังสกิน', shop: 'ร้านค้าสกิน', profile: 'โปรไฟล์', leaderboard: 'ตารางคะแนน', missions: 'ภารกิจ', settings: 'ตั้งค่า',
  practice: 'ฝึกซ้อมกับบอท (ออฟไลน์)', practiceNote: 'บอทฝึกซ้อมในเครื่อง — ไม่นับแรงก์และไม่ได้รับรางวัล',
  onlineNow: 'ออนไลน์ตอนนี้', players: 'คน', back: 'กลับ', close: 'ปิด', confirm: 'ยืนยัน', cancel: 'ยกเลิก', loading: 'กำลังโหลด…',
  // play
  quickMatch: 'จับคู่ด่วน', casual: 'ทั่วไป', ranked: 'จัดอันดับ', timeControl: 'เวลาการเล่น', findMatch: 'ค้นหาคู่แข่ง',
  searching: 'กำลังค้นหาคู่แข่ง…', cancelSearch: 'ยกเลิกการค้นหา', searchFor: 'ค้นหามาแล้ว',
  rankedNote: 'เกมจัดอันดับจะเปลี่ยนเรตติ้งของคุณ จับคู่กับผู้เล่นเรตติ้งใกล้เคียง',
  casualNote: 'เกมทั่วไปไม่เปลี่ยนเรตติ้ง แต่ยังได้รับเหรียญและนับภารกิจ',
  challengeBy: 'ท้าดวลด้วยชื่อผู้ใช้', sendChallenge: 'ส่งคำท้า', challengeSent: 'ส่งคำท้าแล้ว รอการตอบรับ…',
  incomingChallenge: 'มีคำท้าดวล!', accept: 'รับคำท้า', decline: 'ปฏิเสธ', challengeDeclined: 'คำท้าถูกปฏิเสธ',
  challengeExpired: 'คำท้าหมดอายุ', challengeCancelled: 'คำท้าถูกยกเลิก', checkStatus: 'ตรวจสถานะ',
  createRoom: 'สร้างห้อง', joinRoom: 'เข้าร่วมห้อง', roomCode: 'รหัสห้อง', shareCode: 'ส่งรหัสนี้ให้เพื่อน แล้วรอเพื่อนเข้าร่วม',
  waitingFriend: 'กำลังรอเพื่อน…', closeRoom: 'ปิดห้อง', copy: 'คัดลอก', copied: 'คัดลอกแล้ว',
  statusOnline: 'ออนไลน์', statusOffline: 'ออฟไลน์', statusInGame: 'กำลังเล่นอยู่',
  // game
  you: 'คุณ', white: 'ฝ่ายขาว', black: 'ฝ่ายดำ', yourTurn: 'ตาของคุณ', theirTurn: 'ตาคู่แข่ง',
  resign: 'ยอมแพ้', offerDraw: 'ขอเสมอ', drawOffered: 'คุณขอเสมอแล้ว', opponentOffersDraw: 'คู่แข่งขอเสมอ',
  acceptDraw: 'ยอมรับเสมอ', declineDraw: 'ปฏิเสธ', confirmResign: 'ยืนยันการยอมแพ้?', abort: 'ยกเลิกเกม',
  check: 'รุก!', moves: 'บันทึกการเดิน', promoteTo: 'เลื่อนขั้นเป็น', opponentLeft: 'คู่แข่งหลุดการเชื่อมต่อ — จะแพ้อัตโนมัติใน',
  reconnecting: 'กำลังเชื่อมต่อใหม่…', firstMove: 'เดินตาแรกภายใน 40 วินาที',
  victory: 'ชัยชนะ!', defeat: 'พ่ายแพ้', draw: 'เสมอ', aborted: 'เกมถูกยกเลิก',
  rematchHint: 'กลับไปที่หน้าเล่นออนไลน์เพื่อหาเกมใหม่', toMenu: 'กลับเมนูหลัก', playAgain: 'เล่นอีกครั้ง',
  ratingChange: 'เรตติ้ง', coinsEarned: 'เหรียญที่ได้', xpEarned: 'XP', noRewardShort: 'เกมสั้นเกินไป (น้อยกว่า 10 ตา) จึงไม่ได้รับรางวัล',
  // reasons
  r_checkmate: 'รุกฆาต', r_resign: 'ยอมแพ้', r_timeout: 'หมดเวลา', r_stalemate: 'อับ (Stalemate)', r_insufficient: 'หมากไม่พอรุกฆาต',
  r_repetition: 'ตำแหน่งซ้ำ 3 ครั้ง', r_fiftyMove: 'กฎ 50 ตา', r_agreement: 'ตกลงเสมอ', r_abandon: 'ออกจากเกม',
  r_timeoutVsInsufficient: 'หมดเวลา (อีกฝ่ายหมากไม่พอรุกฆาต)', r_firstMoveTimeout: 'ไม่เดินตาแรกภายในเวลา', r_abortedByPlayer: 'ยกเลิกก่อนเริ่ม', r_serverRestart: 'เซิร์ฟเวอร์รีสตาร์ท',
  // collection & shop
  equip: 'ใช้งาน', equipped: 'กำลังใช้', equipSet: 'ใช้ทั้งชุด', owned: 'มีแล้ว', locked: 'ยังไม่มี',
  setCompletion: 'ความสมบูรณ์ของชุด', setBonus: 'โบนัสชุดครบ', boardThemes: 'ธีมกระดาน', avatar: 'รูปโปรไฟล์', setAvatar: 'ตั้งเป็นรูปโปรไฟล์',
  cat_all: 'ทั้งหมด', cat_new: 'มาใหม่', cat_popular: 'ยอดนิยม', cat_legendary: 'Legendary', cat_mythic: 'Mythic', cat_sets: 'ชุดเซ็ต', cat_single: 'ตัวละครเดี่ยว',
  search: 'ค้นหาตัวละคร…', filterRole: 'ตำแหน่งหมาก', allRoles: 'ทุกตำแหน่ง', featured: 'คอลเลกชันแนะนำ', limited: 'จำกัดเวลา', until: 'ถึง',
  buy: 'ซื้อ', buySet: 'ซื้อทั้งชุด', price: 'ราคา', confirmPurchase: 'ยืนยันการซื้อ', purchaseDone: 'ซื้อสำเร็จ!', notEnough: 'ไม่พอ',
  setDiscount: 'ลด 20% จากราคารวม (คิดเฉพาะชิ้นที่ยังไม่มี)', previewIdle: 'ท่ายืน', previewWalk: 'ท่าเดิน', previewCapture: 'ท่าจับกิน',
  rotateHint: 'ลากเพื่อหมุน • เลื่อน/บีบเพื่อซูม', captureEffect: 'เอฟเฟกต์จับกิน', rarity: 'ความหายาก', freeStarter: 'ชุดเริ่มต้นฟรี',
  // wallet
  coins: 'เหรียญ', gems: 'เพชร', wallet: 'กระเป๋าเงิน', transactions: 'ประวัติธุรกรรม',
  gemsNote: 'เพชรได้รับจากภารกิจพิเศษและรางวัลซีซัน (ยังไม่เปิดให้ซื้อด้วยเงินจริง)',
  tx_buy_skin: 'ซื้อสกิน', tx_buy_set: 'ซื้อชุดเซ็ต', tx_match: 'รางวัลการแข่งขัน', tx_mission: 'รางวัลภารกิจ', tx_daily_login: 'รางวัลเข้าสู่ระบบรายวัน', tx_season: 'รางวัลซีซัน',
  // profile
  rank: 'แรงก์', rating: 'เรตติ้ง', winRate: 'อัตราชนะ', wins: 'ชนะ', losses: 'แพ้', draws: 'เสมอ', games: 'เกม', level: 'เลเวล',
  favoriteCollection: 'คอลเลกชันโปรด', achievements: 'ความสำเร็จ', matchHistory: 'ประวัติการแข่งขัน', equippedCosmetics: 'สกินที่ใช้อยู่',
  peak: 'สูงสุด', placement: 'เกมคัดเลือก', noHistory: 'ยังไม่มีประวัติการแข่งขัน', vs: 'พบ', changePassword: 'เปลี่ยนรหัสผ่าน', currentPassword: 'รหัสผ่านปัจจุบัน',
  // leaderboard
  season: 'ซีซัน', seasonEnds: 'สิ้นสุด', seasonRewards: 'รางวัลประจำซีซัน', place: 'อันดับ', player: 'ผู้เล่น', emptyBoard: 'ยังไม่มีผู้เล่นในตารางคะแนน',
  // missions
  dailyMissions: 'ภารกิจประจำวัน', claim: 'รับรางวัล', claimed: 'รับแล้ว', dailyLogin: 'รางวัลเข้าสู่ระบบรายวัน', streak: 'ต่อเนื่อง', days: 'วัน',
  resetsAt: 'รีเซ็ตทุกเที่ยงคืน (เวลาประเทศไทย)', claimLogin: 'รับรางวัลวันนี้',
  // settings
  graphics: 'คุณภาพกราฟิก', fpsLimit: 'จำกัด FPS', animationQuality: 'คุณภาพแอนิเมชัน', particleQuality: 'คุณภาพอนุภาค',
  sfxVolume: 'เสียงเอฟเฟกต์', musicVolume: 'เสียงเพลง', camera: 'กล้อง', cinematicCamera: 'กล้องภาพยนตร์ตอนจับกิน', autoFlip: 'หันกระดานตามฝ่ายที่เล่น',
  reducedMotion: 'ลดการเคลื่อนไหว', language: 'ภาษา', mobileControls: 'การควบคุมบนมือถือ', bigTouch: 'ปุ่มขนาดใหญ่สำหรับจอสัมผัส',
  confirmMoves: 'ยืนยันก่อนเดินหมาก', low: 'ต่ำ', medium: 'กลาง', high: 'สูง', unlimited: 'ไม่จำกัด', full: 'เต็มรูปแบบ', fast: 'เร็ว', minimal: 'น้อยที่สุด',
  settingsSaved: 'บันทึกการตั้งค่าแล้ว',
  // misc
  connectionLost: 'การเชื่อมต่อหลุด กำลังเชื่อมต่อใหม่…', error: 'เกิดข้อผิดพลาด', sessionExpired: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',
  inGameAlready: 'คุณมีเกมที่กำลังเล่นอยู่', resume: 'กลับเข้าเกม', loginReward: 'รับรางวัลเข้าสู่ระบบ', rewardReceived: 'ได้รับรางวัล',
};
export type Key = keyof typeof th;

const en: Partial<Record<Key, string>> = {
  tagline: 'Chess of the Awakening — fight, collect, and capture in style',
  login: 'Log in', register: 'Sign up', logout: 'Log out', username: 'Username', email: 'Email', password: 'Password',
  passwordConfirm: 'Confirm password', loginId: 'Username or email', forgot: 'Forgot password?', sendReset: 'Send reset link',
  playOnline: 'Play Online', matchmaking: 'Matchmaking', challengeFriend: 'Challenge a Friend', privateRoom: 'Private Room',
  collection: 'Collection', shop: 'Skin Shop', profile: 'Profile', leaderboard: 'Leaderboard', missions: 'Missions', settings: 'Settings',
  practice: 'Practice vs Bot (offline)', back: 'Back', close: 'Close', confirm: 'Confirm', cancel: 'Cancel',
  quickMatch: 'Quick Match', casual: 'Casual', ranked: 'Ranked', findMatch: 'Find match', searching: 'Searching…',
  resign: 'Resign', offerDraw: 'Offer draw', victory: 'Victory!', defeat: 'Defeat', draw: 'Draw', coins: 'Coins', gems: 'Gems',
  equip: 'Equip', equipped: 'Equipped', buy: 'Buy', buySet: 'Buy set', claim: 'Claim', language: 'Language',
};

let lang: 'th' | 'en' = 'th';
export function setLang(l: 'th' | 'en') { lang = l; document.documentElement.lang = l; }
export function t(k: Key): string { return (lang === 'en' && en[k]) || th[k]; }
export function reasonText(r: string | null | undefined) { return r ? (th as Record<string, string>)[`r_${r}`] ?? r : ''; }
