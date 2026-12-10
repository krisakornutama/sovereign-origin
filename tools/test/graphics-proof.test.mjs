// GRAPHICS-PROOF-001 — ด่านพิสูจน์กราฟิกรอบจริง (3 ระดับ × 2 ธีม + กฎ V8/V9/V11/V13/V16)
// หมายเหตุ: ตัวเก็บค่าต้องต่อกับแอปที่รันอยู่ (CDP) แต่ "ตัวตัดสิน" ต้องทดสอบได้โดยไม่ต้องเปิดแอป
// เทสต์นี้คุมตัวตัดสิน: รายงานที่ดีต้องผ่าน · ค่าที่เพี้ยนต้องแดงพร้อมชื่อกฎ · ค่าที่บอกว่าผ่านทั้งที่วัดไม่ตรงต้องแดง
// · ต้องบังคับ reduced-motion เอง (ไม่พึ่งสถานะ OS) · ต้องมีหลักฐานว่า rAF เดิน (หน้าต่างไม่ถูกพัก)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { STATES, RULES, PROOF_VERSION, checkProof, cellVerdicts } from '../graphics/proof-matrix.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'tools/graphics/proof.mjs');

// ค่าที่ "ถูกต้อง" ของแต่ละเซลล์ — เขียนด้วยมือจากกฎ V6/V9/V10/V13/V16 (ไม่ดึงจากตัวตัดสิน)
const TABLE = {
  'high/dark': { display: 'block', anim: 'fx-v10-diag', bg: 'linear-gradient(115deg, rgba(255, 255, 255, 0.07) 47%, rgba(var(--lux-gold-rgb), 0.06) 56%)', gradient: true, position: '100% 0px' },
  'high/light': { display: 'block', anim: 'fx-v10-diag', bg: 'linear-gradient(115deg, rgba(5, 122, 85, 0.14) 47%, rgba(180, 83, 9, 0.1) 56%)', gradient: true, position: '112% 0px' },
  'medium/dark': { display: 'block', anim: 'none', bg: 'linear-gradient(115deg, rgba(255, 255, 255, 0.05) 47%, rgba(var(--lux-gold-rgb), 0.045) 56%)', gradient: true, position: '45% 0px' },
  'medium/light': { display: 'none', anim: 'none', bg: 'linear-gradient(115deg, rgba(255, 255, 255, 0.05) 47%)', gradient: true, position: '45% 0px' },
  'low/dark': { display: 'inline', anim: 'none', bg: 'none', gradient: false, position: '0% 0%' },
  'low/light': { display: 'none', anim: 'none', bg: 'none', gradient: false, position: '0% 0%' },
};

function goodCell(key) {
  const [level, theme] = key.split('/');
  const row = TABLE[key];
  const high = level === 'high';
  const moved = high;
  return {
    key,
    level,
    theme,
    measured: {
      graphics: level,
      themeAttr: theme,
      fxMotion: level === 'low' ? null : 'on',
      uState: level === 'low' ? 'stopped' : 'moving',
      uSpeed: level === 'high' ? '0.28' : level === 'medium' ? '0.12' : '0',
      uQuality: level,
      headDisplay: row.display,
      headOpacity: '1',
      headAnimation: row.anim,
      headGradient: row.gradient,
      headBackground: row.bg,
      headPosition: row.position,
      p1: row.position,
      p2: moved ? '126.8% 0px' : row.position,
      moved,
      rafFrames: 48,
      hasMain: true,
      hasSidebar: true,
    },
    verdict: { V8: 'pass', V9: 'pass', V11: 'pass', V13: 'pass', V16: 'pass' },
  };
}

/** รายงานตัวอย่างที่ "ถูกต้อง" — เขียนค่าด้วยมือ ไม่ได้สร้างจากตาราง expectation */
function goodReport(mutate) {
  const report = {
    version: PROOF_VERSION,
    origin: 'app://localhost',
    cdp: 'http://127.0.0.1:9247',
    generatedAt: '2026-12-10T00:00:00.000Z',
    mode: 'forced-motion',
    ui: { systemReducedMotion: true, forcedReducedMotion: 'no-preference', rafFrames: 48, windowVisible: true },
    cells: STATES.map((s) => goodCell(s.key)),
    rules: { V8: 'pass', V9: 'pass', V11: 'pass', V13: 'pass', V16: 'pass' },
    probes: {
      css: { highHead: true, mediumHead: true, lightHigh: true, notFxOnGuard: true, keyframes: true },
      hidden: { attr: '1', paused: true, restored: true },
      offscreen: { page: '/hover-cards/', canvases: 2 },
      reducedMotion: { emulated: true, matchesReduce: true, stopped: true, movedBefore: true, headAnimation: 'none' },
      motionPanel: {
        page: '/settings/',
        lowQualityClicked: true,
        baseline: { state: 'moving', reasons: [], speed: '0.28', summary: 'ไม่หยุด — ฉากกำลังเคลื่อน (uSpeed=0.28)', gates: { reduced: 'off', battery: 'off', offscreen: 'off', quality: 'off', hidden: 'off' } },
        reduced: { state: 'stopped', reasons: ['reduced-motion'], speed: '0.28', summary: 'หยุดเพราะ: ระบบตั้ง "ลดการเคลื่อนไหว"', gates: { reduced: 'on', battery: 'off', offscreen: 'off', quality: 'off', hidden: 'off' } },
        lowQuality: { state: 'stopped', reasons: ['low-quality'], speed: '0.28', summary: 'หยุดเพราะ: ระดับกราฟิกต่ำ', gates: { reduced: 'off', battery: 'off', offscreen: 'off', quality: 'on', hidden: 'off' } },
        offscreen: { state: 'stopped', reasons: ['offscreen'], speed: '0.28', summary: 'หยุดเพราะ: ฉากอยู่นอกจอ', gates: { reduced: 'off', battery: 'off', offscreen: 'on', quality: 'off', hidden: 'off' } },
        restored: { state: 'moving', reasons: [], speed: '0.28', summary: 'ไม่หยุด — ฉากกำลังเคลื่อน', gates: { reduced: 'off', battery: 'off', offscreen: 'off', quality: 'off', hidden: 'off' } },
      },
    },
    badApi: [],
  };
  if (mutate) mutate(report);
  return report;
}

