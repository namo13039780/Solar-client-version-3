# Solar Shaders (Minecraft 26.1 · Iris · เน้นมือถือ)

ชุดเชดเดอร์ภาพสวยสไตล์ Complementary แต่ทำมาให้ **เบาสำหรับมือถือ** (ทดสอบให้เหมาะกับ Poco F6 Pro / Snapdragon 8 Gen 2)
เล่นผ่าน **Zalith Launcher 2 + Fabric + Sodium + Iris**

ไฟล์ที่ใช้ติดตั้ง: **`SolarShaders-v1.1.zip`** (อยู่ในโฟลเดอร์นี้)

## มีอะไรใหม่ใน v1.1

- แก้บั๊กตอนขุดบล็อกแล้วบล็อกสว่างเป็นสีขาว ตอนนี้รอยแตกเป็นสีเข้มแบบเกมปกติแล้ว
- กรอบบล็อกที่เล็ง (block outline) กลับมาแล้ว เลือกสีได้ (ดำ/ขาว/ส้ม) และปรับความหนาได้
- เพิ่มตั้งค่า **เส้นขอบบล็อก (World Outline)** แบบเส้นเข้มหรือเส้นสว่าง (เมนู "เส้นขอบ")
- แสงแบบใหม่ **"คมชัด"** เป็นค่าเริ่มต้น แดดแรงขึ้น เงาเข้มขึ้นและออกสีฟ้า ด้านข้างกับด้านล่างของบล็อกมืดลงแบบเกมจริง ภาพไม่ฟุ้งเบลอแล้ว
  ถ้าชอบแบบเดิมเลือก "สไตล์แสง → นุ่ม" ได้
- **พื้นเงาทุกบล็อก**: หญ้า ดิน ทราย มีเงาวาวจากท้องฟ้า หินกับหินกรวดสะท้อนภาพแบบเบลอ
  ส่วนพื้นไม้ หินขัด และควอตซ์ยังสะท้อนชัดแบบ RTX เหมือนเดิม
- หญ้ากับดินไม่ต้องคำนวณภาพสะท้อนเต็มรูปแบบ เลยกินเครื่องน้อยกว่าเดิม

## มีอะไรบ้าง

- **พื้นสะท้อนแบบ RTX**: พื้นบล็อกก่อสร้าง (ไม้, อิฐ, หินขัด, ควอตซ์, คอนกรีต ฯลฯ) สะท้อนภาพบล็อกรอบๆ
  - บล็อกขัดเงา (polished, quartz, concrete, glazed terracotta, prismarine, obsidian) จะเงาเหมือนกระจก
  - บล็อกโลหะ (เหล็ก, ทอง, ทองแดง, netherite) สะท้อนแบบโลหะมีสี
  - หญ้า ดิน ทราย มีเงาวาวจากท้องฟ้า ส่วนหินธรรมชาติสะท้อนภาพแบบเบลอ
- **น้ำเงาๆ**: มีคลื่น สะท้อนท้องฟ้า เมฆ และบล็อก มีแสงแดดระยิบบนผิวน้ำ น้ำใสเห็นพื้น ยิ่งลึกยิ่งเป็นสีฟ้าเข้ม และแสงหักเหใต้น้ำ
- **เงาสวย**: เงาขอบนุ่ม เงาสีจากกระจกสี และเงาของต้นไม้กับหญ้าขยับตามลม
- ท้องฟ้าวาดใหม่ทั้งหมด: เมฆ ดวงอาทิตย์กลม ฟ้าสีชมพูส้มตอนพระอาทิตย์ตก และลำแสงพระอาทิตย์ (God Rays)
- ฝนตกแล้วพื้นเปียก มีแอ่งน้ำสะท้อนเงา
- คบเพลิงสีส้มอุ่น บล็อกเรืองแสง (glowstone, sea lantern, lava ฯลฯ) และถือคบเพลิงแล้วมีแสง
- หญ้า ดอกไม้ และใบไม้ไหวตามลม
- Bloom, ปรับสีแบบภาพยนตร์ และตอนกลางคืนเป็นโทนฟ้าดูอบอุ่นสบายตา
- รองรับ Nether และ End
- เมนูตั้งค่ามี **ภาษาไทย** (ถ้าตั้งภาษาเกมเป็นไทย)

