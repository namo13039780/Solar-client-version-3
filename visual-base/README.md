# Visual Base (Fabric 26.1)

![logo](src/main/resources/assets/visualbase/textures/gui/logo.png)

มอดฝั่ง client สำหรับ **Minecraft 26.1 / Fabric Loader 0.19.5** (+ Fabric API)
เอาไฟล์ `.litematic` มาใส่ในโฟลเดอร์ เลือกแบบ แล้วกด **Place Here** จะได้ฐาน (visual base) รอบตัวเรา
ที่ **เห็นแค่เราคนเดียว** — ไม่มีอะไรถูกส่งไปที่เซิร์ฟเวอร์เลย

## ติดตั้ง
1. ลง Fabric Loader 0.19.5 สำหรับ Minecraft 26.1
2. ใส่ `visual-base-1.0.0.jar` และ **Fabric API** (เวอร์ชัน 26.1) ลงใน `.minecraft/mods`

## วิธีใช้
1. เอาไฟล์ `.litematic` (หรือ `.nbt` structure) ไปใส่ในโฟลเดอร์ใดก็ได้:
   - `.minecraft/visualbase/` (มอดสร้างให้อัตโนมัติ)
   - `.minecraft/schematics/` (โฟลเดอร์ของ Litematica — มีไฟล์อยู่แล้วก็ใช้ได้เลย)
   - มือถือ (Pojav / Zalith / FCL): `Download/visualbase/` หรือ `Documents/visualbase/` หรือวางไว้ใน `Download/` ตรงๆ ก็ได้
2. เปิดเมนู: กด **B** หรือ กด ESC แล้วกดปุ่ม **Visual Base** มุมซ้ายบน หรือพิมพ์ `/vb`
3. แตะเลือกไฟล์ → กด **Place Here** ฐานจะโผล่รอบตัวเรา
4. **ไปสร้างบนฟ้า** ยืนบนบล็อกเล็กๆ สักอัน แล้วค่อยกดวาง: ตรงไหนที่มีบล็อกจริงอยู่ บล็อกจริงจะชนะ ภาพฐานตรงนั้นจะไม่แสดง

### ปุ่มในเมนู
| ปุ่ม | ทำอะไร |
|---|---|
| Place Here | วางฐานรอบตัวเรา (ถ้ามีฐานอยู่แล้วจะแทนที่) |
| Remove | ลบฐานออก |
| Show: ON/OFF | ซ่อน/แสดงฐาน (เหมือน LARP ON/OFF ในคลิป) — ปุ่มลัด **V** หรือ `/vb on` `/vb off` |
| Rotate | หมุน 90° |
| Anchor: Center / Corner | ให้ฐานอยู่ตรงกลางตัวเรา หรือให้มุมฐานเริ่มที่เท้าเรา |
| Height − / + | ความสูงของพื้นฐานเทียบกับเท้า (−1 = พื้นฐานอยู่ระดับบล็อกที่ยืน) |
| X− X+ Y− Y+ Z− Z+ | ขยับฐานทีละ 1 บล็อก |
| Refresh / Open Folder | สแกนไฟล์ใหม่ / เปิดโฟลเดอร์ |

### พฤติกรรม
- บล็อกของฐานเป็นแค่ภาพ: เดินทะลุได้ ไม่ชน คลิกไม่ได้ น้ำในฐานว่ายไม่ได้
- คนอื่น/เซิร์ฟเวอร์ไม่เห็นและไม่รู้เลย
- ถ้ามีบล็อกจริงมาวางทับ บล็อกจริงจะแสดงแทน; พอบล็อกจริงหายไป ภาพฐานจะกลับมา
- มอดจำตำแหน่งฐานไว้ต่อเซิร์ฟเวอร์ + มิติ ออกแล้วเข้าใหม่ฐานจะกลับมาเอง
- ป้าย/ธง/ของในหีบจากไฟล์จะไม่แสดง (แสดงแค่บล็อก)

---

## English

Client-only mod for **Minecraft 26.1, Fabric Loader 0.19.5** (needs Fabric API).
Drop `.litematic` files into a watched folder, pick one, press **Place Here**: the base appears around you,
visible only to you. Nothing is sent to the server.

- Folders: `.minecraft/visualbase/`, `.minecraft/schematics/`, and on Android `Download/visualbase/`,
  `Documents/visualbase/`, `Download/`.
- Open the menu with **B**, the **Visual Base** button in the ESC menu, or `/vb`.
- **V** (or `/vb on|off|toggle`) shows/hides the base, `/vb remove` removes it.
- Where a real block exists, the real block wins and that part of the base is not shown, so build in the sky.
- Fake blocks have no collision, can't be targeted or clicked, and fake water can't be swum in.
- The placement is remembered per server and dimension and comes back when you rejoin.
- Config: `.minecraft/config/visualbase.json`.

### How it works
Blocks are written into the client's copy of the world, so they render exactly like real blocks (lighting,
chests, glass, water). Mixins make those positions behave as air for gameplay (`Level#getBlockState`,
`Level#getFluidState`, collision shapes), while chunk meshing reads the sections directly and still draws them.
Block updates from the server (`ClientLevel#setServerVerifiedBlockState` / `syncBlockState`) decide whether a
real block has taken a spot.

## Build
Requires JDK 25.
```
./gradlew build
```
The jar is in `build/libs/visual-base-1.0.0.jar`.
