# โมดูล payments

## เจตนา

รับเงินจริงจากลูกค้าผ่าน Stripe Checkout Session (THB) และ**ยืนยันว่าจ่ายแล้วจริง**
โดยผูก `checkout.session.completed` กลับเข้ากับ `TransferOrder.ref_code`
ตอนนี้ใช้ transport ของปลอมเสมอ (`mode: mock`) — สลับไปของจริงได้เมื่อเปิด
`STRIPE_LIVE_ENABLED=true` เท่านั้น เพราะบัญชีที่มี key เป็น live mode และสิทธิ์
เขียนยังไม่ผ่านการยืนยัน

## Stripe = opt-in (C2-PAY-001)

ทางหลักของร้านคือโอน/PromptPay → ไลเซนส์ที่เซ็นเอง (ดู `docs/LICENSE-SELLING.md` §3.2)
Stripe เป็นทางเลือก: `STRIPE_LIVE_ENABLED=false` คือค่าเริ่มต้น และเป็นสวิตช์เดียวที่เปิด transport จริง ·
`STRIPE_ENABLED` ไม่มีผล (กับดักชื่อคล้าย) · เทสต์ล็อกไว้ที่ `tests/stripeOptIn.test.ts`
— ไม่มี route ไหนเรียก transport นี้ใน repo นี้ (โมดูล payments แยกไป private repo 5/11/69)


## โครงสร้าง — ใครเป็นเจ้าของอะไร

| ไฟล์ | เป็นเจ้าของ | ห้ามยุ่ง |
|---|---|---|
| `services/payment-verification.service.ts` | **ศัพท์และกติกา** ว่า delivery จะถูก apply ไหม · `NotAppliedReason` (reason code ที่ API ตอบและ log) · ลำดับการตรวจ | ต้อง pure: ไม่แตะ HTTP · ไม่แตะ DB · ไม่อ่าน config/env · ไม่ยิงเน็ต เพิ่มเงื่อนไขใหม่ตรงนี้ ไม่ใช่ใน route · กฎของทั้งสองตารางอยู่ที่ `checkCompletion()` จุดเดียว ส่วนที่ต่างกัน (ชื่อคอลัมน์/ถ้อยคำ) อยู่ใน `OrderRules` เท่านั้น — ห้ามคัดลอกขั้นตรวจไปเขียนซ้ำ · ถ้าเพิ่ม reason ที่ route ผลิตเอง ให้เพิ่มใน union ก่อน แล้วค่อยใช้ `REASON_ORDER_NOT_PENDING` แบบเดียวกัน |
| `services/payment-apply.service.ts` | **การเขียนลงฐานข้อมูลทั้งหมด** ที่มาจาก Stripe: CAS (`transferOrder`/`businessOrder`) + แถวเงิน `businessPayment` ใน `$transaction` เดียวกัน | รับ `PrismaClient` ตัวจริงเท่านั้น (ห้าม `any` — ชื่อคอลัมน์ที่ผิดต้องเป็น compile error) · ห้ามแตะ HTTP/response · ห้ามเขียน DB จากที่อื่นของโมดูลนี้ (ถ้าจะเพิ่มจุดเขียน ให้มาที่นี่ทั้งหมด) |
| `services/stripe-checkout.ts` | ขอบเขตของ Stripe ฝั่งเรา: บาท↔สตางค์ (`toThbMinorUnit`), ค่าคงที่ที่มาจากเอกสาร Stripe, `normalizeRefCode`, payload builder, transport (fake/live) | ห้าม import `config` — โมดูลนี้ต้องทดสอบได้ด้วยเทสต์ล้วน |
| `services/stripe-webhook.service.ts` | ตรวจลายเซ็น Stripe (pure) | ไม่รู้จัก order / DB / business |
| `modules/payments/payments.routes.ts` | **เฉพาะชั้น HTTP**: auth, raw body, สถานะ/รูปร่าง response, และการเดินสาย config→transport | ห้ามใส่ตรรกะทางธุรกิจ — ถ้าเริ่มเป็น `if (...) return 400` หลาย ๆ ที่ แปลว่าตรรกะหลุดมาอยู่ผิดชั้น · **ห้ามเขียน DB ตรง ๆ ในไฟล์นี้** — ทุกจุดที่แตะ order/payment เพื่อบันทึกการจ่ายของ Stripe ต้องอยู่ที่ `payment-apply.service` (CAS ที่ซ่อนใน route คือจุดที่ทำให้ `any` หลุดเข้ามาและบั๊กที่เทสต์ด้วย mock ไม่จับ) |
| `services/payment-slip.service.ts` | **สลิปโอนเงินแบบ free-first**: validate ภาพ/ยอด/เลขอ้างอิง · sha256 + `(provider, transRef)` กันซ้ำ · เก็บ `payment_slips` · review ด้วยมือ + audit | ไม่เรียกผู้ให้บริการเสียเงิน · ไม่อนุมัติ/ลงบัญชีการชำระเงินอัตโนมัติ (ใช้ `business.service.addPayment` แยก) · adapter ใหม่ต้องไม่ย้ายกติกาตรวจไปจาก `slip-verify.service.ts` |
| `modules/payments/payment-slips.routes.ts` | **HTTP ของสลิป**: multipart upload, list, image, review | auth + `hasBusinessAccess` ทุกเส้น · ไม่ส่ง `imageData` ใน list · ไม่เรียก adapter ที่ยิงเครือข่าย |

