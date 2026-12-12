#!/usr/bin/env node
/* ── ตัวซ่อม Defender ขั้นอัปเดตแพลตฟอร์ม (error 577 หลัง sfc/DISM ไม่หาย) ──────────
   ล็อกพฤติกรรมที่ต้องคงไว้:
   1) เรียก MpCmdRun ตามลำดับ Microsoft: RemoveDefinitions → ResetPlatform →
      ลบค่านโยบาย Disable* ที่เหลือ → WdEnable → SignatureUpdate -MMPC
   2) จบด้วยการลอง start WinDefend และรายงานสถานะจริง
   3) มีเงื่อนไขหยุดชัด: ถ้ายังไม่ขึ้นให้หยุด ไม่เดินไปติดตั้ง Windows ทับในรอบเดียวกัน
   4) ไฟล์ .cmd เป็น ASCII ล้วน + CRLF + pause (กฎ codepage ของโปรเจ็ก)
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ps1 = fs.readFileSync(path.join(ROOT, 'tools/security/repair-defender-platform.ps1'), 'utf8');
const cmdBuf = fs.readFileSync(path.join(ROOT, 'tools/security/repair-defender-platform.cmd'));

test('เรียกลำดับอัปเดตแพลตฟอร์มครบและเรียงถูก', () => {
  const order = ['-RemoveDefinitions -All', '-ResetPlatform', '-WdEnable', '-SignatureUpdate -MMPC'];
  let last = -1;
  for (const step of order) {
    const at = ps1.indexOf(step);
    assert.ok(at > last, `missing or out of order: ${step}`);
    last = at;
  }
  assert.ok(ps1.includes('^Disable'), 'ต้องลบค่านโยบาย Disable* ที่เหลือ');
  assert.ok(ps1.includes('sc.exe start WinDefend'), 'ต้องลอง start WinDefend ตอนจบ');
  assert.equal(ps1.includes('MitigationOptions'), false);
});

test('มีเงื่อนไขหยุดและไม่ติดตั้ง Windows ทับในสคริปต์เดียวกัน', () => {
  assert.match(ps1, /stop here/i);
  assert.equal(/MediaCreationTool|setup\.exe|\/prepar/i.test(ps1), false);
  assert.match(ps1, /AntivirusEnabled/);
  assert.match(ps1, /RealTimeProtectionEnabled/);
});

test('ไฟล์ .cmd เป็น ASCII ล้วน CRLF และมี pause', () => {
  const cmd = cmdBuf.toString('utf8');
  assert.ok(!/[^\x00-\x7F]/.test(cmd), '.cmd ต้องเป็น ASCII ล้วน (กฎ codepage)');
  assert.ok(cmd.includes('\r\n'), '.cmd ต้องเป็น CRLF');
  assert.match(cmd, /pause/);
  assert.match(cmd, /repair-defender-platform\.ps1/);
});
