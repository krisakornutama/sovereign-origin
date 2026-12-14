// SEC-AUDIT-001 — Electron shell ต้องกันการนำทางออกนอก origin ของแอป
// เหตุผล: preload (window.sovereign) ถูก attach ทุกหน้าต่าง ⇒ หน้าเว็บภายนอกที่โหลด
// ในหน้าต่างแอปจะเรียก sovereign:readDir/pickFile ได้ · ต้องมี will-navigate guard
// และ readDir ต้องไม่รับ path อะไรก็ได้ (เดิม default = C:\)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const MAIN = path.resolve(here, '../../sovereign-frontend/electron/main.js');
const HELPERS = path.resolve(here, '../../sovereign-frontend/electron/shell-helpers.cjs');
// ตัว guard ย้ายไป shell-helpers.cjs (เพดาน 800 บรรทัด) — ตรวจทั้งสองไฟล์รวมกัน
const src = readFileSync(MAIN, 'utf8') + '\n' + readFileSync(HELPERS, 'utf8');

/** นับจำนวนครั้งที่เรียก guardNavigation(...) — ไม่นับนิยามฟังก์ชัน */
function guardCalls() {
  return (src.match(/^\s*guardNavigation\(/gm) || []).length;
}

test('มี will-navigate guard และใช้กับหน้าต่างหลัก/รีโมท/wizard', () => {
  assert.match(src, /webContents\.on\('will-navigate'/, 'ไม่มี will-navigate handler');
  assert.match(src, /setWindowOpenHandler/, 'ไม่มี setWindowOpenHandler');
  assert.ok(guardCalls() >= 3, `ต้องผูก guardNavigation อย่างน้อย 3 หน้าต่าง (พบ ${guardCalls()})`);
});

test('guard ต้องอนุญาตเฉพาะ origin ของแอป และเปิด externallink อย่างปลอดภัย', () => {
  assert.match(src, /const APP_ORIGINS = new Set\(/);
  assert.match(src, /'http:\/\/localhost:3000'/);
  assert.match(src, /function isAppNavigationTarget/);
  assert.match(src, /e\.preventDefault\(\)/);
  assert.match(src, /if \(u\.protocol === 'http:' \|\| u\.protocol === 'https:'\)/);
});

test('main.js ต้องเรียก helper ที่แยกไว้ (ไม่ฝัง guard กลับเข้ามาจนเกินเพดาน)', () => {
  const main = readFileSync(MAIN, 'utf8');
  assert.match(main, /require\('\.\/shell-helpers\.cjs'\)/);
  assert.ok(main.split('\n').length <= 800, `main.js ใหญ่เกินเพดาน: ${main.split('\n').length} บรรทัด`);
});

test('readDir ต้องไม่ default ไป C:\\ และต้องตรวจขอบเขต path', () => {
  assert.ok(!/readdirSync\(dir \|\| 'C:/.test(src), "readDir ยัง default เป็น 'C:\\'");
  assert.match(src, /isInsideReadRoots\(target\)/, 'readDir ไม่ตรวจขอบเขต path');
  assert.match(src, /function isInsideReadRoots/, 'ไม่มี isInsideReadRoots');
});
