// GRAPHICS-VERIFY-001 — คำสั่งทางการแบบ opt-in: npm run verify:graphics
// ด่านกราฟิกต้องเปิด GUI + DB + บัญชีทดสอบ จึงไม่ยัดเข้า npm run verify หลัก
// (จะช้าและเปราะสำหรับงาน backend ล้วน) แต่ต้องมีทางลัดทางการที่จำง่าย ไม่ต้องจำคำสั่งยาว
// เทสต์นี้คุม: (1) verify:graphics ชี้ตรงตัวรัน run-proof.mjs
// (2) verify และ verify:full เดิมคงอยู่เป๊ะ (opt-in แยก ไม่ปนเกตหลัก)
// (3) tools/verify.mjs ไม่รู้จักกราฟิกเลย (ไม่มี graphics/run-proof ปนในเกตหลัก)
// (4) งานนี้ไม่เพิ่ม dependency ใหม่ใน root package.json
// (5) ข้อความใช้ของตัวรันบอกทางลัด verify:graphics และวิธีส่งตัวเลือกด้วย --
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const pkg = JSON.parse(read('package.json'));
const scripts = pkg.scripts || {};

test('verify:graphics เป็นสคริปต์ทางการชี้ตรงตัวรันด่านกราฟิก', () => {
  assert.equal(scripts['verify:graphics'], 'node tools/graphics/run-proof.mjs');
});

test('เกตหลักคงเดิมเป๊ะ: verify และ verify:full ไม่เปลี่ยนและไม่ดูดกราฟิกเข้าไป', () => {
  assert.equal(scripts.verify, 'node tools/verify.mjs');
  assert.equal(scripts['verify:full'], 'node tools/verify.mjs --e2e');
  const verifySrc = read('tools/verify.mjs');
  assert.ok(!/run-proof|tools\/graphics/.test(verifySrc), 'tools/verify.mjs ห้ามรู้จักด่านกราฟิก (opt-in แยกต่างหาก)');
});

test('ไม่เพิ่ม dependency ใหม่ใน root package.json', () => {
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  for (const name of Object.keys(deps)) {
    assert.ok(!/playwright|puppeteer|electron-builder/.test(name), `dependency ใหม่ไม่ได้รับอนุญาตในงานนี้: ${name}`);
  }
});

test('ข้อความใช้ของตัวรันบอกทางลัด verify:graphics และวิธีส่งตัวเลือกต่อ', () => {
  const src = read('tools/graphics/run-proof.mjs');
  assert.match(src, /npm run verify:graphics/, 'หัวไฟล์/USAGE ต้องบอกคำสั่งทางการ');
  assert.match(src, /verify:graphics -- --keep-app/, 'ต้องบอกวิธีส่งตัวเลือกต่อด้วย --');
});
