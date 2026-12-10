// เทสต์คุมการซ่อนการ์ด TREASURY / Survival Runway ในแดชบอร์ด (red-first)
// เหตุผล: backend ไม่มี GET /api/portfolio/summary และไม่มี route/ตาราง portfolio
// การ์ดจึงขึ้น "ยังไม่มีข้อมูล" ตลอด และลิงก์ /treasury ก็ไม่มีหน้า
// กติกา: ซ่อนที่จุดเดียว (isVisibleForUser) — ไม่ลบโค้ดการ์ด เพื่อเปิดกลับได้เมื่อมี endpoint จริง
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const dashPath = path.join(root, 'sovereign-frontend/src/pages/dashboard.tsx');
const src = fs.readFileSync(dashPath, 'utf8');

test('แดชบอร์ดซ่อน widget wealth (การ์ด TREASURY)', () => {
  assert.match(src, /if \(k === 'wealth'\) return false;/, 'ต้องมี guard ซ่อน wealth ใน isVisibleForUser');
});

test('guard อยู่ในฟังก์ชัน isVisibleForUser (จุดเดียวคุมทั้ง render และรายการจัดเรียง)', () => {
  const fn = src.slice(src.indexOf('const isVisibleForUser = (k: WidgetKey) => {'));
  const body = fn.slice(0, fn.indexOf('};') + 2);
  assert.match(body, /k === 'wealth'\) return false/, 'guard ต้องอยู่ใน isVisibleForUser');
});

test('โค้ดการ์ด wealth ยังอยู่ (ไม่ลบ — เปิดกลับได้เมื่อมี endpoint จริง)', () => {
  assert.match(src, /case 'wealth': \{/, 'ต้องยังมี case wealth ใน renderDense');
});

test('การ์ดที่มองเห็นกรองผ่าน isVisibleForUser', () => {
  assert.match(src, /const visibleOrder = order\.filter\(\(k\) => isVisibleForUser\(k\)/, 'visibleOrder ต้องกรองด้วย isVisibleForUser');
});
