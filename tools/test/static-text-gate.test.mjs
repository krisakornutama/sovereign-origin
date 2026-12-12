// คุมเกณฑ์ "ข้อความคงที่" ใน portfolio/scripts/audit.js — flake เดิม: นับ textContent
// ทั้ง body รวมตัวเลขสด (reqs ใน future-home.js อัปเดตทุก 700ms) ทำให้รอบ baseline
// กับรอบ fonts-blocked ต่างกันหลักหน่วย (13349→13348) โดยไม่มีตัวอักษรหายจริง
// เกณฑ์ใหม่ต้อง: (1) เทียบโหนดตามลำดับไม่ชน Map (2) ไม่นับ script/style (3) ใช้
// ฟังก์ชันกลางตัวเดียวทั้งจุดตัดสินและ self-test (4) unsettled = ไม่ตัดสินแต่ยังรายงาน
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const audit = fs.readFileSync(path.join(root, 'portfolio/scripts/audit.js'), 'utf8');

test('ตัวชี้วัดเทียบแบบ multiset ไม่ใช้ Map key tag.class ที่ชนกัน', () => {
  assert.doesNotMatch(audit, /bMap = new Map\(b\.map/);
  assert.match(audit, /counts\.set\(t,/);
  assert.match(audit, /counts\.get\(t\)/);
});

test('ไม่นับข้อความใน script/style', () => {
  assert.match(audit, /['"]SCRIPT['"]/, 'ต้องข้าม SCRIPT');
  assert.match(audit, /['"]STYLE['"]/, 'ต้องข้าม STYLE');
});

test('จุดตัดสิน resilience ใช้ lostStaticChars ตัวเดียวกับ self-test', () => {
  const uses = audit.match(/lostStaticChars\(/g) || [];
  assert.ok(uses.length >= 3, `ต้องใช้ฟังก์ชันกลางทั้งตัดสินและ self-test (เจอ ${uses.length} ครั้ง)`);
  assert.match(audit, /lostStaticChars\(base,\s*downTextLen\)/);
});

test('ข้อความคงที่ไม่นิ่งต้องถูกตัดสินเป็น unsettled ไม่ใช่ผ่านเงียบ', () => {
  assert.match(audit, /settled = stable > 0 && stable \* 2 >= a\.length/);
  assert.match(audit, /!downTextLen\.settled|!base\.settled/);
});
