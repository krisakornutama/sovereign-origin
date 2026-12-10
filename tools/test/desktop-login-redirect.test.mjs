// แอป desktop เปิดที่ /dashboard/ เสมอ — ถ้า session หมดอายุ ต้องพากลับหน้า login
// ไม่ใช่ค้างที่ข้อความ "ไม่มีสิทธิ์" ที่ไม่มีทางออก (เคสจริง 10/12/69: ผู้ใช้เข้าแอปไม่ได้)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dashboard = fs.readFileSync(path.join(root, 'sovereign-frontend/src/pages/dashboard.tsx'), 'utf8');

test('แดชบอร์ดพาคนที่ไม่มี session กลับหน้า login', () => {
  assert.match(dashboard, /window\.location\.replace\('\/'\)/, 'ต้องมี redirect ไปหน้า login (/)');
  const guard = dashboard.match(/useEffect\(\(\) => \{\s*if \(isHydrated && \(!isAuthenticated \|\| !user\)\)[\s\S]{0,160}?\}, \[[^\]]*\]\);/);
  assert.ok(guard, 'redirect ต้องอยู่ใน useEffect ที่รอ hydrate และเช็ค isAuthenticated/user');
});

test('ไม่มีทางตัน: แดชบอร์ดไม่เรนเดอร์ข้อความ "ไม่มีสิทธิ์" แทนหน้า login', () => {
  assert.doesNotMatch(dashboard, /dashboard\.unauthorized/, 'ต้องไม่เหลือ dead-end ที่แสดงเฉพาะข้อความไม่มีสิทธิ์');
});

test('หน้า login (/) ยังพาคนที่ล็อกอินแล้วไปแดชบอร์ด', () => {
  const home = fs.readFileSync(path.join(root, 'sovereign-frontend/src/pages/index.tsx'), 'utf8');
  assert.match(home, /router\.push\(mustChangePassword \? '\/change-password' : '\/dashboard'\)/);
});
