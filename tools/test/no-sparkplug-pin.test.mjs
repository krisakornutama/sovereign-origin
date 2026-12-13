// คุมตัวรันเทสต์ backend — บั๊ก V8 GC ใน Node 24.15.0 (nodejs/node#62393) ทำให้
// โปรเซสลูกของ node --test ตายเงียบเป็นครั้งคราว (spec reporter เหลือแค่ 'test failed'
// ระดับไฟล์) — เคสจริง: auditSearchBounds ตายทั้งไฟล์ 2 รอบใต้โหลด verify ทั้งที่รันเดี่ยว
// และรันชุดเต็มตรง ๆ ผ่าน 3/3 รอบ ไฟล์ที่ตายสลับกันไปเรื่อย ๆ จึงตัดสินว่าไม่ใช่ไฟล์เทสต์
//
// ทางแก้ที่ต้นเหตุ (ไม่ใช่ retry กลบ): ตัวรันเฉพาะเทสต์ปิด Sparkplug (เส้นทาง
// BaselineOutOfLinePrologue ที่ GC อ่านค่าผิด) + reporter อ่าน exitCode/signal ของ
// child ที่ตาย ถ้า flag นี้ถูกถอดหรือย้ายตำแหน่ง เทสต์นี้ต้องแดงทันที
// ถอด flag + เทสต์นี้คู่กันเมื่อ V8 fix (nodejs/node#65753) ลง 24.x release แล้วเท่านั้น
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const coreApi = path.join(root, 'sovereign-os/core-api');
const pkg = JSON.parse(fs.readFileSync(path.join(coreApi, 'package.json'), 'utf8'));
const runnerSrc = fs.readFileSync(path.join(coreApi, 'tests/run-with-signals.mjs'), 'utf8');

test('npm test ผ่านตัวรัน run-with-signals เท่านั้น (ไม่ใช่ tsx --test ตรง)', () => {
  assert.equal(pkg.scripts.test, 'tsx tests/run-with-signals.mjs');
});

test('--no-sparkplug อยู่ก่อนการเรียก run() และส่งต่อโปรเซสลูกผ่าน execArgv', () => {
  const flagAt = runnerSrc.indexOf("execArgv: ['--no-sparkplug']");
  const runAt = runnerSrc.indexOf('run({', flagAt > 0 ? flagAt - 200 : 0);
  assert.ok(flagAt > 0, 'ต้องมี --no-sparkplug ในตัวรัน');
  assert.ok(runAt > 0, 'ต้องเรียก run({})');
  assert.ok(runAt > 0 && flagAt > runAt && flagAt - runAt < 300, '--no-sparkplug ต้องอยู่ในตัวเลือกของ run() เดียวกัน (หลัง --test คือตำแหน่ง runner ไม่ถึง V8)');
  assert.match(runnerSrc, /execArgv:\s*\[\s*'--no-sparkplug'\s*\]/, 'flag ต้องส่งผ่าน execArgv ให้ child');
});

test('ตัวรันอ่าน exitCode/signal จาก test:complete และไม่กลืนผลตัดสิน', () => {
  assert.match(runnerSrc, /stream\.on\('test:complete'/);
  assert.match(runnerSrc, /details\?\.error/);
  assert.match(runnerSrc, /exitCode/);
  assert.match(runnerSrc, /process\.exitCode\s*=\s*sawFailure \? 1 : 0/);
  assert.match(runnerSrc, /concurrency:\s*1/);
});
