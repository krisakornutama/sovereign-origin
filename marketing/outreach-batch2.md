# Outreach ชุดที่ 2 — 20 ราย ต่างกลุ่มจากรอบแรก (คลินิก · ที่พัก · โรงพิมพ์ · อะไหล่)

> สร้าง 30 พ.ย. 2026 · แหล่งความจริง: `marketing/outreach-emails-batch2.json` (id 101–120)
> ทุกอีเมลถูกดึงจากหน้าเว็บของธุรกิจนั้นเองซ้ำด้วย `fetch` ในวันเดียวกัน (HTTP 200 + เจอที่อยู่ในเนื้อหน้า) — ไม่ใช้ไดเรกทอรี ไม่เดา ไม่ซื้อลิสต์
> กติกาเดิมไม่เปลี่ยน: ลิงก์เดียว (`buy.html`) · ไม่มีเลขบัญชีในข้อความ · ราคา $59/$199/$599 · เพดาน **5 ฉบับ/วัน/ช่องทาง** · ไม่ส่งซ้ำคนเดิม

## ตารางเป้าหมาย (ยืนยัน 30 พ.ย. 2026)

| id | ธุรกิจ | กลุ่ม | อีเมล | หลักฐาน (หน้าเว็บของเขาเอง) |
|---|---|---|---|---|
| 101 | Smile Me Dental Clinic | คลินิกทันตกรรม | smileme.dentalclinic@gmail.com | https://smilemedentalclinic.com/contact-us |
| 102 | Granddent Dental Clinic | คลินิกทันตกรรม | granddentD@gmail.com | https://www.granddentdental.com/contact-us/ |
| 103 | Chiang Mai Dental Clinic (CIDC) | คลินิกทันตกรรม | contact@chiangmaidentist.com | https://chiangmaidentist.com/chiangmai-dental-contact-us |
| 104 | Smile Center Dental Clinic | คลินิกทันตกรรม | smilecenter.mht@gmail.com | https://smilecenterdentalclinic.com/th/ติดต่อเรา |
| 105 | Phuket Smile Dental | คลินิกทันตกรรม | contact@phuketsmiledental.com | https://www.phuketsmiledental.com/contact |
| 106 | Siamdent Dental Clinic | คลินิกทันตกรรม | siamdent@hotmail.com | https://siamdentclinic.com/contact |
| 107 | Kanlaya's Eyrie Mountain Lodge | ที่พัก | info@kanlaya-thailand.com | https://www.kanlaya-thailand.com/contact |
| 108 | Homestay Chiang Rai | ที่พัก | infohomestaychiangrai@gmail.com | http://www.homestaychiangrai.com/contact |
| 109 | Pen Cave Homestay | ที่พัก | pencave@yahoo.com | https://pencavehomestay.com/contact |
| 110 | Loog Choob Homestay | ที่พัก | loogchoob@gmail.com | http://www.loogchoob.com/contact_loog_choob.php |
| 111 | TJ Guest House | ที่พัก | tjguesthouse3@gmail.com | https://www.tjguesthouse.com/en/contact-us.html |
| 112 | Doi Isara Homestay | ที่พัก | doi.isararesort@gmail.com | https://www.doiisara.com/contactus |
| 113 | บริษัท เมริท พริ้นติ้ง จำกัด | โรงพิมพ์ | meritprint@yahoo.com | https://www.meritprinting.co.th/th/ContactUs |
| 114 | บริษัท นีโอดิจิตอล จำกัด | โรงพิมพ์ | admin@neodigital.co.th | https://www.neodigital.co.th/contact-us |
| 115 | บริษัท เอ็ม.ไอ.ดับบลิว. กรุ๊ป จำกัด | โรงพิมพ์ | sale@miwgroup.co.th | https://miwgroup.co.th/contact/ |
| 116 | บริษัท ต้นฉบับ (2022) จำกัด | โรงพิมพ์ | tonchabubprint@hotmail.com | https://www.tonchabub.co.th/contact-us.php |
| 117 | AUTOBACS Thailand | อะไหล่/ศูนย์บริการ | customer@siamautobacs.co.th | https://www.autobacs.co.th/th/contact-us |
| 118 | เจพีออโต้ซัพพลาย | อะไหล่ | jpautosupply@gmail.com | https://jpautosp.com/contact-us |
| 119 | ทวีปอะไหล่ยนต์ | อะไหล่ | thaweepinter@gmail.com | https://www.thaweepalai.com/contactus |
| 120 | CHIRA AUTOMOTIVE (2000) CO., LTD. | อะไหล่ | info@chiraauto.com | https://www.chiraauto.com/contact.html |

