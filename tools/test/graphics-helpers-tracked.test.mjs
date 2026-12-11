// GRAPHICS-HELPERS-001 — ตัวช่วยสร้าง/ล้างบัญชีทดสอบและโชว์หน้าต่างต้องอยู่ใน git
// เดิมตัวช่วยอยู่ใน .freebuff/ (gitignore) ซึ่งหายไปบน clone ใหม่หรือเครื่องอื่น
// ทำให้ "ด่านคำสั่งเดียว" พังทันทีทั้งที่โค้ดด่านอยู่ใน git ครบ
// เทสต์นี้คุม: (1) ตัวช่วยทั้งสามไฟล์มีจริงใต้ tools/graphics/
// (2) ตัวช่วยไม่ hardcode พาธเครื่อง (E:/My work/...) (3) ตัวรันไม่พึ่ง .freebuff/
// เป็นที่เก็บซอร์ส (ไฟล์เซสชันตอนรันจริงยังอยู่ .freebuff/ ได้ เพราะมีข้อมูลลับ)
// (4) ไฟล์ลับตอนรัน (proof-session.json / proof-app-origin.json) ถูก gitignore
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const GRAPHICS = path.join(ROOT, 'tools', 'graphics');

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('ตัวช่วยบัญชีทดสอบอยู่ใน tools/graphics/ และไม่ hardcode พาธเครื่อง', () => {
  const account = path.join(GRAPHICS, 'proof-account.mjs');
  const cleanup = path.join(GRAPHICS, 'proof-cleanup.mjs');
  assert.ok(fs.existsSync(account), 'ไม่มี tools/graphics/proof-account.mjs');
  assert.ok(fs.existsSync(cleanup), 'ไม่มี tools/graphics/proof-cleanup.mjs');
  for (const file of [account, cleanup]) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!/E:\/My work|E:\\\\My work/.test(src), `${path.basename(file)} hardcode พาธเครื่อง`);
    assert.match(src, /import\.meta\.dirname/, `${path.basename(file)} ต้องหา ROOT จากตำแหน่งไฟล์ตัวเอง`);
    assert.match(src, /PrismaClient/, `${path.basename(file)} ต้องใช้ PrismaClient จาก core-api`);
  }
  assert.match(read('tools/graphics/proof-account.mjs'), /proofapp_/);
  assert.match(read('tools/graphics/proof-cleanup.mjs'), /proofapp_/);
});

test('สคริปต์โชว์หน้าต่างเป็นไฟล์ track ใน tools/graphics/ และเรียก ShowWindow', () => {
  const show = path.join(GRAPHICS, 'show-proof-window.ps1');
  assert.ok(fs.existsSync(show), 'ไม่มี tools/graphics/show-proof-window.ps1');
  const src = fs.readFileSync(show, 'utf8');
  assert.match(src, /ShowWindow/);
  assert.match(src, /Sovereign OS/);
});

test('ตัวรัน (run-proof.mjs) อ้างตัวช่วยใต้ tools/graphics/ ไม่ใช่อ้างซอร์สใน .freebuff/', () => {
  const src = read('tools/graphics/run-proof.mjs');
  assert.ok(!src.includes(".freebuff', 'proof-account.mjs'"), 'run-proof ยังอ้าง .freebuff/proof-account.mjs');
  assert.ok(!src.includes(".freebuff', 'v6-cleanup.mjs'"), 'run-proof ยังอ้าง .freebuff/v6-cleanup.mjs');
  assert.match(src, /proof-account\.mjs/);
  assert.match(src, /proof-cleanup\.mjs/);
  assert.match(src, /show-proof-window\.ps1/);
});

test('ไฟล์ลับตอนรันจริงถูก gitignore (เซสชันมีรหัสผ่านบัญชีทดสอบ)', () => {
  for (const rel of ['.freebuff/proof-session.json', 'sovereign-os/core-api/proof-app-origin.json']) {
    const r = spawnSync('git', ['check-ignore', '-q', rel], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(r.status, 0, `${rel} ไม่ถูก gitignore — เสี่ยง commit รหัสผ่าน/token`);
  }
});
