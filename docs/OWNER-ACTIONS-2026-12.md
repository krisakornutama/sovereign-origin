# OWNER-ACTIONS — สิ่งที่ต้องทำโดยเจ้าของ (เว็บ project-sovereign)

อัปเดต: 29 ธ.ค. 2026 (รอบ 2 — ตามข้อมูลจริงจากเจ้าของ) · งานโค้ดที่ทำเสร็จอยู่ใน repo `project-sovereign` (เว็บ) — เอกสารนี้คือรายการที่ **ทำแทนไม่ได้** เพราะต้องซื้อ/สมัคร/กดยอมรับในนามเจ้าของ

## 1. โดเมนของตัวเอง (ผลชัดสุดต่อความน่าเชื่อถือ)
ตอนนี้เว็บใช้ `sovereignoriginshop.dpdns.org` (โดเมนฟรี) — ซื้อโดเมนเอง เช่น `sovereignorigin.com` หรือ `.co.th` (~300–1,000 บาท/ปี)

ขั้นตอนเมื่อได้โดเมนแล้ว:
1. เพิ่มโดเมนใน GitHub → repo `krisakornutama/project-sovereign` → Settings → Pages → Custom domain
2. แก้ DNS (A → 185.199.108.153 / .109.153 / .110.153 / .111.153 และ CNAME www → `krisakornutama.github.io`)
3. แก้ไฟล์ `CNAME` ใน repo เว็บเป็นโดเมนใหม่
4. แทนที่ `https://sovereignoriginshop.dpdns.org/` ในไฟล์ `*.html` (canonical / og:url / og:image / twitter:image / hreflang) + `sitemap.xml` (รัน `node scripts/gen-sitemap.mjs` ใหม่) + `scripts/audit.js` (ตัวแปร `BASE` ใน checks PLAN-003/005/006) + `scripts/apply-hreflang.mjs` + `scripts/gen-og-cards.mjs` — ค้นด้วย `grep -rl "sovereignoriginshop.dpdns.org" .` · ไฟล์ `media/og/*.jpg` เป็นสกรีนช็อตจริงไม่มีชื่อโดเมนฝัง **ไม่ต้องสร้างการ์ดใหม่** แค่แทน URL ใน meta
5. เปิด Enforce HTTPS แล้วรัน `node scripts/audit.js` + push

## 2. อีเมล support บนโดเมน (อัปเดตตามข้อมูลเจ้าของ 29/12/69)
- เจ้าของเคยสมัครได้ `support@` มาแล้ว แต่เป็น**แบบทดลองมีอายุจำกัด (~14 วัน)** — **อย่าเอาที่อยู่แบบทดลองไปใส่เว็บ** เพราะหมดอายุแล้วลูกค้าส่งเมลไม่ถึง
- ทางถาวรที่ฟรีตลอด: หลังซื้อโดเมนของตัวเอง (ข้อ 1) ใช้ **Cloudflare Email Routing** ฟรี ไม่มีอายุ ไม่มี mailbox → forward `support@<โดเมน>` ไปที่ `oweenhoper@gmail.com`
- จนกว่านั้น เว็บใช้ `oweenhoper@gmail.com` ตามที่ตั้งไว้ในหน้ากฎหมายทุกหน้า (TH+EN) — ถ้าจะเปลี่ยน: ค้นคำว่า `oweenhoper@gmail.com` ใน repo เว็บแล้วแก้ทุกจุด (มีหน้ากฎหมาย + audit คุมอยู่)

## 3. Analytics — `window.__TRACK_CONFIG` คืออะไร (อธิบายสำหรับเจ้าของ)
- `track.js` ที่ฝังในทุกหน้าเว็บเป็นตัวนับ "เขียนเอง" แบบไม่มีคุกกี้ — ปกติมัน**เก็บเหตุการณ์ไว้ในเบราว์เซอร์ของผู้ใช้เท่านั้น** (sessionStorage ล่าสุด 100 เหตุการณ์) ไม่มีอะไรส่งออกจากเครื่องผู้ใช้
- `window.__TRACK_CONFIG` คือ "ช่องต่อ" ตัวเดียว: ถ้ามีเซิร์ฟเวอร์รับสถิติ (เช่น Umami โฮสต์เอง) ใส่ 1 บรรทัดก่อน `track.js` ในหน้า:
```html
<script>window.__TRACK_CONFIG = { endpoint: 'https://<umami-host>/api/send', website: '<website-uuid>' };</script>
```
  แล้วทุก pageview/คลิกซื้อจะถูกส่ง (sendBeacon) ไปเก็บที่นั่น → เจ้าของเห็นตัวเลขผู้เข้าชมจริง
- **ทางเลือกไม่ต้องมีเซิร์ฟเวอร์: Cloudflare Web Analytics (ฟรี)** — เอา JS snippet จาก dashboard ของ Cloudflare มาวางก่อน `</head>` ทุกหน้า แล้วให้ AI แก้ด่าน audit ให้ยอมรับโดเมน `cloudflareinsights` (ตอนนี้ด่านคุม external = 0 เพื่อกัน tracker แปลกปลอม)
- ปล่อยว่างทั้งคู่ = เว็บไม่ส่งข้อมูลใด ๆ ออกไปเลย (สอดคล้อง privacy policy ที่ประกาศ) — เจ้าของไม่เห็นสถิติ แต่ผู้ใช้เป็นส่วนตัวสุด

