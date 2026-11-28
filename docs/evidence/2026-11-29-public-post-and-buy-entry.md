# 2026-11-29 — มีของขายจริงบนเน็ต + โพสต์สาธารณะ + จุดขายในทุกเรพ public

ทุกบรรทัดในไฟล์นี้มาจากคำสั่งที่รันจริงในเครื่องนี้ (curl ไม่มี cookie / `gh` ที่ล็อกอินเป็น `krisakornutama`)
ไม่มีการอ้างผลที่ไม่เกิดขึ้น

## 1. หน้าขายที่คนนอกเปิดดูได้ (พร้อมช่องทางรับเงิน)

| URL | HTTP | ไบต์ | ราคาที่เห็น | เลขบัญชีที่พบ |
|---|---|---|---|---|
| https://sovereignoriginshop.dpdns.org/buy.html | **200** | 23,499 | $59 / $199 / $599 | `4440626505` ×3 · `กฤษกรณ์ อุตมะ` ×4 · `ธนาคารกรุงไทย` ×1 |
| https://oweenhoper.gumroad.com/l/sovereign-os | **200** | 34,699 | $59 / $79 / $199 / $599 | `4440626505` ×3 · `กฤษกรณ์ อุตมะ` ×2 |

คำสั่งที่ใช้ยืนยัน (ผลตามตาราง):

```
curl -s -o /dev/null -w '%{http_code} %{size_download}\n' https://sovereignoriginshop.dpdns.org/buy.html
curl -s https://sovereignoriginshop.dpdns.org/buy.html | grep -o '4440626505\|กฤษกรณ์ อุตมะ\|ธนาคารกรุงไทย' | sort | uniq -c
curl -s https://oweenhoper.gumroad.com/l/sovereign-os | grep -o '4440626505\|กฤษกรณ์ อุตมะ' | sort | uniq -c
```

- เลขบัญชี/ชื่อบัญชีอยู่บนหน้าเว็บเท่านั้น (ไม่เคยอยู่ในข้อความ outreach หรือโพสต์)
- Gumroad คิดเงินบัตรแล้วจ่ายออกเข้าบัญชีกรุงไทยของเจ้าของผ่าน payout — หน้าของเรายังแสดงการโอนตรงเข้าบัญชีเดียวกันสำหรับคนที่ไม่อยากจ่ายบัตร

## 2. โพสต์สาธารณะที่ขึ้นจริง (เปิดด้วยcurl แบบไม่ล็อกอินได้)

| โพสต์ | URL | HTTP | หลักฐาน |
|---|---|---|---|
| GitHub Discussion #209 (Show and tell) | https://github.com/krisakornutama/sovereign-origin/discussions/209 | **200** | `<title>` ของหน้า = ชื่อโพสต์เต็ม · เนื้อความมีลิงก์ `buy.html` 1 เส้น (202,228 ไบต์) |
| Public gist | https://gist.github.com/krisakornutama/f95eda2c91103957c1cbe19e79bf6c9c | **200** | เนื้อความดิบที่ `gist.githubusercontent.com/.../raw` มี `buy.html` |

## 3. Reddit — ติดที่ไหน (ไม่ใช่ draft ค้าง แต่เป็นกำแพงของแพลตฟอร์ม)

- เปิด `https://www.reddit.com/r/thaithai/submit` ด้วยเซสชัน `u/oweenhoper` → กรอกหัวข้อ + เนื้อความครบ
  (เนื้อความจาก `marketing/facebook-posts.md` §8) → กดปุ่ม Post (ยิงที่ `R-POST-FORM-SUBMIT-BUTTON` จริง)
  → **หน้าไม่เปลี่ยน, ไม่มีโพสต์ใหม่, ไม่มีข้อความ error**
- สาเหตุที่วัดได้: ช่อง **post flair เป็น `*` (บังคับ)** แต่รายการ flair ของซับว่าง — ตัวเลือกที่เปิดได้มีแค่
  `Edit user flair` / `Clear Flair` / `Apply` และไม่มีป้ายใดให้เลือก (ตรงกับที่จดไว้ใน §9 ของไฟล์เดียวกัน)
- ซ้ำกับหลักฐานเดิม: ทุกโพสต์/คอมเมนต์ของบัญชีนี้ขึ้น "removed by Reddit's filters" ทั้งเว็บ (§8.1) ⇒ แม้โพสต์ติดก็มองไม่เห็นจากภายนอก
- ทางออกที่เหลือต้องเป็นเจ้าของ: กด appeal ที่ `reddit.com/appeal/` หรือใช้บัญชีที่มี karma/อายุถึงเกณฑ์

## 4. จุดขาย "ซื้อ / ให้ติดตั้งให้ / ขอใบเสนอราคา" ในเรพ public (push แล้ว)

ทุกเรพได้ `SUPPORT.md` + บล็อก README ใต้ H1 + `.github/ISSUE_TEMPLATE/paid-install.yml`
(ลิงก์เดียว = `https://sovereignoriginshop.dpdns.org/buy.html` — ไม่มีเลขบัญชีในเรพ)

| เรพ | commit | README มีลิงก์ (raw, ไม่ล็อกอิน) |
|---|---|---|
| sovereign-origin | `c25ccb8` | 1 |
| sovereign-os | `ef9117d` | 1 |
| sovereign-agents | `f5edd62` | 1 |
| sovereign-succession | `5598544` | 1 |
| sovereign-rule-engine | `8ee0fff` | 1 |
| sovereign-vault | `0492e8a` | 1 |
| sovereign-attest | `1c6f33e` | 1 |
| project-sovereign | `72670cf` | 1 |

ยืนยันด้วย `curl -s https://raw.githubusercontent.com/krisakornutama/<repo>/main/README.md | grep -c buy.html` = 1 ทุกเรพ
และ `curl …/main/SUPPORT.md` = HTTP 200

## 5. ยังเปิดอยู่

- ยอดขายยัง 0 (`SEAL-009`) — หน้าร้านและโพสต์มีแล้ว แต่ยังไม่มีคนจ่าย
- Reddit ต้องเจ้าของกด appeal (agent ทำแทนไม่ได้)
- Google Search Console ยังไม่ได้ยืนยันโดเมน (Bing/Yandex ได้จาก IndexNow แล้ว)
- ข้อความติดตาม outreach #10–#14 ครบกำหนด 2026-12-03 (ดู `marketing/outreach-20.md` §3.3)
