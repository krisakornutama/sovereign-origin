# NEXT1-009 อันดับ 2 — แพ็กปิดวงขาย (SEAL-009) พร้อมวาง

> สถานะตอนเขียน (12 ธ.ค. 69): `promo.active=false`, `gumroadUrl=null` ใน `portfolio/pricing.json`
> เอกสารนี้ **ไม่เปิดโปรโมชันและไม่แก้หน้าร้าน** เป็นเพียงคำสั่งพร้อมวางให้เจ้าของทำเอง
> ยอดขายยัง 0 · เงินเข้าบัญชีจริงเท่านั้นจึงปิด `SEAL-009` ได้

## ลำดับทำและเวลาต่อข้อ

| ลำดับ | งาน | เวลา | ลิงก์ตรง |
|---|---|---|---|
| 1 | Gumroad ขั้นไลเซนส์หลังซื้อ (บัตร) | 3 นาที | <https://gumroad.com/products> |
| 2 | Gumroad เปิด EARLY20 ใหม่ (ถ้าจะใช้โปร) | 4 นาที | <https://gumroad.com/products> → Checkout → Discounts |
| 3 | Reddit กด Submit อุทธรณ์บัญชี | 2 นาที | <https://www.reddit.com/appeal/> |
| 4 | Google Search Console ยืนยัน + sitemap + ขอทำดัชนี 2 หน้า | 6 นาที | <https://search.google.com/search-console> |
| 5 | LinkedIn โพสต์สาธารณะ 1 ครั้ง | 3 นาที | <https://www.linkedin.com/feed/> |
| 6 | Facebook โพสต์ 2 กลุ่ม | 5 นาที | <https://www.facebook.com/> |

รวมเวลาลงมือจริงราว 23 นาที ไม่รวมเวลารออนุมัติจากแต่ละระบบ

## 1) Gumroad ขั้นไลเซนส์หลังซื้อ — ข้อความพร้อมวาง (3 นาที)

เปิด <https://gumroad.com/products> → เลือกสินค้า Sovereign OS → แก้ Description
วางข้อความนี้ต่อท้ายคำอธิบายเดิม (อย่าลบข้อความราคาเดิม):

```text
After purchase: you will receive an email from Gumroad with your download. If you paid by card and did not get the files within 24 hours, reply to that Gumroad email or write to oweenhoper@gmail.com with your Gumroad receipt number. I will send the installer and your signed license file manually to the email you used at checkout.

หลังซื้อ: ระบบ Gumroad จะส่งอีเมลพร้อมลิงก์ดาวน์โหลดให้ทันที ถ้าไม่ได้รับไฟล์ภายใน 24 ชั่วโมง ตอบกลับอีเมลของ Gumroad หรือเขียนถึง oweenhoper@gmail.com พร้อมเลขที่ใบเสร็จ Gumroad ผมจะส่งไฟล์ติดตั้งและไฟล์ไลเซนส์ที่เซ็นแล้วให้ทางอีเมลที่ใช้ซื้อครับ
```

ตรวจเสร็จเมื่อ: เปิดหน้า `https://oweenhoper.gumroad.com/l/sovereign-os` ในหน้าต่างไม่ระบุตัวตน
แล้วเห็นข้อความสองย่อหน้าข้างบน ไม่กดสั่งซื้อจริง

หมายเหตุวงโอนตรง (ไม่ต้องทำอะไรเพิ่ม): ลูกค้าที่โอนตรงส่งสลิปตาม 7 ข้อใน `portfolio/pay.html`
เจ้าของปิดออเดอร์ด้วยคำสั่งเดียวในเครื่อง:
`node tools/order/fulfill.mjs --ref <เลข SO-> --tier <home|business|pro> --name "<ชื่อบนไลเซนส์>" --email <อีเมลลูกค้า> --amount <ยอดบาทตาม pricing.json> --slip <ไฟล์สลิป>`
คำสั่งนี้ตรวจราคาและสร้างไฟล์ส่งมอบให้อัตโนมัติ ไม่ต้องพิมพ์ใบเสร็จเอง

## 2) EARLY20 — สร้างใหม่ก่อนเปิดโปรเสมอ (4 นาที)

โปรเดิมหมดอายุ 5 ธ.ค. 69 และในไฟล์ราคาปิดอยู่ (`active=false`) · ห้ามเปิดฝั่งหน้าเว็บก่อนมีโค้ดจริง

1. เปิด <https://gumroad.com/products> → Checkout → Discounts → New discount
2. กรอก: Code `EARLY20` · Products เฉพาะ Sovereign OS · Type Percentage 20 ·
   Limitquantity ตามที่ตั้งใจ · Expiry เป็นวันที่ใหม่ในอนาคต (ใส่เวลาไทยให้ชัด)
3. เปิดลิงก์โค้ดที่ได้ในหน้าต่างไม่ระบุตัวตน ตรวจราคา:
   Home $47.20 · Business $159.20 · Pro $479.20 และ **อย่ากดจ่าย**
4. บอก agent หนึ่งบรรทัดว่า "EARLY20 เปิดแล้ว + ลิงก์โค้ด"
   agent จึงแก้ `portfolio/pricing.json` พร้อมกันสามค่า
   (`active=true`, วันหมดอายุใหม่, `gumroadUrl` ลิงก์โค้ดจริง) แล้วรัน `npm run pricing:check` ให้
5. ถ้ายังไม่พร้อม ให้คง `active=false` และ `gumroadUrl=null` ไว้ตามเดิม — หน้าเว็บจะขายราคาเต็ม

เสร็จเมื่อ: เห็นราคา $47.20 ที่ลิงก์โค้ด (ข้อ 3 จบในขั้นนี้ ถ้าไม่เปิดโปรให้ข้ามทั้งข้อ)

