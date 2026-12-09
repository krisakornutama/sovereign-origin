// ─────────────────────────────────────────────────────────────────────────────
// tools/test/api-cors-app-origin.test.mjs
// กติกา: Core API ต้องยอมรับ origin `app://localhost` ของแอป desktop
//        เปิดหน้า dashboard จากไฟล์ในตัวเอง (Electron packaged-first)
//        ไม่งั้น browser บล็อกทุก fetch (ไม่มี Access-Control-Allow-Origin)
//        → useApiConnection มองว่า API ตาย → แบนเนอร์ "กำลังเชื่อมต่อใหม่…"
//        ขึ้นตลอดทั้งที่ API :3001 ตอบ 200 ปกติ
//
// เคสจริง: curl โชว์ 200 แต่ไม่มี Access-Control-Allow-Origin สำหรับ
//        origin app://localhost เพราะ corsOrigin ใน config มีแค่
//        http://localhost:3000 (production) / +127.0.0.1:3000 (dev)
//        และ .env ของผู้ใช้ไม่มี CORS_ORIGIN จึงตกค่า default ข้างบน
//
// วิธีแก้ที่อนุญาต: เติม `app://localhost` ลง corsOrigin default
//        ใน sovereign-os/core-api/src/config/index.ts (ไฟล์ไม่หวงห้าม)
//        server.ts และ realtime/socket.ts อ่าน config.corsOrigin ที่เดียว
//        → Express CORS และ Socket.IO ได้ origin ใหม่ด้วยกันอัตโนมัติ
//        ไม่แตะ config.ts ฝั่ง frontend, ไม่แตะไฟล์ critical ใด ๆ
//
// รัน: node --test tools/test/api-cors-app-origin.test.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CONFIG = path.join(ROOT, 'sovereign-os', 'core-api', 'src', 'config', 'index.ts');
const SERVER = path.join(ROOT, 'sovereign-os', 'core-api', 'src', 'server.ts');
const SOCKET = path.join(ROOT, 'sovereign-os', 'core-api', 'src', 'realtime', 'socket.ts');

const cfg = fs.readFileSync(CONFIG, 'utf8');
const server = fs.readFileSync(SERVER, 'utf8');
const socket = fs.readFileSync(SOCKET, 'utf8');

test('corsOrigin default ต้องมี app://localhost (ทั้ง production และ dev)', () => {
  assert.match(cfg, /app:\/\/localhost/, 'corsOrigin default ต้องยอมรับ app://localhost');
  // ต้องอยู่บนบรรทัด corsOrigin จริง ไม่ใช่แค่คอมเมนต์
  const line = cfg.split(/\r?\n/).find((l) => l.includes('corsOrigin'));
  assert.ok(line, 'ต้องหา config.corsOrigin เจอ');
  assert.match(line, /app:\/\/localhost/, 'app://localhost ต้องอยู่ในค่า default ของ corsOrigin');
});

test('corsOrigin default เดิมยังอยู่ครบ (:3000 และ 127.0.0.1:3000)', () => {
  assert.match(cfg, /http:\/\/localhost:3000/);
  assert.match(cfg, /http:\/\/127\.0\.0\.1:3000/);
});

test('server.ts และ socket.ts ต้องอ่าน config.corsOrigin ที่เดียว (ไม่มี allowlist แยก)', () => {
  assert.match(server, /config\.corsOrigin/, 'server.ts ต้องใช้ config.corsOrigin');
  assert.match(socket, /config\.corsOrigin/, 'socket.ts ต้องใช้ config.corsOrigin');
  assert.doesNotMatch(server, /app:\/\/localhost/, 'ห้าม hardcode app://localhost ใน server.ts — แก้ที่ config ที่เดียว');
  assert.doesNotMatch(socket, /app:\/\/localhost/, 'ห้าม hardcode app://localhost ใน socket.ts — แก้ที่ config ที่เดียว');
});
