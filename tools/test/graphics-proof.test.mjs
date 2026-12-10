// GRAPHICS-PROOF-001 — ด่านพิสูจน์กราฟิกรอบจริง (3 ระดับ × 2 ธีม + กฎ V8/V9/V11/V13/V16)
// หมายเหตุ: ตัวเก็บค่าต้องต่อกับแอปที่รันอยู่ (CDP) แต่ "ตัวตัดสิน" ต้องทดสอบได้โดยไม่ต้องเปิดแอป
// เทสต์นี้คุมตัวตัดสิน: รายงานที่ดีต้องผ่าน · ค่าที่เพี้ยนต้องแดงพร้อมบอกจุด · reduced-motion ต้องข้ามการวัดการเคลื่อน
// ไม่ใช่ปล่อยผ่านเงียบ ๆ · และ CLI --check ต้องคืน exit 1 เมื่อรายงานไม่ตรง
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { STATES, PROOF_VERSION, checkProof } from '../graphics/proof-matrix.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'tools/graphics/proof.mjs');

/** รายงานตัวอย่างที่ "ถูกต้อง" — เขียนค่าด้วยมือ ไม่ได้สร้างจากตาราง expectation */
function goodReport(mutate) {
  const table = {
    'high/dark': { display: 'block', animationName: 'fx-v10-diag', bg: 'linear-gradient(115deg, rgba(255, 255, 255, 0.07) 47%, rgba(var(--lux-gold-rgb), 0.06) 56%)', hasGradient: true, position: '100% 0px', moved: true },
    'high/light': { display: 'block', animationName: 'fx-v10-diag', bg: 'linear-gradient(115deg, rgba(5, 122, 85, 0.14) 47%, rgba(180, 83, 9, 0.1) 56%)', hasGradient: true, position: '112% 0px', moved: true },
    'medium/dark': { display: 'block', animationName: 'none', bg: 'linear-gradient(115deg, rgba(255, 255, 255, 0.05) 47%, rgba(var(--lux-gold-rgb), 0.045) 56%)', hasGradient: true, position: '45% 0px', moved: false },
    'medium/light': { display: 'none', animationName: 'none', bg: 'linear-gradient(115deg, rgba(255, 255, 255, 0.05) 47%)', hasGradient: true, position: '45% 0px', moved: false },
    'low/dark': { display: 'inline', animationName: 'none', bg: 'none', hasGradient: false, position: '0% 0%', moved: false },
    'low/light': { display: 'none', animationName: 'none', bg: 'none', hasGradient: false, position: '0% 0%', moved: false },
  };
  const states = {};
  for (const st of STATES) {
    const row = table[st.key];
    states[st.key] = {
      level: st.level,
      theme: st.theme,
      graphics: st.level,
      themeAttr: st.theme,
      fxMotion: st.level === 'low' ? null : 'on',
      headBefore: {
        display: row.display,
        opacity: '1',
        animationName: row.animationName,
        backgroundImage: row.bg,
        hasGradient: row.hasGradient,
        backgroundPosition: row.position,
      },
      motion: { p1: row.position, p2: row.moved ? '126.8% 0px' : row.position, moved: row.moved },
      hasMain: true,
      hasSidebar: true,
    };
  }
  const report = {
    version: PROOF_VERSION,
    origin: 'app://localhost',
    cdp: 'http://127.0.0.1:9247',
    reducedMotion: false,
    generatedAt: '2026-12-10T00:00:00.000Z',
    states,
    probes: {
      css: { highHead: true, mediumHead: true, lightHigh: true, notFxOnGuard: true, keyframes: true },
      hidden: { attr: '1', paused: true, restored: true },
      offscreen: { page: '/hover-cards/', canvases: 2 },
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

test('ตารางมีครบ 3 ระดับ × 2 ธีม = 6 สถานะ ไม่ซ้ำ', () => {
  assert.equal(STATES.length, 6);
  assert.equal(new Set(STATES.map((s) => s.key)).size, 6);
  assert.deepEqual(STATES.map((s) => s.key).sort(), ['high/dark', 'high/light', 'low/dark', 'low/light', 'medium/dark', 'medium/light']);
});

test('รายงานที่ถูกต้องผ่านด่าน (ok=true, ไม่มี failure)', () => {
  const result = checkProof(goodReport());
  assert.deepEqual(result.failures, []);
  assert.equal(result.ok, true);
});

test('ค่าที่เพี้ยนต้องแดงและชี้จุด: ปานกลางมีแอนิเมชัน, ต่ำมีแสง, สว่าง+ปานกลางเห็นแสง', () => {
  const a = checkProof(goodReport((r) => { r.states['medium/dark'].headBefore.animationName = 'fx-v10-diag'; }));
  assert.equal(a.ok, false);
  assert.ok(a.failures.some((f) => f.where === 'medium/dark' && f.field === 'animationName'), JSON.stringify(a.failures));

  const b = checkProof(goodReport((r) => { r.states['low/dark'].headBefore.hasGradient = true; }));
  assert.ok(b.failures.some((f) => f.where === 'low/dark' && f.field === 'hasGradient'), JSON.stringify(b.failures));

  const c = checkProof(goodReport((r) => { r.states['medium/light'].headBefore.display = 'block'; }));
  assert.ok(c.failures.some((f) => f.where === 'medium/light' && f.field === 'headVisible'), JSON.stringify(c.failures));
});

test('แสงธีมสว่างระดับสูงต้องเป็นโทนที่มองเห็น (rgba(5, 122, 85, 0.14))', () => {
  const bad = checkProof(goodReport((r) => {
    r.states['high/light'].headBefore.backgroundImage = 'linear-gradient(115deg, rgba(255, 255, 255, 0.06) 47%)';
  }));
  assert.ok(bad.failures.some((f) => f.where === 'high/light' && f.field === 'lightTone'), JSON.stringify(bad.failures));
});

test('สถานะที่หายไปต้องแดง (ไม่ใช่ผ่านเพราะข้าม)', () => {
  const bad = checkProof(goodReport((r) => { delete r.states['low/light']; }));
  assert.ok(bad.failures.some((f) => f.where === 'low/light' && f.field === 'state'), JSON.stringify(bad.failures));
  assert.equal(bad.ok, false);
});

test('กฎ V8/V9/V11 และ CSS ที่ถูกแพ็กต้องถูกตรวจ', () => {
  const a = checkProof(goodReport((r) => { r.probes.hidden.paused = false; }));
  assert.ok(a.failures.some((f) => f.where === 'probes.hidden' && f.field === 'paused'), JSON.stringify(a.failures));

  const b = checkProof(goodReport((r) => { r.probes.css.notFxOnGuard = false; }));
  assert.ok(b.failures.some((f) => f.where === 'probes.css' && f.field === 'notFxOnGuard'), JSON.stringify(b.failures));

  const c = checkProof(goodReport((r) => { r.states['high/dark'].fxMotion = null; }));
  assert.ok(c.failures.some((f) => f.where === 'high/dark' && f.field === 'fxMotion'), JSON.stringify(c.failures));

  const d = checkProof(goodReport((r) => { r.probes.offscreen.canvases = 0; }));
  assert.ok(d.failures.some((f) => f.where === 'probes.offscreen' && f.field === 'canvases'), JSON.stringify(d.failures));

  const e = checkProof(goodReport((r) => { r.badApi = [{ url: 'app://localhost/api/x', status: 500 }]; }));
  assert.ok(e.failures.some((f) => f.where === 'api' && f.field === 'badApi'), JSON.stringify(e.failures));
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

  const movingWithGate = checkProof(goodReport((r) => { r.probes.motionPanel.baseline.state = 'stopped'; }));
  assert.ok(movingWithGate.failures.some((f) => f.field === 'baseline.state'), JSON.stringify(movingWithGate.failures));

  const batterySkipped = checkProof(goodReport((r) => {
    r.probes.motionPanel.baseline.gates.battery = 'on';
    r.probes.motionPanel.baseline.state = 'stopped';
  }));
  assert.equal(batterySkipped.ok, true, JSON.stringify(batterySkipped.failures));
  assert.ok(batterySkipped.skipped.some((s) => /motionPanel/.test(s)), JSON.stringify(batterySkipped.skipped));
});

test('reduced-motion: ข้ามการวัดการเคลื่อนอย่างเปิดเผย แต่ยังตรวจค่าอื่นครบ', () => {
  const ok = checkProof(goodReport((r) => {
    r.reducedMotion = true;
    r.states['high/dark'].motion = { p1: '100% 0px', p2: '100% 0px', moved: false, skipped: 'prefers-reduced-motion' };
  }));
  assert.deepEqual(ok.failures, []);
  assert.ok(ok.skipped.some((s) => /reduced-motion/.test(s)), JSON.stringify(ok.skipped));

  const stillBad = checkProof(goodReport((r) => {
    r.reducedMotion = true;
    r.states['high/dark'].motion.skipped = 'prefers-reduced-motion';
    r.states['high/dark'].headBefore.animationName = 'none';
  }));
  assert.ok(stillBad.failures.some((f) => f.field === 'animationName'), JSON.stringify(stillBad.failures));
});

test('รายงานผ่านการเขียน/อ่าน JSON แล้วยังตัดสินเหมือนเดิม', () => {
  const roundTrip = JSON.parse(JSON.stringify(goodReport()));
  assert.equal(checkProof(roundTrip).ok, true);
});

test('CLI: --help คืน exit 0 และ --check ตัดสินรายงานที่บันทึกไว้ได้ (ดี=0, เพี้ยน=1)', () => {
  const help = spawnSync(process.execPath, [CLI, '--help'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.match(help.stdout, /graphics-proof|ด่านพิสูจน์/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'graphics-proof-'));
  const goodFile = path.join(dir, 'good.json');
  const badFile = path.join(dir, 'bad.json');
  fs.writeFileSync(goodFile, JSON.stringify(goodReport()));
  fs.writeFileSync(badFile, JSON.stringify(goodReport((r) => { r.states['low/dark'].headBefore.hasGradient = true; })));

  const good = spawnSync(process.execPath, [CLI, `--check=${goodFile}`], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(good.status, 0, good.stderr || good.stdout);
  assert.match(good.stdout, /ok/i);

  const bad = spawnSync(process.execPath, [CLI, `--check=${badFile}`], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(bad.status, 1, bad.stderr || bad.stdout);
  assert.match(bad.stdout, /low\/dark/);

  fs.rmSync(dir, { recursive: true, force: true });
});