## 3) Reddit — กด Submit (2 นาที)

1. เปิด <https://www.reddit.com/appeal/> ขณะล็อกอิน `u/oweenhoper` อยู่
2. ช่องข้อความยังว่าง ให้วางข้อความนี้ (208 ตัวอักษร):

```text
บัญชี u/oweenhoper ถูกซ่อนทั้งบัญชี ทุกโพสต์และคอมเมนต์ขึ้นว่า removed by filters โปรไฟล์มีผู้ชม 0 ผมสมัคร 24 พ.ย. 2026 เพื่อแชร์โปรเจกต์ที่เขียนเอง ไม่ได้สแปมหรือใช้บอท ขอให้ตรวจและปลดข้อจำกัดครับ ขอบคุณครับ
```

3. กด Submit หนึ่งครั้ง รอข้อความยืนยันว่าระบบได้รับคำขอ

เสร็จเมื่อ: หน้าเว็บขึ้นข้อความได้รับคำขอแล้ว · ผลเห็นภายใน 1–3 วัน
เปิด `https://www.reddit.com/user/oweenhoper` ในหน้าต่างไม่ระบุตัวตน
ถ้าไม่ผ่าน ให้ข้ามไปข้อ 4 ไม่ต้องวนกดซ้ำ

## 4) Google Search Console (6 นาที)

1. เปิด <https://search.google.com/search-console> → เพิ่มพร็อพเพอร์ตี้
2. เลือก "คำนำหน้า URL" ใส่ให้ตรงเป๊ะ: `https://sovereignoriginshop.dpdns.org/`
3. วิธีตรวจสอบ เลือกแท็ก HTML ค่า content บนหน้าแรกต้องตรง:
   `Nt1Yi4plbBTHeuIL0kRafy28UO8J7Z_WYRsOwZBb2wo`
   ไม่ตรงให้หยุดแล้วบอก agent ค่าใหม่จาก Google อย่าปิดหน้านั้น
4. กดยืนยัน → เมนู Sitemaps → กรอก `sitemap.xml` → ส่ง
   ไฟล์จริง <https://sovereignoriginshop.dpdns.org/sitemap.xml>
5. แถบค้นหาบนสุดวางทีละหน้าแล้วกด "ขอจัดทำดัชนี":
   `https://sovereignoriginshop.dpdns.org/buy.html` และ
   `https://sovereignoriginshop.dpdns.org/launch.html`

เสร็จเมื่อ: Sitemaps ขึ้นสำเร็จ และกดขอจัดทำดัชนีครบ 2 หน้า

## 5) LinkedIn — โพสต์ 1 ครั้ง (3 นาที)

1. เปิด <https://www.linkedin.com/feed/> → เริ่มโพสต์
2. คัดลอกบล็อก §5 LinkedIn จาก `marketing-en/gumroad-posts.md` ทั้งบล็อก
3. ตั้งเป็นสาธารณะ (Anyone) เท่านั้น

เสร็จเมื่อ: เห็นโพสต์ในหน้าต่างไม่ระบุตัวตน หรือส่งลิงก์โพสต์ให้ agent
ห้ามใส่เลขบัญชีธนาคาร · ห้ามใส่ราคาบาท · ห้ามสัญญาว่าจะขายได้

## 6) Facebook — 2 กลุ่ม (5 นาที)

1. เปิด <https://www.facebook.com/> ค้นกลุ่ม `ร้านค้าออนไลน์ ขายส่ง` และ `เจ้าของร้าน`
   เลือกกลุ่มที่มีโพสต์ใหม่ใน 1 ชั่วโมง และอ่านกฎปักหมุดก่อนโพสต์
2. ใช้ `marketing/facebook-posts.md`: กลุ่มร้านค้าใช้ §1 โพสต์หลัก ·
   กลุ่มห้ามใส่ลิงก์ใช้ §1 แบบตัดลิงก์แล้ววางลิงก์ในคอมเมนต์แรก §4 ·
   Marketplace ใช้ §3 แบบสั้น
3. กลุ่มละไม่เกิน 2 กลุ่มต่อวัน ตอบคอมเมนต์ภายใน 1 ชั่วโมงด้วย §5
   ถ้าคนขอเลขบัญชี ให้ตอบ "ซื้อผ่านลิงก์บนหน้าเว็บเท่านั้น" ตาม §5

เสร็จเมื่อ: โพสต์ขึ้น 2 กลุ่ม และก๊อปลิงก์โพสต์ส่งให้ agent

## เช็กลิสต์ส่งกลับ agent (หนึ่งบรรทัดต่อข้อ)

```text
1 Gumroad ไลเซนส์: เห็นข้อความในหน้าร้านแล้ว / ยังไม่ได้
2 EARLY20: เปิดแล้ว ลิงก์ ... ราคาที่เห็น ... / ยังไม่เปิด คงราคาเต็ม
3 Reddit Submit: กดแล้ววันที่ ... / ยังไม่ได้
4 Search Console: Sitemaps สำเร็จ + ขอจัดทำดัชนี 2 หน้าแล้ว / ยังไม่ได้
5 LinkedIn: โพสต์แล้ว ลิงก์ ...
6 Facebook: โพสต์ 2 กลุ่มแล้ว ลิงก์ ...
```

agent จะตรวจจากภายนอกให้ (โพสต์มองเห็นจริง · ราคาโค้ดถูก · Google เริ่มเก็บหน้า)
และจะยังไม่เปิด `promo.active` หรือแก้ `gumroadUrl` จนกว่าจะได้ลิงก์โค้ดจริงในข้อ 2 ครับ