const cellOf = (report, key) => report.cells.find((c) => c.key === key);
const hasFailure = (result, where, field) =>
  result.failures.some((f) => f.where === where && (field ? f.field === field : true));

test('ตารางมี 5 กฎ และ 6 เซลล์ (3 ระดับ × 2 ธีม) ไม่ซ้ำ', () => {
  assert.deepEqual(RULES, ['V8', 'V9', 'V11', 'V13', 'V16']);
  assert.equal(STATES.length, 6);
  assert.equal(new Set(STATES.map((s) => s.key)).size, 6);
  assert.deepEqual(STATES.map((s) => s.key).sort(), ['high/dark', 'high/light', 'low/dark', 'low/light', 'medium/dark', 'medium/light']);
});

test('รายงานที่ถูกต้องผ่านด่าน และทุกเซลล์มี verdict ครบ 5 กฎเป็น pass', () => {
  const report = goodReport();
  const result = checkProof(report);
  assert.deepEqual(result.failures, []);
  assert.equal(result.ok, true);
  for (const cell of report.cells) {
    assert.deepEqual(Object.keys(cellVerdicts(cell, { appOrigin: true, hidden: report.probes.hidden, offscreen: report.probes.offscreen })).sort(), [...RULES].sort());
  }
  assert.deepEqual(result.verdicts['high/dark'], { V8: 'pass', V9: 'pass', V11: 'pass', V13: 'pass', V16: 'pass' });
});

test('เซลล์ที่หายไปต้องแดง ไม่ใช่ผ่านเพราะข้าม', () => {
  const report = goodReport();
  report.cells = report.cells.filter((c) => c.key !== 'low/light');
  const result = checkProof(report);
  assert.equal(result.ok, false);
  assert.ok(hasFailure(result, 'low/light', 'cell'), JSON.stringify(result.failures));
});

test('ค่าที่วัดได้เพี้ยนต้องแดงพร้อมชื่อกฎ: V13 (แอนิเมชัน/ระดับ), V9 (fx), V16 (โทนสว่าง)', () => {
  const anim = checkProof(goodReport((r) => { cellOf(r, 'medium/dark').measured.headAnimation = 'fx-v10-diag'; }));
  assert.ok(hasFailure(anim, 'medium/dark', 'V13'), JSON.stringify(anim.failures));

  const fx = checkProof(goodReport((r) => { cellOf(r, 'low/dark').measured.fxMotion = 'on'; }));
  assert.ok(hasFailure(fx, 'low/dark', 'V9'), JSON.stringify(fx.failures));

  const tone = checkProof(goodReport((r) => { cellOf(r, 'high/light').measured.headBackground = 'linear-gradient(115deg, rgba(255, 255, 255, 0.06) 47%)'; }));
  assert.ok(hasFailure(tone, 'high/light', 'V16'), JSON.stringify(tone.failures));

  const staticMoved = checkProof(goodReport((r) => { cellOf(r, 'medium/dark').measured.moved = true; }));
  assert.ok(hasFailure(staticMoved, 'medium/dark', 'V13'), JSON.stringify(staticMoved.failures));
});

test('กฎส่วนกลาง: V8 (ซ่อนหน้าต่าง) และ V11 (ฉากนอกจอ) ต้องแดงทุกเซลล์เมื่อโพรบพัง', () => {
  const v8 = checkProof(goodReport((r) => { r.probes.hidden.paused = false; }));
  assert.ok(hasFailure(v8, 'high/dark', 'V8'), JSON.stringify(v8.failures));
  assert.equal(v8.verdicts['low/light'].V8, 'fail');

  const v11 = checkProof(goodReport((r) => { r.probes.offscreen.canvases = 0; }));
  assert.ok(hasFailure(v11, 'low/dark', 'V11'), JSON.stringify(v11.failures));
});