**ทิศทางข้อมูล (ทางเดียว):**
`HTTP → verify ลายเซ็น → หา order → decideCompletion()/decideStorefrontCompletion() → payment-apply (CAS + แถวเงิน) → ตอบ`

`decide*()` คืน `apply` หรือ `not_applied` เท่านั้น — ไม่เขียนอะไรลง DB
เพราะ CAS ต้องรู้ว่า "เขียนสำเร็จไหม" ซึ่งเป็นเรื่องของชั้นเขียนข้อมูล
(`payment-apply.service`) ไม่ใช่ชั้น HTTP — การแยกแบบนี้ทำให้ทั้งสองทาง
(TransferOrder / ออเดอร์หน้าร้าน) ใช้กติกาเดียวกันและถูก type-check ตอน compile

## เพดานยอดที่บังคับ (ทั้งสองมาจากเอกสาร Stripe)

| ค่าคงที่ | คุมอะไร | ที่มา |
|---|---|---|
| `THB_MAX_MINOR_UNIT` | ยอด **ต่อหน่วย** (99,999,999 สตางค์) | เอกสาร `unit_amount` — Maximum |
| `THB_MAX_CHARGE_MINOR_UNIT` | ยอด **รวมทั้ง session** = ต่อหน่วย × quantity | docs.stripe.com/currencies → "Maximum charge amounts": non-card "8 digits for all other currencies, for a maximum charge of 999,999.99" (THB ไม่อยู่ในรายการยกเว้น 12/10/9 หลัก) |

ตัวเลขทั้งสองเท่ากันโดยบังเอิญ แต่เป็นคนละเรื่อง — ถ้า Stripe เปลี่ยนเพดานยอดรวม
ต้องแก้ `THB_MAX_CHARGE_MINOR_UNIT` แยก อย่าแตะตัวบน

**ทำไมไม่ใช่แค่เชื่อต่อหน่วยพอ:** ต่อหน่วยที่เต็มพอดี × quantity แล้วยอดรวม
เกินเพดานของ Stripe — ระบบจะสร้าง payload ที่ถูกปฏิเสธตอนยิงจริง ทั้งที่ order
ถูกสร้างไว้แล้ว จึงต้องตรวจที่จุดเดียวกับที่คิด `unit_amount`

## สัญญาการตอบกลับของ webhook