**ตัดออกเพราะตรวจไม่ผ่าน (ไม่เดาแทน):** `info@pattanasilp.co.th` (ไม่พบอีเมลบนหน้าที่อ้าง) · `sales@niyomkij.co.th` (ไม่พบ) · `support@bu-autoparts.com` (หน้าโหลดไม่ขึ้น/ไม่พบ) · `toyotaatunited.a@gmail.com` (ผ่านการตรวจ แต่ตัดออกเพื่อให้เหลือ 20 และกระจายกลุ่มเท่ากัน)

## ตารางส่ง (เพดาน 5 ฉบับ/วัน/ช่องทาง — ของใหม่ + ของติดตามนับรวมกัน)

| วัน | ส่งอะไร | จำนวน | ลิงก์ |
|---|---|---|---|
| 1 ธ.ค. | ชุดใหม่ 101–105 | 5 | `outbox/gmail-b2-101.url` … `-105.url` |
| 2 ธ.ค. | ชุดใหม่ 106–110 | 5 | `outbox/gmail-b2-106.url` … `-110.url` |
| 3 ธ.ค. | ติดตาม #10 #12 #14 + ใหม่ 111–112 | 3 + 2 = 5 | `gmail-followup-10/12/14.url` + `gmail-b2-111/112.url` (ข้อความสั้น #13 ทางโทร/LINE ไม่นับช่องอีเมล) |
| 4 ธ.ค. | ติดตามชุดแรก 5 รายแรก (#15–#19) | 5 | `--followup --due=2026-12-04` (เว้น #20 กับ #11 ไว้พรุ่งนี้) |
| 5 ธ.ค. | ติดตาม #20 #11 + ใหม่ 113–115 | 2 + 3 = 5 | `gmail-followup-20/11.url` + `gmail-b2-113/114/115.url` |
| 6 ธ.ค. | ชุดใหม่ 116–120 | 5 | `outbox/gmail-b2-116.url` … `-120.url` |

**ทำไมต้องแบ่งแบบนี้:** วันที่ 3–4 ธ.ค. มีของติดตามครบกำหนดพอดี ⇒ ถ้าส่งของใหม่เต็ม 5 ฉบับด้วยจะกลายเป็น 8/วัน = ผิดกติกาและเสี่ยงถูกมองเป็นสแปม · ทุกวันในตารางนี้จึงไม่เกิน 5 และแต่ละวันตรวจซ้ำได้ด้วย `npm run outreach:check`

## วิธีสร้าง/ตรวจลิงก์ซ้ำ

```bash
cd sovereign-origin
node tools/outreach/gmail-urls.mjs --file=marketing/outreach-emails-batch2.json --from=1  --count=5   # 101–105
node tools/outreach/gmail-urls.mjs --file=marketing/outreach-emails-batch2.json --from=6  --count=5   # 106–110
node tools/outreach/gmail-urls.mjs --file=marketing/outreach-emails-batch2.json --from=11 --count=5   # 111–115
node tools/outreach/gmail-urls.mjs --file=marketing/outreach-emails-batch2.json --from=16 --count=5   # 116–120
npm run outreach:check     # ตรวจทั้งชุดแรก + ชุดที่ 2 + เพดานต่อวัน + ที่อยู่ซ้ำ/ตีกลับ
```

## บันทึกผล (กรอกหลังส่ง)

| id | ส่งเมื่อ | ผล | ตอบ? |
|---|---|---|---|
| 101 | | | |
| 102 | | | |
| 103 | | | |
| 104 | | | |
| 105 | | | |
| 106 | | | |
| 107 | | | |
| 108 | | | |
| 109 | | | |
| 110 | | | |
| 111 | | | |
| 112 | | | |
| 113 | | | |
| 114 | | | |
| 115 | | | |
| 116 | | | |
| 117 | | | |
| 118 | | | |
| 119 | | | |
| 120 | | | |
