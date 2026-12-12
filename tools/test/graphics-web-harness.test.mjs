// GRAPHICS-REPROVE-002 — ด่านกราฟิกโหมดเว็บ (http) ต้องรันซ้ำได้บนเครื่องจริง
// ของเดิมรันได้เฉพาะตัวแพ็ก Electron (app:// + CDP 9247) ซึ่งต้อง rebuild แพ็กทุกครั้ง
// เทสต์นี้คุมสัญญาของโหมดเว็บ:
// 1) สคริปต์กลาง tools/graphics/proof-web.mjs อยู่ใน repo และใช้ตัวตัดสิน proof-matrix ตัวเดียวกัน
// 2) วัด 3 ระดับ × 2 ธีม + กฎ V8/V9/V11/V13/V16 ผ่าน Playwright/CDP ที่มีอยู่ ไม่เพิ่ม dependency
// 3) บังคับ reduced-motion เองทั้งสองทาง (ไม่พึ่ง OS) และอ่านแผง Settings จากค่าจริง
// 4) คืน JSON ตามโครง proof-matrix (checkProof ตัดสินได้) และ exit แดงเมื่อค่าผิด
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { checkProof, expectedState } from '../graphics/proof-matrix.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const HARNESS = path.join(ROOT, 'tools/graphics/proof-web.mjs');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('web harness: ไฟล์อยู่ใน repo และชี้ตัวตัดสิน proof-matrix ตัวเดียวกัน', () => {
  assert.ok(fs.existsSync(HARNESS), 'tools/graphics/proof-web.mjs ต้องอยู่ใน repo');
  const src = read('tools/graphics/proof-web.mjs');
  assert.ok(src.includes("from './proof-matrix.mjs'"), 'ต้องใช้ checkProof/cellVerdicts จาก proof-matrix');
  assert.ok(src.includes('checkProof'), 'ต้องตัดสินด้วย checkProof ตัวเดียวกับด่านแพ็ก');
  assert.ok(src.includes('cellVerdicts'), 'ต้องคำนวณ verdict รายเซลล์ด้วย cellVerdicts ตัวเดียว');
});

test('web harness: ไม่เพิ่ม dependency และใช้ Playwright/CDP ที่มีอยู่', () => {
  const src = read('tools/graphics/proof-web.mjs');
  assert.ok(/playwright-core/.test(src), 'ต้องใช้ playwright-core ที่มีอยู่แล้ว');
  const pkg = JSON.parse(read('package.json'));
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  assert.ok(!Object.keys(deps).some((n) => /playwright|puppeteer/.test(n)), 'root package.json ห้ามมี playwright/puppeteer ใหม่');
});

test('web harness: วัดครบ 3 ระดับ × 2 ธีม และบังคับ media เอง', () => {
  const src = read('tools/graphics/proof-web.mjs');
  for (const level of ['high', 'medium', 'low']) assert.ok(src.includes(level), `ต้องครอบระดับ ${level}`);
  for (const theme of ['dark', 'light']) assert.ok(src.includes(theme), `ต้องครอบธีม ${theme}`);
  assert.ok(src.includes('reducedMotion'), 'ต้องบังคับ prefers-reduced-motion ผ่าน Playwright reducedMotion');
  assert.ok(src.includes('no-preference') && src.includes("'reduce'"), 'ต้องบังคับทั้ง no-preference และ reduce เอง');
  assert.ok(src.includes('data-shader-motion'), 'ต้องอ่านค่าฉาก/แผงจาก data-shader-motion จริง');
  assert.ok(src.includes('[data-motion-gate='), 'ต้องอ่านแถวเหตุผลของแผงจาก data-motion-gate จริง');
});

test('web harness: คืน JSON โครง proof-matrix และมีทางลัดคำสั่งเดียว', () => {
  const src = read('tools/graphics/proof-web.mjs');
  assert.ok(src.includes('graphics-proof-web.json'), 'ค่าเริ่มต้นต้องเขียน JSON ลง docs/evidence');
  assert.ok(/process\.exit\(/.test(src), 'ต้องคืน exit code ตามผลตัดสิน');
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts?.['verify:graphics:web'], 'node tools/graphics/proof-web.mjs');
});

test('matrix โหมดเว็บ: fxMotion null แสงหัวหน้าไม่แสดง แอนิเมชัน none ทุกเซลล์', () => {
  const webHigh = expectedState('high/dark', { appOrigin: false });
  assert.equal(webHigh.fxMotion, null);
  assert.equal(webHigh.headVisible, false);
  assert.equal(webHigh.animationName, 'none');
  const webLight = expectedState('high/light', { appOrigin: false });
  assert.equal(webLight.headVisible, false);
  assert.equal(webLight.animationName, 'none');
  assert.equal(webLight.lightTone, 'rgba(5,122,85,0.14)');
  const appHigh = expectedState('high/dark', { appOrigin: true });
  assert.equal(appHigh.fxMotion, 'on');
  assert.equal(appHigh.headVisible, true);
  assert.equal(appHigh.animationName, 'fx-v10-diag');
});

test('รายงานเว็บจริงใน docs/evidence ผ่าน checkProof และค่าที่เพี้ยนต้องแดงพร้อมชื่อกฎ', () => {
  const report = JSON.parse(read('docs/evidence/graphics-proof-web.json'));
  const ok = checkProof(report);
  assert.equal(ok.ok, true, JSON.stringify(ok.failures));
  assert.equal(report.origin.startsWith('http'), true);
  assert.equal(report.mode, 'web-playwright');
  assert.equal(report.cells.length, 6);
  for (const rule of ['V8', 'V9', 'V11', 'V13', 'V16']) {
    assert.equal(report.rules[rule], 'pass', `${rule} ต้อง pass ในรายงานเว็บ`);
  }
  const cell = (r, key) => r.cells.find((c) => c.key === key);
  const badFx = structuredClone(report);
  cell(badFx, 'high/dark').measured.fxMotion = 'on';
  const badFxResult = checkProof(badFx);
  assert.equal(badFxResult.ok, false);
  assert.ok(badFxResult.failures.some((f) => f.field === 'V9'), JSON.stringify(badFxResult.failures));
  const badAnim = structuredClone(report);
  cell(badAnim, 'medium/dark').measured.headAnimation = 'fx-v10-diag';
  const badAnimResult = checkProof(badAnim);
  assert.equal(badAnimResult.ok, false);
  assert.ok(badAnimResult.failures.some((f) => f.field === 'V13'), JSON.stringify(badAnimResult.failures));
  const badSpeed = structuredClone(report);
  cell(badSpeed, 'high/dark').measured.uSpeed = '0';
  cell(badSpeed, 'high/dark').verdict = { V8: 'pass', V9: 'pass', V11: 'pass', V13: 'pass', V16: 'pass' };
  badSpeed.rules = { V8: 'pass', V9: 'pass', V11: 'pass', V13: 'pass', V16: 'pass' };
  const badSpeedResult = checkProof(badSpeed);
  assert.equal(badSpeedResult.ok, false);
  assert.ok(badSpeedResult.failures.some((f) => f.field === 'uSpeed' || f.field === 'V13'), JSON.stringify(badSpeedResult.failures));
  const badPanel = structuredClone(report);
  badPanel.probes.motionPanel.reduced.state = 'moving';
  const badPanelResult = checkProof(badPanel);
  assert.equal(badPanelResult.ok, false);
  assert.ok(badPanelResult.failures.some((f) => f.field === 'reduced.state'), JSON.stringify(badPanelResult.failures));
});
