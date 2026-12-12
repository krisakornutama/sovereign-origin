# ติดตั้งแบบออฟไลน์ + SBOM (C1)

เอกสารนี้ตอบ 3 คำถาม: ติดตั้งโดยไม่มีเน็ตได้อย่างไร, image ถูก pin อย่างไร, และ SBOM มาจากไหน

## 1. ถุงติดตั้งออฟไลน์ (offline install bundle)

ถุง = `package.json` + `package-lock.json` ของแต่ละแพ็ก + npm cache ที่ดาวน์โหลดมาแล้ว
+ `manifest.json` ที่เก็บ sha256 ของทุกอย่าง

```bash
# 1) สร้างถุง (ต้องมีเน็ต — ทำครั้งเดียวต่อการเปลี่ยน lock)
node tools/offline-bundle.mjs create

# 2) ตรวจว่าถุงไม่ถูกแก้ และยังตรงกับ lock ใน repo
node tools/offline-bundle.mjs verify

# 3) ที่เครื่องปลายทาง (ไม่มีเน็ต) — ติดตั้งลงโฟลเดอร์สะอาด
node tools/offline-bundle.mjs install sovereign-os/core-api --dest D:/install/core-api
node tools/offline-bundle.mjs install sovereign-frontend   --dest D:/install/frontend
```

- ค่าเริ่มต้นของถุง: `.freebuff/offline-bundle/` (ไม่ขึ้น git — ของใหญ่)
- คำสั่ง `install` ใช้ `npm ci --offline` + cache จากถุง + registry ชี้พอร์ตหลุมดำ
  ⇒ ถ้ามีอะไรต้องโหลดจากเน็ต มันจะล้มทันที ไม่ใช่แอบโหลดเงียบ ๆ
- ต้องคัดลอกโฟลเดอร์ถุงทั้งก้อนไปเครื่องปลายทาง (เช่น external drive) — `manifest.json` ต้องไปด้วย

### ข้อจำกัดที่ต้องรู้

- ติดตั้งด้วย `--ignore-scripts` ⇒ สคริปต์ postinstall ไม่รัน
  - แพ็กที่ใช้ Prisma: รัน `npx prisma generate` ต่อ (ทำงานออฟไลน์ได้)
  - electron binary ไม่ได้อยู่ในถุง (มันดาวน์โหลดแยกจาก GitHub) — เครื่องปลายทางที่ต้องใช้แอปเดสก์ท็อป
    ต้องมีไฟล์ติดตั้งที่ build แล้วแทน (`npm run stage:release`)
- ถุงผูกกับรุ่น npm ที่ใช้สร้าง (`manifest.json` บันทึกไว้) — ใช้ npm รุ่นเดียวกันที่ปลายทาง

## 2. Image ถูก pin ด้วย digest

ทุก image ใน `sovereign-os/infra/docker-compose*.yml` และ base image ใน `Dockerfile.prod`
ถูกล็อกด้วย `@sha256:...` ⇒ registry เปลี่ยน tag ใต้เท้าเราไม่ได้

อัปเดต digest (ทำเมื่อตั้งใจอัปเกรดเท่านั้น):

```bash
docker buildx imagetools inspect timescale/timescaledb:latest-pg15   # ดู Digest:
# แก้บรรทัด image: ใน compose ให้เป็น name:tag@sha256:<digest ใหม่>
node --test tools/test/infra-hardening.test.mjs   # ด่านกันลืม pin
```

## 3. SBOM (CycloneDX)

สร้างจาก `npm sbom` ที่ติดมากับ npm — ไม่เพิ่ม dependency ใหม่

```bash
node tools/sbom.mjs           # เขียน docs/sbom/<pack>.cdx.json
node tools/sbom.mjs --check   # exit 1 ถ้าไฟล์ที่ commit ไม่ตรงกับ lock ปัจจุบัน
```

- อ่านจาก `package-lock.json` (`--package-lock-only`) ไม่ใช่ `node_modules` ⇒ จำนวน component
  ไม่ขึ้นกับ OS หรือ optional dependency ที่ติดตั้งจริง
- ไฟล์ผลลัพธ์ถูก normalize ให้ **ซ้ำได้ทุกเครื่อง**: `serialNumber` derive จากเนื้อหา,
  ตัด `timestamp` และ `metadata.tools` (สองค่านี้เปลี่ยนทุกครั้งที่รัน)
- อัปเดต SBOM เมื่อไร: ทุกครั้งที่ `package-lock.json` เปลี่ยน (อัป/ลด dependency)
- CI ตรวจด้วย `node tools/sbom.mjs --check` — ลืมอัปเดต = แดง
