// ─────────────────────────────────────────────────────────────────────────────
// tools/test/desktop-bundle-serve.test.mjs
// กติกา: แอป desktop ที่แพ็กแล้วต้องเปิด dashboard จากไฟล์ในตัวเองก่อน
//        (`app://localhost`) แล้วค่อยถอยไป :3000 -> :4100 -> offline เดิม
//
// เคสจริง: ไฟล์ static ใน `resources/out` ถูกแพ็กมาด้วยแต่ shell โหลด
// `http://localhost:3000` อย่างเดียว (ดู docs/DESKTOP-INSTALL.md) ทำให้กราฟิก
// ในตัวแอปไม่แสดงเอง ต้องยืมเซิร์ฟเวอร์ไฟล์ชั่วคราวนอกตัวแอป
//
// รัน: node --test tools/test/desktop-bundle-serve.test.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const MAIN = path.join(ROOT, 'sovereign-frontend', 'electron', 'main.js');
const src = fs.readFileSync(MAIN, 'utf8');
const code = src
  .split(/\r?\n/)
  .filter((l) => !/^\s*(\/\/|\*)/.test(l))
  .join('\n');

test('main.js ลงทะเบียน protocol app:// ด้วย protocol.handle', () => {
  assert.match(code, /protocol\.handle\s*\(/, 'ต้องมี protocol.handle สำหรับ app://');
  assert.match(code, /registerSchemesAsPrivileged/, 'ต้องลงทะเบียน scheme app:// แบบ privileged ก่อน app ready');
  assert.match(code, /['"]app['"]/, 'scheme ต้องชื่อ app');
});

test('main.js ชี้ handler ไป resources/out (แพ็ก) หรือ ../out (dev)', () => {
  assert.match(code, /resources/, 'ต้องอ้างโฟลเดอร์ resources ของตัวแพ็ก');
  assert.match(code, /['"]out['"]/, 'ต้องอ้างโฟลเดอร์ out');
  assert.match(code, /dashboard/, 'ต้องเปิดหน้า dashboard เป็นหน้าแรก');
});

test('ลำดับบูต: packaged-first อยู่ก่อนการใช้ :3000', () => {
  const firstBundled = code.search(/bundledDashboard|app:\/\/localhost|loadBundledDashboard/);
  const first3000 = code.search(/DASHBOARD_URL/);
  assert.notEqual(firstBundled, -1, 'ต้องมีโค้ดโหลดหน้าในตัว (app://localhost)');
  // โค้ดโหลดหน้าในตัวต้องถูกเรียกก่อนจุดที่ใช้ DASHBOARD_URL เป็นครั้งแรกใน boot()
  const bootStart = code.indexOf('async function boot()');
  assert.notEqual(bootStart, -1, 'ต้องหา boot() เจอ');
  const bootBody = code.slice(bootStart);
  const relBundled = bootBody.search(/[Bb]undled|app:\/\//);
  const rel3000 = bootBody.search(/st\.frontend|DASHBOARD_URL/);
  assert.notEqual(relBundled, -1, 'boot() ต้องลองหน้าในตัว');
  assert.ok(relBundled < rel3000, 'boot() ต้องลองหน้าในตัวก่อน :3000');
});

test('fallback เดิมยังอยู่ครบ: :3000, :4100, offline', () => {
  assert.match(code, /localhost:3000/, 'ต้องยัง probe/use :3000 เป็น fallback');
  assert.match(code, /localhost:4100/, 'ต้องยัง probe/use :4100 เป็น fallback');
  assert.match(code, /showOffline\s*\(/, 'ต้องยังเรียกหน้า offline เดิม');
});

test('handler ต้องกัน path traversal ออกจากโฟลเดอร์ out', () => {
  assert.match(code, /\.startsWith\(/, 'handler ต้องเช็กว่าไฟล์อยู่ใต้โฟลเดอร์ out');
});