ตัดสินด้วยคำถามเดียว: **"ถ้า Stripe ส่งชุดเดิมมาอีก คำตอบจะเปลี่ยนไหม?"**

| สถานะ | เมื่อไร | ทำไม |
|---|---|---|
| **2xx** `applied:true` | เขียน order เป็น VERIFIED | ตอบแล้วจบ |
| **2xx** `applied:false` + `reason` | order ไม่มี · ยอดไม่ตรง · สกุลเงินผิด · ไม่มี `client_reference_id` · order ถูกยกเลิก · event ไม่ใช่ของเรา | ไม่มีทางสำเร็จในการส่งครั้งหนัง → ตอบ 4xx แล้ว Stripe retry ~3 วัน แล้ว**ปิด endpoint ทิ้ง** กระทบลูกค้าทุกคน |
| **non-2xx** `rejected:true` | ลายเซ็นผิด/ไม่มี · secret ไม่ได้ตั้ง | secret อาจเพิ่งหมุน = **อาจ**สำเร็จในการส่งครั้งหนัง ถ้าตอบ 2xx เราจะสั่ง Stripe ว่าเลิกส่ง = เงินที่จ่ายจริงหายเงียบ |

body ที่ `applied:false` ต้องห้ามอ่านเป็น "สำเร็จ" — และต้อง `console.error` พร้อม
`refCode`/ตัวเลข เพราะ 2xx ทำให้ event ไม่โผล่ในหน้า Stripe อีก

## ข้อห้าม / ระวัง

- **ห้ามยิง Stripe จริงโดยไม่ตั้งใจ** — บัญชีเป็น live mode เงินจริงหายทันที
  `createLiveStripeTransport` โยน error ถ้า `enabled !== true`
- **ห้ามเชื่อ `session.amount_total`** — ตัวเลขที่เชื่อได้คือ `TransferOrder.amount_thb`
- **ห้ามแก้ schema ของเส้น Stripe** — ไม่มี `provider_ref`; `cs_…` เก็บใน `TransferOrder.txid`
  (`ref_code` เป็น `@unique` อยู่แล้ว) · ตาราง `payment_slips` เป็นคนละเส้น (free-first) และมี migration ของตัวเอง
- **ห้ามแก้ `.env`** — เป็นของเจ้าของ และห้าม commit ค่าจริง
- ลำดับของ `if` ใน `decideCompletion` คือสัญญา — branch แรกที่ match คือคำตอบ
  การสลับลำดับเปลี่ยน reason ที่ลูกค้าเห็นและที่ log

## เงื่อนไขก่อนรับเงินจริง (ตรวจจากของจริง 4/10/69)

โค้ดและเทสต์ของโมดูลนี้พร้อมแล้ว แต่ **ยังรับเงินจริงไม่ได้จนครบ 4 ข้อ** — ด่านที่พังบ่อยไม่ใช่โค้ด:

1. **endpoint ต้องเข้าถึงได้จากอินเทอร์เน็ต** — backend ผูก `127.0.0.1:3001` ⇒ Stripe ยิงตรงไม่ได้ ต้องผ่าน Cloudflare tunnel → `:3000` → Next rewrite `/api/*` → `:3001` · ขั้นตอน+สถานะจริงอยู่ใน `docs/ops-runbook.md` (§สิบ “สถานะ 4/10/69”)
2. **`STRIPE_WEBHOOK_SECRET` ต้องมีค่า** — ไม่มี/เป็นช่องว่างล้วน = ปฏิเสธทุก delivery ด้วย **401** + `rejected:true` โดยไม่แตะ DB (เทสต์คุมอยู่ที่ `tests/paymentsFreshClone.test.ts`) · **400** สงวนไว้ให้ body ที่ไม่ใช่ JSON หลังลายเซ็นผ่านแล้ว
3. **WAF ต้องอนุญาต path นี้** — rule default-deny ของโซนบล็อกทุก path ที่ไม่อยู่ใน allowlist ⇒ ถ้าไม่เติม `/api/payments/webhook` จะได้ **403 ที่ edge** ก่อนถึงแอป
4. **`STRIPE_LIVE_ENABLED=true` เป็นข้อสุดท้ายเสมอ** — ค่า default คือ `false` ⇒ transport เป็นของปลอม ไม่มี request ออกไป Stripe แม้ key ใน `.env` เป็น `rk_live` แล้ว · เปิดก่อนมีข้อ 1-3 = เงินเข้าจริงแต่ออเดอร์ไม่ถูกบันทึก

