# โมดูล marketplace

## เจตนา

รับการแจ้งเตือนจาก Shopee/Lazada เมื่อข้อความลูกค้า/ออเดอร์เข้ามา แปลง webhook เป็น event + conversation + message และส่งแจ้งเตือนเข้า Telegram ห้องธุรกิจ พร้อมหน้าดูบทสนทนาล่าสุด (Scope B: อ่านอย่างเดียว)

## ข้อห้าม / ระวัง

- **ห้ามตอบข้อความลูกค้าจาก Sovereign ในเฟสแรก** — Scope B อ่านอย่างเดียวเท่านั้น
- **ห้ามแตะโมดูล Pro** (business/treasury/payments) และไม่เพิ่ม dependency
- **ทุก query ผูก user_id** — บัญชีของคนอื่นต้อง 404
- **token ต้องเก็บเป็น enc:v1:** ผ่าน field-crypto.service (ห้าม plaintext)
- **webhook ต้องตรวจลายเซ็นจาก byte ต้นฉบับ** ผ่าน raw body parser ที่ `/api/marketplace/webhook`
- Shopee: `HMAC-SHA256(callback_url|body, partner_key)` เทียบ hex แบบ timing-safe
- Lazada: `HEX_UPPER(HMAC-SHA256(app_key+body, app_secret))`
- path `/api/marketplace/*` ต้องเพิ่มใน Cloudflare WAF allowlist โดยเจ้าของ (นอก repo)
- OAuth exchange ใช้ axios ที่มีอยู่แล้ว ห้ามเพิ่ม dependency
<!-- auto:begin — ส่วนนี้ gen จากโค้ดจริง (node tools/gen-module-docs.mjs) ห้ามแก้มือ -->

## ของจริงในโค้ด (auto-generated)

### ตารางที่เป็นเจ้าของ

- marketplace_connections
- marketplace_events
- marketplace_conversations
- marketplace_messages

### Routes

- `marketplace/marketplace.routes.ts`

### Endpoints (จาก router)

```
POST /webhook/shopee
POST /webhook/lazada
GET /oauth/shopee/callback
GET /oauth/lazada/callback
GET /connections
POST /connections
DELETE /connections/:id
GET /events
GET /conversations
GET /conversations/:id/messages
```

<!-- auto:end -->
