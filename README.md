# Sovereign OS

> **ซื้อเวอร์ชันพร้อมใช้ / ให้ติดตั้งให้:** โค้ดในเรพนี้เปิดให้อ่านและรันเองได้ฟรี ·
> เวอร์ชันพร้อมใช้ + ไลเซนส์ออฟไลน์ + บริการติดตั้ง/ย้ายข้อมูล อยู่ที่หน้าเดียว:
> **[sovereignoriginshop.dpdns.org/buy.html](https://sovereignoriginshop.dpdns.org/buy.html)** — Home $59 · Business $199 · Pro $599
> (จ่ายครั้งเดียว ไม่มีรายเดือน · คืนเงิน 7 วัน) · ขอใบเสนอราคา/ให้ติดตั้งให้: เปิด issue ด้วยแม่แบบ
> "ขอใบเสนอราคา / ให้ติดตั้งให้" หรืออ่าน [SUPPORT.md](SUPPORT.md)

[English](README.en.md) · ไทย

ระบบบ้านอัจฉริยะ Sovereign ที่ดูแลตัวเองได้ (Self-Sovereign Home OS) — Security, Resilience, AI และ Telemetry ในชุดเดียว
ทดสอบ backend 1,823 tests (ข้าม 1) + tooling 1,287 tests ผ่านทั้งหมด (6 พ.ย. 2026) · core-api รันบน RAM ~220MiB, CPU <0.5%

> **Community Edition (Docker อย่างเดียว — ไม่ต้องมี Node.js บนเครื่อง):**
> `cp deploy/community/.env.example deploy/community/.env` แล้ว `docker compose -f deploy/community/docker-compose.yml up -d --build`
> ดูรายละเอียดที่ [`deploy/community/README.md`](deploy/community/README.md)

## 🎬 เดโม 15 วินาที

11 ฉากจากระบบจริง: Dashboard → แจ้งเตือน → ประวัติ alert → อุปกรณ์ IoT → กราฟ 24 ชม. → ผู้ใช้/รหัสเชิญ → ตั้งค่า Telegram → Audit log → PDPA consent → สมัครด้วยรหัสเชิญ → Security

![เดโม 15 วินาที: Dashboard, แจ้งเตือน, อุปกรณ์ IoT และหน้าจอหลักของ Sovereign OS](docs/media/demo.gif)

> ภาพนิ่ง 11 ฉาก (15 วิ) จากระบบที่รันจริง — ต้นฉบับแยกไฟล์: [`docs/media/screens/`](docs/media/screens) · วิดีโอ 3 ฉากเดิม: [`docs/media/demo.mp4`](docs/media/demo.mp4)

สตอรีบอร์ด + คำสั่งจำลองอุณหภูมิ + สคริปต์ยิง alert จริง: [`docs/PRELAUNCH-DEMO.md`](docs/PRELAUNCH-DEMO.md)

## 🆓 เครื่องมือฟรี — Sovereign Seal (ตราประทับไฟล์)

ของฟรีที่แยกจากตัวระบบนี้ ใช้ได้ทันทีโดยไม่ต้องติดตั้งอะไร: ลากไฟล์ใส่ → ได้ SHA-256 + ตราที่เซ็นด้วย Ed25519
แล้วใครก็ตรวจได้เองแบบออฟไลน์ว่าเป็นไบต์เดียวกันกับตอนเซ็น (ไม่มีบัญชี ไม่มีเซิร์ฟเวอร์ ไม่มีเน็ตก็ใช้ได้)

- หน้าเว็บ: [ไทย](https://sovereignoriginshop.dpdns.org/seal.html) · [English](https://sovereignoriginshop.dpdns.org/seal-en.html)
- ดาวน์โหลด: [seal-v1.0.0](https://github.com/krisakornutama/sovereign-origin/releases/tag/seal-v1.0.0) — ไฟล์เดียวจบ + `seal-cli` สำหรับตรวจในเทอร์มินัล
- ชุดดาวน์โหลดเซ็นด้วยเครื่องมือนี้เอง: `sha256sum -c SHA256SUMS.txt` แล้ว `node seal-cli-1.0.0.mjs verify SHA256SUMS.txt SHA256SUMS.txt.seal.json` (exit 0 = ไบต์ตรงและลายเซ็นถูก)

**ซื้อระบบหลังบ้านแบบโอนตรง** (ไม่ผ่านบัตร ไม่ค้างที่ Gumroad): [pay.html](https://sovereignoriginshop.dpdns.org/pay.html) ·
[pay-en.html](https://sovereignoriginshop.dpdns.org/pay-en.html) — โอนเข้าบัญชีกรุงไทย 4440626505 (กฤษกรณ์ อุตมะ),
ส่งสลิปทางอีเมล, ได้ไฟล์กับไลเซนส์ภายใน 24 ชั่วโมง

## 🖥️ รับช่วงต่อบนเครื่องใหม่ (clone แล้วรันได้เลย)

```bash
git clone https://github.com/krisakornutama/sovereign-origin.git
cd sovereign-origin
```

**ทางเร็วสุด — Community Edition ด้วย Docker (ไม่ต้องมี Node.js บนเครื่อง)**

```bash
cp deploy/community/.env.example deploy/community/.env
# ต้องตั้ง 3 ค่า: POSTGRES_PASSWORD, EMQX_PASSWORD, JWT_SECRET (สุ่ม 24 ตัวอักษรขึ้นไป)
# SEED_ADMIN_PASSWORD ไม่บังคับ — ถ้าเว้นว่าง ระบบจะสุ่มให้และพิมพ์ใน log ของ service migrate
docker compose -f deploy/community/docker-compose.yml up -d --build
```

- เว็บ `http://localhost:3000` · API `http://localhost:3001/healthz` · MQTT `1883`
- ผู้ใช้เริ่มต้น `admin` (รหัสอยู่ใน `deploy/community/.env`)
- เพิ่มสมาชิกด้วยรหัสเชิญ: หน้า **Users → การ์ดรหัสเชิญ** หรือ
  `docker compose -f deploy/community/docker-compose.yml exec api node dist/scripts/make-invite.js --role OPERATOR --days 7`
- หยุด: `docker compose -f deploy/community/docker-compose.yml down` (ข้อมูลยังอยู่)

**โหมดพัฒนา (แก้โค้ดแล้วเห็นผลทันที)**

```bash
cd sovereign-os/core-api && npm ci && npx prisma generate && npm run dev   # :3001
cd sovereign-frontend && npm ci && npm run dev                              # :3000
```

**รันเทสต์ก่อนแก้โค้ด** — API: `cd sovereign-os/core-api && npm test` · เว็บ: `cd sovereign-frontend && npm run typecheck && npm run build`
ด่านกัน Pro หลุดเข้า CE: `node tools/verify/open-core-boundary.mjs` (ต้องได้ 0 จุด)

## 🚀 ติดตั้งครั้งเดียวใช้งานได้เลย (One-Shot Install)

**ต้องมี Docker ก่อน** (Windows: Docker Desktop / Linux: docker engine + compose v2) **+ Node.js 20+** สำหรับตัวติดตั้งเท่านั้น (ทาง Docker ด้านบนไม่ต้องใช้ Node.js)

**Windows — ดับเบิลคลิก:**
```bat
tools\install\install.cmd
```

**Linux / macOS:**
```bash
node tools/install/install.mjs
```

ตัวติดตั้งครั้งเดียวทำ **ทั้งโปรเจ็กต์** ในเทิร์นเดียว: ตรวจ prerequisite → สร้าง env ทุกชั้น (`infra/.env`, `core-api/.env`, `frontend/.env`, `agent-runner/.env` — สุ่ม secret ให้ รันซ้ำไม่ทับค่าเดิม) → `docker compose up -d` → รอ healthy → ตรวจสุขภาพ API จริง → (ถ้า `--with-runner`) ลงทะเบียน scheduled task ของ agent runner แล้วตรวจสอบย้อนหลับด้วย `schtasks /Query` → พิมพ์ URL + รหัสล็อกอิน

### Flags

| Flag | ความหมาย |
|---|---|
| `--dry-run` | ดูแผน + .env ที่จะสร้าง (ทุกความลับถูกปิด) โดยไม่ลงมือใด ๆ |
| `--verify-only` | ตรวจระบบอย่างเดียว ไม่แตะไฟล์/ไม่สั่ง compose |
| `--with-runner` | ติดตั้ง agent runner + ลงทะเบียน scheduled task บนเครื่องนี้ด้วย |
| `--with-runner --machine-token=…` | ใส่ token จากหน้า Agent Queue ล่วงหน้า |
| `--no-frontend` | ข้าม Dashboard (กันชน port 3000) |
| `--prod` | ใช้ docker-compose.prod.yml (build production images) |
| `--force` | สร้าง `infra/.env` ใหม่จากเทมเพลต (สำรองไฟล์เก่า .bak) — **รหัส DB เดิมจะเปลี่ยน** |

ตัวติดตั้งเก่า (`install.ps1` / `install.sh`) ยังใช้ได้เหมือนเดิม — ทำเฉพาะส่วน Docker stack

### Flags

| Flag | ความหมาย |
|---|---|
| `--auto` / `-Auto` | เงียบสนิท ใช้ค่า default ทั้งหมด (เหมาะ Raspberry Pi / ติดตั้งห่างสายตา) |
| `--prod` / `-Prod` | ใช้ docker-compose.prod.yml (build production images) |
| `--no-frontend` / `-NoFrontend` | ข้าม Dashboard (กันชน port 3000) |
| `--dry-run` / `-DryRun` | ดูแผน + .env ที่จะสร้าง โดยไม่ลงมือ |
| `--force` / `-Force` | สร้าง .env ใหม่จาก template (สำรองไฟล์เก่า .bak) |
| `--telegram-token=…` / `-TelegramToken` | ใส่ Telegram token ล่วงหน้า |

## ⚙️ หลังติดตั้ง — เปิดฟีเจอร์เสริม (ทั้งหมดไม่บังคับ)

| ฟีเจอร์ | วิธีเปิด |
|---|---|
| **Telegram Alert** (แจ้งเตือน severity เกรด production) | ใส่ `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` ใน `infra/.env` → `docker compose up -d` |
| **UPS Shutdown** (แบตเตอรี่ถึงขีด → CHECKPOINT → ปิดเครื่อง) | `UPS_ENABLED=true` + มี NUT server (`upsd`) → ระวัง `UPS_DRY_RUN` |
| **AI / Ollama** (Dhamma, Agent, Analyst) | ติดตั้ง Ollama แล้วเปิด `AI_ANALYST_ENABLED=true` + ตั้ง `OLLAMA_MODEL` |
| **การลงทุน** (Portfolio) *(Pro — ไม่อยู่ใน CE)* | `PORTFOLIO_ENABLED=true` + ตั้งพอร์ต/ราคา |
| **เซนเซอร์ IoT** (MQTT) | ต่อ ESP32 ส่ง MQTT ไป EMQX (`sovereign/…`) |

## 🏠 ทรัพยากรขั้นต่ำ

- x86_64 (แนะนำ) / arm64, Docker, RAM ≥ 2GB, disk ~10GB
- ระบบหลัก ~1.5–2GB RAM รวม (core-api 220MiB + Postgres + Timescale + EMQX)
- AI (Ollama) เพิ่มอีก ~4–8GB RAM ตามโมเดล

## 📂 โครงสร้าง

```
sovereign-os/
  core-api/     ← Backend (Express + Prisma, 58 modules)
  infra/        ← docker-compose (dev/prod) + .env (ไม่เข้า git)
sovereign-frontend/  ← Dashboard (Next.js)
docs/           ← Blueprint เอกสารออกแบบ (SERIES_RED_DMS_BLUEPRINT.md) + คู่มือ Google Search Console สำหรับเว็บ portfolio (google-search-console-guide.md)
tools/install/  ← ตัวติดตั้งคลิกเดียว
```

## 🧪 ทดสอบ

```bash
cd sovereign-os/core-api
npm test   # 1,823 tests (tsx --test, serial)
npm run build  # tsc ตรวจ type + build dist/
```

## 🗺️ ถนนสู่ชุด 🔴 (หลัง Soak Phase 3–7 วัน)

- External Dead-Man Switch (ESP32-S3 + 4G) — ดู `docs/SERIES_RED_DMS_BLUEPRINT.md`
- Cold Standby Machine (Postgres replication + Wake-on-LAN)

## 📚 เอกสารและประวัติการพัฒนา

- [`CHANGELOG.md`](CHANGELOG.md) — สรุปสิ่งที่พัฒนา/แก้ในแต่ละเวอร์ชัน (ล่าสุด v1.3.0)
- [`QUEUE.md`](QUEUE.md) — งานค้างและสถานะ launch ล่าสุด
- [`docs/FAQ-REDDIT.md`](docs/FAQ-REDDIT.md) — คำตอบสำหรับคอมเมนต์เปิดตัว
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — สถาปัตยกรรมและเส้นแบ่งโมดูล

## 📄 License และขอบเขต Open-Core

- **Community Edition (โค้ดใน repo นี้):** [AGPL-3.0](LICENSE) — ใช้/แก้/ต่อยอดได้ ถ้าให้บริการแบบเครือข่ายต้องเปิดโค้ดที่แก้ด้วย
- **Pro modules (แยกออกแล้ว 04/11/69):** business / shop / treasury / POS / fleet อยู่ใน private repo `project-sovereign-pro` — repo นี้เหลือ CE ล้วน API ของโมดูล Pro ตอบ 404 พร้อมบอกชื่อโมดูล (ไม่ทำให้ทั้ง API ล่ม)
- เส้นแบ่งฉบับเต็ม + สิ่งที่ห้ามตัดออกจาก CE (consent, privacy, audit): [`docs/OPEN-CORE.md`](docs/OPEN-CORE.md)

> ⚠️ Community Edition พร้อมใช้แล้ว (แยก Pro ออกเสร็จ 04/11/69) — โมดูล Pro ตอบ 404 พร้อมชื่อโมดูล ไม่ทำให้ API ล่ม