**URL ของ endpoint ต้องมี `/` ปิดท้าย** — ใช้ `/api/payments/webhook/` เพราะ frontend ตั้ง `trailingSlash: true` ⇒ แบบไม่มี `/` ตอบ **308** และ Stripe ไม่ตาม redirect ของ delivery (วัดจริง: `no_slash=308`, `with_slash=401`)

**การ deploy โมดูลนี้ = restart container** — `sovereign-core-api` mount `src` จาก MAIN และรัน `prisma generate && tsc && node dist/server.js` ทุกครั้งที่บูต ⇒ โค้ดใหม่ขึ้นเมื่อ container restart เท่านั้น (ถ้า `/api/payments/*` ตอบ 404 ให้ restart ก่อนไปสงสัยโค้ด · และรัน `npm run build` ใน MAIN ให้ผ่านก่อน restart เพราะถ้า tsc ในคอนเทนเนอร์ล้ม API จะไม่ขึ้นเลย)

## Payment slips — free-first (migrate + deploy แล้ว 24/10/69)

### เจตนา
รับภาพสลิปโอนเงิน + ข้อมูลที่พนักงานกรอก แล้วให้เจ้าของ/ผู้จัดการ **ตรวจด้วยมือ** โดยไม่เรียก
ผู้ให้บริการอ่านสลิป (SlipOK/EasySlip) และไม่แตะ Stripe live mode — ต้นทุน 0 บาท
การอนุมัติสลิป = "ตรวจแล้ว" **ไม่ใช่** การบันทึกการชำระเงิน; การลงบัญชียังใช้
`business.service.addPayment` ตามเดิม (แยกหน้าที่กันเพื่อไม่ให้ตรวจสลิปเขียน ledger เอง)

### ตาราง `payment_slips` (owner: payments)
- ภาพเก็บใน DB (`imageData` BYTEA, เพดาน 5 MB) — กันภาพซ้ำด้วย `imageSha256 @unique`
- `UNIQUE(provider, transRef)` — NULL ซ้ำได้ (สลิปที่ไม่มีเลขอ้างอิง)
- `amountSatang` เป็นจำนวนเต็มสตางค์ · `status` = `PENDING | APPROVED | REJECTED`
- `uploadedBy` / `reviewedBy` เป็น FK ไป `users` (SET NULL เมื่อลบ user)
- ยังไม่มี public `/shop` ใน repo นี้ ⇒ รอบนี้เป็น API ภายในสำหรับพนักงาน/เจ้าของธุรกิจ

### Endpoints (ต้อง auth + `hasBusinessAccess`)
| Method | Path | สิทธิ์ขั้นต่ำ |
|---|---|---|
| POST | `/api/payments/slips/:businessId` (multipart: `file`, `amount`, `provider?`, `transRef?`, `orderId?`, `note?`) | SALES |
| GET | `/api/payments/slips/:businessId?status=&limit=` | VIEWER |
| GET | `/api/payments/slips/:businessId/:id/image` | VIEWER |
| POST | `/api/payments/slips/:businessId/:id/review` (`{decision:"APPROVED"|"REJECTED", note?}`) | MANAGER |

