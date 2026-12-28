# โมดูล vision

## เจตนา

_(เจ้าของโมดูลเติม — 1–3 บรรทัด: โมดูลนี้มีอยู่เพื่ออะไร ใครใช้)_

## ข้อห้าม / ระวัง

- **`image_path` จาก `POST /api/infrastructure/detections` เป็นข้อมูลจากผู้ใช้** — worker (`toDataUri`) ต้องอ่านไฟล์ได้เฉพาะใต้ `VISION_SNAPSHOT_DIR` (ค่าเริ่มต้น `<cwd>/data/detections`) เท่านั้น + ต้องเป็นไฟล์ภาพจริง (ext + magic bytes) และ ≤ `MAX_VISION_SNAPSHOT_BYTES` (10 MB) · ถ้าติดตั้ง Frigate/YOLO ให้ชี้ `VISION_SNAPSHOT_DIR` ไปโฟลเดอร์ snapshot จริง ไม่งั้น worker จะข้ามภาพ (`no_image`) — ห้ามผ่อนกลับไป `fs.readFileSync(path.resolve(...))` ตรง ๆ (path traversal / อ่านไฟล์ลับ / `/dev/zero` ทำ OOM)
- `POST /api/vision/check` และ `PUT /rule` เป็น `SUPERADMIN_ONLY`; worker อ่าน DetectionEvent ล่าสุดเท่านั้น
<!-- auto:begin — ส่วนนี้ gen จากโค้ดจริง (node tools/gen-module-docs.mjs) ห้ามแก้มือ -->

## ของจริงในโค้ด (auto-generated)

### ตารางที่เป็นเจ้าของ
`known_faces` · `vision_alerts` · `vision_rules`

### Routes
- `vision/vision-rule.routes.ts` (113 บรรทัด)
- `vision/vision.routes.ts` (120 บรรทัด)

### Endpoints (จาก router)
```
GET /known-faces
POST /known-faces
DELETE /known-faces/:id
GET /rule
PUT /rule
POST /check
GET /alerts
GET /honeypot
POST /alerts/:id/clear
POST /analyze
POST /analyze-url
GET /history
```

### Services ที่ทำงานให้โมดูลนี้
`vision-rule.service` · `vision.service`

### เส้นข้ามที่ยอมรับแล้ว (boundary-baseline)
- vision → infrastructure(cameras)
- vision → infrastructure(detection_events)

<!-- auto:end -->

