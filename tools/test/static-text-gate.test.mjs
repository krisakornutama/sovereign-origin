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

test('ฟีดสดใต้ #feedList ถูกแยกออกจากข้อความคงที่และไม่นับเป็นสูญเสีย', () => {
  assert.match(audit, /LIVE_FEED_ID = 'feedList'/);
  assert.match(audit, /el\.closest\('#feedList'\)/, 'โหนดใต้กล่องฟีดต้องถูกทำเครื่องหมาย live');
  assert.match(audit, /liveLen/, 'ต้องเก็บความยาวส่วนฟีดสดแยกเพื่อหักออก');
  assert.match(audit, /base\.liveLen != null \? base\.len - base\.liveLen : base\.len/, 'lost ต้องเทียบเฉพาะส่วนที่ไม่ใช่ฟีดสด');
});

test('ฟีดสดหักออกแล้วข้อความคงที่หายจริงต้องยังแดง (self-test เคส H)', () => {
  assert.match(audit, /real static loss must still fire/, 'self-test ต้องพิสูจน์ว่าหักฟีดแล้วไม่กลบการหายจริง');
  assert.match(audit, /live feed swing must be ignored/, 'self-test ต้องพิสูจน์ว่าฟีดแกว่งโดยเจตนาไม่แดงหลอก');
});
test('ข้อความคงที่ไม่นิ่งต้องถูกตัดสินเป็น unsettled ไม่ใช่ผ่านเงียบ', () => {
  assert.match(audit, /settled = stable > 0 && stable \* 2 >= a\.length/);
  assert.match(audit, /!downTextLen\.settled|!base\.settled/);
});