- Review ครั้งแรกเท่านั้นที่เปลี่ยนสถานะ; คำตัดสินเดิม = idempotent 200, คำตัดสินตรงข้าม = 409
- ทุก upload/review เขียน `audit_logs` (`PAYMENT_SLIP_UPLOAD` / `PAYMENT_SLIP_REVIEW`) โดย mask เลขอ้างอิง
- Adapter interface: `SlipProviderAdapter` ใน service; รอบนี้ลงทะเบียนเฉพาะ `MANUAL` ที่คืนค่าว่างและไม่ยิงเน็ต
- **ยังไม่ทำ** `POST /api/shop/orders/:token/slip` + UI เหตุผล เพราะหน้าร้าน `/shop` อยู่ใน repo
  `Sovereign-Web-Standalone` — ต้องตัดสินใจเรื่องที่วาง UI ก่อน (J9e)
- **apply production แล้ว 24/10/69 12:32** — `prisma migrate deploy` สำเร็จ (`payment_slips` + 5 index + 4 FK,
  `_prisma_migrations` finished 1 แถว) หลัง backup `sovereign_20261024_122912.dump` + restore drill ผ่าน
  · เส้น `/api/payments/slips/<uuid>` ตอบ **401** บนระบบจริง (route ขึ้นแล้ว ไม่ใช่ 404)

### ซ้อม migrate บน schema จริงของ production (ทำแล้ว 24/10/69 — ไม่แตะ production)
เพื่อลดความเสี่ยงของขั้นที่ยังติด Cold Soak: dump **schema-only** ของ production (142 ตาราง) ลงฐานชั่วคราว
`sovereign_migrate_dryrun` ใน container เดียวกัน แล้ว apply `migration.sql` ด้วย `psql -v ON_ERROR_STOP=1`
ของจริง — **ผล: ผ่าน 9/9 statement (exit 0)** และตรวจพฤติกรรมกับแถวจริงในฐานชั่วคราว:

| ตรวจ | ผล |
|---|---|
| default ของคอลัมน์ | `provider=MANUAL`, `currency=THB`, `status=PENDING` |
| `transRef` เป็น NULL หลายแถว | ผ่าน (2 แถว) — Postgres ถือ NULL ต่างกัน |
| `imageSha256` ซ้ำ | ถูกปฏิเสธ (`unique_violation`) |
| `(provider, transRef)` ซ้ำ | ถูกปฏิเสธ (`unique_violation`) |
| provider ต่างกัน + `transRef` เดียวกัน | ผ่าน (2 แถว) |
| FK on delete | `businessId` = CASCADE · `orderId`/`uploadedBy`/`reviewedBy` = SET NULL |

ฐานชั่วคราวถูกลบและ `pg_database` ยืนยันแล้วว่าเหลือ 0 (ขณะซ้อม production ยังไม่มีตารางนี้ — ตอนนี้ apply จริงแล้ว)
เทสต์กันถอยหลังอยู่ที่ `tools/test/payment-slips-migration.test.mjs` (10 เคส: BOM, ชนิดคอลัมน์, NOT NULL,
unique 2 ตัว, FK rules, ห้ามแตะตารางอื่น, migration สร้างตารางซ้ำ, MANUAL-only adapter)
— พิสูจน์แล้วว่าจับได้จริงโดยตัด unique index ออกแล้วเทสต์แดง (exit 1) ก่อนคืนไฟล์

<!-- auto:begin — ส่วนนี้ gen จากโค้ดจริง (node tools/gen-module-docs.mjs) ห้ามแก้มือ -->

## ของจริงในโค้ด (auto-generated)

### ตารางที่เป็นเจ้าของ
`payment_slips`

### Routes
- `payments/payment-slips.routes.ts` (118 บรรทัด)
- `payments/payments.routes.ts` (314 บรรทัด)

### Endpoints (จาก router)
```
POST /:businessId
GET /:businessId
GET /:businessId/:id/image
POST /:businessId/:id/review
POST /checkout-session
POST /webhook
```

### Services ที่ทำงานให้โมดูลนี้
`payment-slip.service`

<!-- auto:end -->