## วิธีติดตั้งใน Zalith Launcher 2

1. ต้องมี **Fabric + Sodium + Iris** สำหรับ 26.1 ติดตั้งอยู่แล้ว (ถ้าเล่นเชดเดอร์อื่นได้อยู่แล้วแปลว่าพร้อม)
2. ตั้งค่า Renderer ของ Zalith เป็น **MobileGlues** (ตัวที่รองรับเชดเดอร์ Iris ได้ดีที่สุด)
3. เอาไฟล์ `SolarShaders-v1.1.zip` ไปใส่ในโฟลเดอร์ **`shaderpacks`** ของเกม
   ใช้ตัวจัดการไฟล์หรือเมนูจัดการเชดเดอร์ใน Zalith Launcher 2
   ถ้าเปิดแยกโฟลเดอร์ตามเวอร์ชัน (version isolation) ให้ใส่ในโฟลเดอร์ `shaderpacks` ของเวอร์ชันนั้น
   **ไม่ต้องแตกไฟล์ zip**
4. เข้าเกม → Options → Video Settings → **Shader Packs** → เลือก **SolarShaders-v1.1** → Apply
   (ถ้ามี v1.0 อยู่ ลบทิ้งได้เลย)

## ตั้งค่าแนะนำสำหรับ Poco F6 Pro

| ตั้งค่า | ค่าแนะนำ |
|---|---|
| Preset ใน Shader Settings | **กลาง (Medium)** = ค่าเริ่มต้น |
| Render Distance | 8–10 chunks |
| Simulation Distance | 5–6 |
| Resolution / ความละเอียดใน Zalith | 70–85% (ช่วยเพิ่ม FPS ได้มาก และเชดเดอร์มีตัวช่วยเพิ่มความคมชัดให้อยู่แล้ว) |
| Max FPS | 60 |

**ถ้ายังแล็ค** ให้ปรับตามลำดับนี้ (เรียงจากตัวที่ช่วยมากที่สุด):
1. `เงา → ระยะเงา` ลดเป็น 64
2. `การสะท้อน → คุณภาพการสะท้อน` ลดเป็น 8
3. `เส้นขอบ → เส้นขอบบล็อก` ปิด
4. `การสะท้อน → พื้นสะท้อนแสง` เปลี่ยนเป็น "พื้นบล็อกก่อสร้าง" หรือ "เฉพาะบล็อกขัดเงาและโลหะ"
5. ใช้ Preset **ต่ำ (Low)**

**ถ้าเครื่องไหวและอยากได้ภาพสวยขึ้น**: ลองใช้ Preset **สูง (High)**

## ถ้ามีปัญหา

- **จอดำหรือขึ้น error ตอนเปิดเชดเดอร์**: ให้ตรวจว่าใช้ Renderer เป็น MobileGlues และใช้ Iris เวอร์ชันล่าสุดของ 26.1
- **พื้นสะท้อนมากไป/น้อยไป**: ปรับที่ `การสะท้อน → ความแรงการสะท้อน`
- **มืดไป/สว่างไป**: ปรับที่ `สีและเอฟเฟกต์ภาพ → ความสว่าง`
- **อยากได้น้ำสีแบบเกมเดิม**: `น้ำ → สไตล์น้ำ → แบบเกมดั้งเดิม`

---

### English

Solar Shaders is a phone-friendly Iris shader pack for Minecraft 26.1 (Zalith Launcher 2 + MobileGlues). Install it by
putting `SolarShaders-v1.1.zip` into your `shaderpacks` folder (do not unzip it) and selecting it in
Video Settings → Shader Packs.

Features: RTX-style screen-space reflections on building floors, mirror-like polished and metal blocks, wavy reflective
water with depth colour and refraction, soft and coloured shadows, a procedural sky with clouds, round sun and god rays,
rain puddles, waving plants, bloom and tone mapping, a "Contrast" lighting style (strong sun, deep blue
shadows, vanilla-like face shading), an optional world outline and a configurable block selection box. Presets: Low, Medium (default, tuned for phones), High and Ultra.

Pipeline: 1 shadow pass + forward-lit gbuffers + 1 deferred sky pass + 1 composite (water, reflections, fog, god rays)
+ final (bloom, tone mapping). No compute or geometry shaders, so it works through GLES translation layers.