## 4. ช่องทางชำระเงิน (อัปเดต: Lemon Squeezy ใช้ไม่ได้)
- เจ้าของยืนยัน 29/12/69: **Lemon Squeezy สมัครจากไทยไม่ได้** — ตัดออกจากแผนแล้ว (README เว็บแก้ใน commit `fdc09b6`)
- ช่องทางที่ใช้อยู่และครอบคลุมต่างประเทศแล้ว: **Gumroad** (บัตร, ได้ไฟล์ทันที) + **โอน/PromptPay** เข้ากรุงไทย 4440626505 ผ่านหน้า `order.html` / `pay.html` (ไทย) และ `pay-en.html` (ต่างชาติโอนสมุทรเงิน/SWIFT ได้)
- ถ้าอยากมีช่องทางบัตรสำรอง เช็กเงื่อนไขก่อนสมัครจริง (อย่าเสียเวลาถ้าสมัครจากไทยไม่ได้): PayPal Business / Ko-fi / Payhip — ตัวไหนเปิดใช้ได้แล้วบอก AI ได้ จะเพิ่มปุ่มใน `buy-intl.html` ให้ (`track.js` นับคลิกเป็น `buy_click` อัตโนมัติ)
- ถ้าจดทะเบียน VAT ภายหลัง: แก้ข้อความ "ยังไม่จดทะเบียน VAT" ใน `buy.html` / `support.html` / `terms.html` / `refund.html` + FAQ JSON-LD ใน `buy.html`

## 5. Harvest Ledger Phase 2 — ✅ ปิดงานแล้ว (เจ้าของ deploy และเว็บเดินสายเรียบร้อย 29/12/69)
- **เจ้าของ deploy เสร็จ**: `https://harvest-fetch.oweenhoper.workers.dev` (Version `0d3e504d-71ca-464a-bbbb-12df15285378`) — ทดสอบจริงผ่าน: proxy example.com 200 + CORS echo ถูกต้อง · bad url → 400 · private host → 403 · POST → 405
- **เดินสายเว็บแล้ว**: `demo.html` ช่อง "ลิงก์บทความ" ดึงผ่าน worker อัตโนมัติ — ทดสอบ end-to-end ด้วยเบราว์เซอร์จริง (Playwright): วางลิงก์ example.com กดเก็บเกี่ยว → "เก็บเกี่ยวสำเร็จจากลิงก์: Example Domain — 27 คำ" เข้าบัญชีทันที
- การ์ด SSRF พิสูจน์ทำงานจริง: ช่วงที่เทสต์เดิมลองดึง `127.0.0.1` ผ่าน worker ถูกบล็อก (403) ตามดีไซน์ — เทสต์ปรับให้ทดสอบ same-origin ในโหมด direct (ไม่ผูก CI กับ worker ภายนอก) + เพิ่มเทสต์ "endpoint พังต้อง fail อย่างสุภาพ ไม่เพิ่มแถว"
- หมายเหตุ: worker อยู่บน subdomain `oweenhoper.workers.dev` — ใช้ได้ฟรีตลอด (แผนฟรี 100,000 คำขอ/วัน พอสำหรับ demo) · ถ้าอยากตั้ง custom domain ให้ worker ทำได้ภายหลังใน dashboard Cloudflare
- รายละเอียดความปลอดภัย/ข้อจำกัด/แนวทางต่อยอด: `worker/README.md` ใน repo เว็บ

## 6. สิ่งที่ควรทำต่อบนเว็บ (ไม่ต้องรอเจ้าของ)
- ✅ ทำแล้ว 30/12/69 (PLAN-005): sitemap ครบ 51 หน้า + 404 + หน้าเปรียบเทียบ TH/EN + schema เครื่องมือฟรี (commit `5569800`)
- ✅ ทำแล้ว 31/12/69 (PLAN-006): skip link + `<main id="main">` ครบ 52 หน้า · focus-visible ทุกหน้า · id ซ้ำแก้แล้ว · share cards จริง 12 ใบ (`media/og/*.jpg` 1200×630) + og/twitter/canonical ครบทุกหน้าที่ indexed (commit `cd6310f`) — ถ้าเปลี่ยนหน้าตาเว็บแล้วอยากอัปการ์ดใหม่: `node scripts/gen-og-cards.mjs` (ต้องมี playwright + ตั้ง `PLAYWRIGHT_CHROMIUM_PATH` เหมือน audit)
- เพิ่ม testimonial จริงเมื่อมีลูกค้ารายแรก (ห้ามสร้างรีวิวปลอม)
- เมื่อเปิด analytics (ข้อ 3) แล้ว ดูข้อมูล 2–4 สัปดาห์แล้วปรับ hero/pricing ตามตัวเลขจริง
- ค้างที่ต้องเจ้าของเท่านั้น: โดเมน (§1) · อีเมลถาวร (§2) · analytics endpoint (§3) · ช่องทางบัตรสำรอง (§4)
