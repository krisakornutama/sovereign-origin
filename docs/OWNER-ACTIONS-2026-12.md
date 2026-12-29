# OWNER-ACTIONS — สิ่งที่ต้องทำโดยเจ้าของ (หลัง PLAN-001/002/003 บนเว็บ)

อัปเดต: 29 ธ.ค. 2026 · งานโค้ดที่ทำเสร็จแล้วอยู่ใน repo `project-sovereign` (เว็บ) — เอกสารนี้คือรายการที่ **ทำแทนไม่ได้** เพราะต้องซื้อ/สมัคร/ตัดสินใจในนามเจ้าของ

## 1. โดเมนของตัวเอง (ผลชัดสุดต่อความน่าเชื่อถือ)
ตอนนี้เว็บใช้ `sovereignoriginshop.dpdns.org` (โดเมนฟรี) — ซื้อโดเมนเอง เช่น `sovereignorigin.com` หรือ `.co.th` (~300–1,000 บาท/ปี)

ขั้นตอนเมื่อได้โดเมนแล้ว:
1. เพิ่มโดเมนใน GitHub → repo `krisakornutama/project-sovereign` → Settings → Pages → Custom domain
2. แก้ DNS (A → 185.199.108.153 / .109.153 / .110.153 / .111.153 และ CNAME www → `krisakornutama.github.io`)
3. แก้ไฟล์ `CNAME` ใน repo เว็บเป็นโดเมนใหม่
4. แทนที่ `https://sovereignoriginshop.dpdns.org/` ในไฟล์ `*.html` (canonical / og:url / hreflang) + `scripts/audit.js` (ตัวแปร `BASE` ใน checks PLAN-003) + `scripts/apply-hreflang.mjs` — ค้นด้วย `grep -rl "sovereignoriginshop.dpdns.org" .`
5. เปิด Enforce HTTPS แล้วรัน `node scripts/audit.js` + push

## 2. อีเมล поддержкиบนโดเมน
- Cloudflare Email Routing (ฟรี) → forward `support@<โดเมน>` ไปที่ `oweenhoper@gmail.com`
- เปลี่ยนข้อความติดต่อในหน้า `support.html` / `privacy.html` / `refund.html` / `terms.html` / `buy.html` + หน้า EN ให้ใช้ `support@<โดเมน>` (คง Gmail ไว้เป็นช่องสำรอง)
- ข้อดี: ลูกค้าต่างชาติกล้ากรอกอีเมลมากกว่า Gmail ส่วนตัว

## 3. Analytics endpoint (สคริปต์พร้อมแล้ว)
`track.js` พร้อมรับปลายทาง Umami อยู่แล้ว — ตั้งโฮสต์เองบนเครื่องนี้ (Docker) แล้วใส่ในหน้าเว็บก่อน `</head>`:
```html
<script>window.__TRACK_CONFIG = { endpoint: 'https://<umami-host>/api/send', website: '<website-uuid>' };</script>
```
- ไม่ตั้ง = เก็บใน sessionStorage อย่างเดียว (ไม่มีข้อมูลออกจากเครื่องผู้ใช้ — คงสภาพนี้ได้ตามนโยบาย privacy-first)
- ถ้าตั้ง Umami ที่อื่น ต้องเพิ่มโดเมนใน CSP (ถ้ามี) และตรวจ `scripts/audit.js` ว่ายังผ่าน (audit คุม `external === 0` เฉพาะหน้า index ที่ยังไม่ตั้ง endpoint — ต้องแก้ check ให้ยอมรับ host ของ Umami ถ้าเปิดใช้)

## 4. ช่องทางชำระเงินเพิ่ม
- ปัจจุบัน: Gumroad (บัตร) + โอน/PromptPay ผ่านหน้าสั่งซื้อ
- เพิ่ม Lemon Squeezy (merchant of record — ดูแล VAT ต่างประเทศให้) แล้วเพิ่มปุ่มใน `buy-intl.html` / `buy.html` — `track.js` นับคลิกเป็น `buy_click` ให้อยู่แล้ว
- ถ้าจดทะเบียน VAT ภายหลัง: แก้ข้อความ "ยังไม่จดทะเบียน VAT" ใน `buy.html` / `support.html` / `terms.html` / `refund.html` + FAQ JSON-LD ใน `buy.html`

## 5. Harvest Ledger Phase 2 (worker ดึงข้ามโดเมน)
- ข้อจำกัด: static site ดึงข้ามโดเมนไม่ได้ (CORS) — ต้องมี worker (เช่น Cloudflare Worker หรือ endpoint ใน `sovereign-os` core-api)
- สถานะ: **ยังไม่เริ่ม** เพราะโปรเจ็กต์อยู่ระหว่าง Cold Soak (ห้าม deploy/restart) — บันทึกใน `docs/LIVING-QUEUE.md` แล้ว (SITE-RETURN-009) พร้อมสเปกย่อ: รับ URL → ดึง HTML → สกัด title/meta/headings/words แบบเดียวกับ bookmarklet → คืน JSON ให้ demo.html เพิ่มเข้าบัญชี; ต้องมี rate-limit + allowlist + ไม่เก็บเนื้อหา
- เมื่อ Cold Soak จบ: ตัดสินใจว่า host ที่ Cloudflare Worker (แยกจาก core-api) หรือเพิ่ม route ใน core-api

## 6. สิ่งที่ควรทำต่อบนเว็บ (ไม่ต้องรอเจ้าของ)
- เพิ่มหน้าเปรียบเทียบราคา/แผน และ testimonial จริงเมื่อมีลูกค้ารายแรก (ห้ามสร้างรีวิวปลอม)
- ดูผล analytics 2–4 สัปดาห์แล้วปรับ hero/pricing ตามข้อมูล