test('รายงานที่ "บอกว่าผ่าน" ทั้งที่วัดไม่ตรง ต้องแดงที่ verdict (จับการโกหกของรายงาน)', () => {
  const result = checkProof(goodReport((r) => {
    const cell = cellOf(r, 'high/light');
    cell.measured.headBackground = 'linear-gradient(115deg, rgba(255, 255, 255, 0.06) 47%)';
    cell.verdict.V16 = 'pass';
  }));
  assert.equal(result.ok, false);
  assert.ok(hasFailure(result, 'high/light', 'verdict.V16'), JSON.stringify(result.failures));
});

test('ต้องบังคับ reduced-motion เอง และต้องมีหลักฐานว่า rAF เดิน', () => {
  const noForce = checkProof(goodReport((r) => { r.ui.forcedReducedMotion = null; }));
  assert.ok(hasFailure(noForce, 'ui', 'forcedReducedMotion'), JSON.stringify(noForce.failures));

  const noRaf = checkProof(goodReport((r) => { r.ui.rafFrames = 0; }));
  assert.ok(hasFailure(noRaf, 'ui', 'rafFrames'), JSON.stringify(noRaf.failures));

  const noControl = checkProof(goodReport((r) => { r.probes.reducedMotion.emulated = false; }));
  assert.ok(hasFailure(noControl, 'probes.reducedMotion', 'emulated'), JSON.stringify(noControl.failures));

  const cellPaused = checkProof(goodReport((r) => { cellOf(r, 'high/dark').measured.rafFrames = 0; }));
  assert.ok(hasFailure(cellPaused, 'high/dark', 'rafFrames'), JSON.stringify(cellPaused.failures));
});

test('แผงเหตุผลต้องตรงกับเงื่อนไขจริง: บังคับ reduced/ต่ำ/นอกจอ แล้วยังบอกว่าเคลื่อน = แดง', () => {
  const reducedMoving = checkProof(goodReport((r) => { r.probes.motionPanel.reduced.state = 'moving'; }));
  assert.ok(reducedMoving.failures.some((f) => f.field === 'reduced.state'), JSON.stringify(reducedMoving.failures));

  const offscreenMoving = checkProof(goodReport((r) => {
    r.probes.motionPanel.offscreen.state = 'moving';
    r.probes.motionPanel.offscreen.reasons = [];
  }));
  assert.ok(offscreenMoving.failures.some((f) => f.field === 'offscreen.state'), JSON.stringify(offscreenMoving.failures));

  const wrongReason = checkProof(goodReport((r) => { r.probes.motionPanel.lowQuality.reasons = ['reduced-motion']; }));
  assert.ok(wrongReason.failures.some((f) => f.field === 'lowQuality.reasons'), JSON.stringify(wrongReason.failures));

  const batterySkipped = checkProof(goodReport((r) => {
    r.probes.motionPanel.baseline.gates.battery = 'on';
    r.probes.motionPanel.baseline.state = 'stopped';
  }));
  assert.equal(batterySkipped.ok, true, JSON.stringify(batterySkipped.failures));
  assert.ok(batterySkipped.skipped.some((s) => /motionPanel/.test(s)), JSON.stringify(batterySkipped.skipped));
});

test('รายงานผ่านการเขียน/อ่าน JSON แล้วยังตัดสินเหมือนเดิม', () => {
  const roundTrip = JSON.parse(JSON.stringify(goodReport()));
  assert.equal(checkProof(roundTrip).ok, true);
});

test('CLI: --help คืน exit 0 และ --check ตัดสินรายงานที่บันทึกไว้ได้ (ดี=0, เพี้ยน=1 พร้อมชื่อกฎ)', () => {
  const help = spawnSync(process.execPath, [CLI, '--help'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.match(help.stdout, /graphics-proof|ด่านพิสูจน์/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'graphics-proof-'));
  const goodFile = path.join(dir, 'good.json');
  const badFile = path.join(dir, 'bad.json');
  fs.writeFileSync(goodFile, JSON.stringify(goodReport()));
  fs.writeFileSync(badFile, JSON.stringify(goodReport((r) => { cellOf(r, 'medium/dark').measured.headAnimation = 'fx-v10-diag'; })));

  const good = spawnSync(process.execPath, [CLI, `--check=${goodFile}`], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(good.status, 0, good.stderr || good.stdout);
  assert.match(good.stdout, /ok/i);

  const bad = spawnSync(process.execPath, [CLI, `--check=${badFile}`], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 1, bad.stderr || bad.stdout);
  assert.match(bad.stdout, /medium\/dark/);
  assert.match(bad.stdout, /V13/);

  const missing = spawnSync(process.execPath, [CLI, `--check=${path.join(dir, 'nope.json')}`], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(missing.status, 2, missing.stderr || missing.stdout);

  fs.rmSync(dir, { recursive: true, force: true });
});
