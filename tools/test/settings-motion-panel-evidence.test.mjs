// GRAPHICS-MOTION-001 (mission 3) — แผง "ทำไมแสงไม่ขยับ" ต้องรายงานค่าจริงครบ 4 เงื่อนไข
// พร้อม "ที่มา" ของค่า และต้องบอกชัดเมื่อไม่มีอะไรหยุดแสง
// เทสต์ชุดนี้เขียนก่อนแก้แผง (red-first): ค่า visibilityState / hasFocus / threshold /
// ที่มา reduced-motion / verdict "ไม่มีเงื่อนไขใดหยุด" ยังไม่มีในแผงรอบก่อน
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { evaluateRuns } from '../graphics/panel-rules.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PANEL = 'sovereign-frontend/src/components/glass/MotionStatusPanel.tsx';
const ENV_HOOK = 'sovereign-frontend/src/components/glass/useMotionEnvironment.ts';

test('แผงอ่านค่าดิบของสภาพแวดล้อม: matchMedia / visibilityState / hasFocus / fx override', () => {
  assert.ok(fs.existsSync(path.join(ROOT, ENV_HOOK)), `missing ${ENV_HOOK}`);
  const hook = read(ENV_HOOK);
  assert.ok(hook.includes('prefers-reduced-motion: reduce'), 'hook must read the real media query');
  assert.ok(hook.includes('visibilityState'), 'hook must read document.visibilityState');
  assert.ok(hook.includes('hasFocus'), 'hook must read document.hasFocus()');
  assert.ok(hook.includes('data-fx-motion'), 'hook must read the in-app fx override attribute');

  const panel = read(PANEL);
  assert.ok(panel.includes('useMotionEnvironment'), 'panel must use the environment hook');
  assert.ok(panel.includes('visibilityState'), 'panel must display visibilityState');
  assert.ok(panel.includes('hasFocus'), 'panel must display the focus value');
});

test('แถว reduced-motion บอกค่าที่อ่านได้และที่มาของการตัดสิน', () => {
  const panel = read(PANEL);
  assert.ok(panel.includes('matchMedia'), 'reduced row must show the raw matchMedia value');
  assert.ok(/source|ที่มา/.test(panel), 'reduced row must name the source');
  assert.ok(/media query|OS/.test(panel), 'reduced row must say the OS media query decides');
  assert.ok(panel.includes('data-fx-motion'), 'reduced row must mention the in-app override value');
  assert.ok(panel.includes('data-gate-source'), 'panel must expose the source in a machine-readable attribute');
});

test('แถว battery บอกสถานะ hook, ค่าแบต และบอกตรง ๆ เมื่อไม่มี API', () => {
  const panel = read(PANEL);
  assert.ok(panel.includes('batterySaver'), 'battery row must show the hook value');
  assert.ok(panel.includes('charging'), 'battery row must show charging state');
  assert.ok(panel.includes('level'), 'battery row must show the level');
  assert.ok(panel.includes('getBattery'), 'battery row must name the API when it is missing');
});

test('แถว quality บอกค่าและเส้นที่ใช้ตัดสิน พร้อมที่มา (ผู้ใช้เลือก / จำจากการลดเพราะเครื่องช้า)', () => {
  const panel = read(PANEL);
  assert.ok(panel.includes('getPerfAccepted'), 'quality row must read the perf-accepted source');
  assert.ok(/threshold|เส้น/.test(panel), 'quality row must state the threshold');
  assert.ok(panel.includes("=== \"low\""), 'quality row must show the low threshold explicitly');
  assert.ok(panel.includes('data-gate-threshold'), 'threshold must be machine-readable');
});

test('แถว off-screen/hidden แยกค่าซ่อนหน้าและโฟกัส และไม่ทำให้โฟกัสกลายเป็นเงื่อนไขหยุดใหม่', async () => {
  const panel = read(PANEL);
  assert.ok(panel.includes('document.hidden'), 'hidden row must show document.hidden');
  assert.ok(/ไม่หยุด|ไม่ใช่เงื่อนไขหยุด|throttl/i.test(panel), 'focus must be explained as throttling, not a new stop reason');
  const { decideShaderMotion } = await import(
    pathToFileURL(path.join(ROOT, 'sovereign-frontend/src/components/glass/shaderMotion.ts')).href
  );
  const base = { reduced: false, pageHidden: false, onScreen: true, batterySaver: false, quality: 'high' };
  assert.equal(decideShaderMotion({ ...base, focused: false }).animate, true, 'focus alone must not stop the scene');
});

test('ด่านพิสูจน์สดอยู่ใน repo และอ่านค่าจาก runtime จริง (ไม่ hardcode)', () => {
  const toolPath = path.join(ROOT, 'tools/graphics/panel-check.mjs');
  assert.ok(fs.existsSync(toolPath), 'missing tools/graphics/panel-check.mjs');
  const src = fs.readFileSync(toolPath, 'utf8');
  for (const key of ['data-motion-verdict', 'data-gate-source', 'data-gate-threshold', 'data-motion-gate']) {
    assert.ok(src.includes(key), `live check must read ${key}`);
  }
  assert.ok(src.includes('reducedMotion'), 'live check must force reduced motion through Playwright');
  assert.ok(src.includes('matchMedia'), 'live check must compare against the browser media query');
  assert.ok(/playwright-core/.test(src), 'live check must use the existing playwright-core');
  assert.ok(src.includes("from './panel-rules.mjs'"), 'live check must judge with the shared rules module');
  assert.ok(src.includes('--force-reduced'), 'live check must expose the red-path perturbation flag');
  assert.ok(src.includes('FAIL row=') && src.includes('observed=') && src.includes('expected='), 'failures must name row, observed and expected');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts?.['verify:panel'], 'node tools/graphics/panel-check.mjs', 'root script verify:panel must run the live check');
  assert.ok(!/\bchrome\.launch\(\{[^}]*headless:\s*false/.test(src), 'live check must stay headless');
  assert.ok(src.includes('process.exit(report.ok ? 0 : 1)'), 'live check must fail with a non-zero exit');
});

// fixture ที่ "ถูก" ตามค่าจริงของเบราว์เซอร์: รอบปกติไม่Reduce รอบ reduce หยุดเพราะ reduced-motion
function fixture(overrides = {}) {
  const row = (id, value) => ({ id, value, source: `source-${id}`, threshold: `threshold-${id}`, text: `${id} ${value}` });
  return {
    normal: {
      mediaMatches: false,
      verdict: 'clear',
      reasons: 'none',
      summary: 'ไม่มีเงื่อนไขใดหยุดแสง — ควรเคลื่อน (uSpeed=0.28)',
      rows: [row('reduced', 'off'), row('battery', 'off'), row('offscreen', 'off'), row('quality', 'off'), row('hidden', 'off')],
    },
    reduced: {
      mediaMatches: true,
      verdict: 'blocked',
      reasons: 'reduced-motion',
      summary: 'หยุดเพราะ: ระบบตั้ง "ลดการเคลื่อนไหว"',
      rows: [row('reduced', 'on'), row('battery', 'off'), row('offscreen', 'off'), row('quality', 'off'), row('hidden', 'off')],
    },
    ...overrides,
  };
}

test('กติกาสด: fixture ที่ตรงค่าจริงต้องผ่านครบ', () => {
  const result = evaluateRuns(fixture());
  assert.equal(result.ok, true, `valid fixture must pass, got ${JSON.stringify(result.failures)}`);
  assert.equal(result.checks.length, 9, 'every rule must run (no rule may be skipped)');
});

test('กติกาสด: ค่าที่ไม่ตรงต้องแดงและบอก row/observed/expected', () => {
  // จงใจใส่ค่าผิดสองจุด: media ต้อง false แต่ตั้ง true · reasons บอกว่าหยุดแต่ verdict บอก clear
  const bad = fixture({ normal: { ...fixture().normal, mediaMatches: true, verdict: 'clear', reasons: 'reduced-motion' } });
  const result = evaluateRuns(bad);
  assert.equal(result.ok, false, 'mismatched fixture must fail');
  const rows = result.failures.map((f) => f.row);
  for (const expectedRow of ['normal-media', 'verdict-normal']) {
    assert.ok(rows.includes(expectedRow), `failure must name ${expectedRow}, got ${rows.join(',')}`);
  }
  const mediaFail = result.failures.find((f) => f.row === 'normal-media');
  assert.equal(mediaFail.observed, true);
  assert.equal(mediaFail.expected, false);
  assert.ok(mediaFail.message.includes('FAIL row=normal-media'), 'message must name the row');
  assert.ok(mediaFail.message.includes('observed=true') && mediaFail.message.includes('expected=false'), 'message must show observed vs expected');
});

test('กติกาสด: แถวที่ไม่ใช่ reduced เปลี่ยนตาม media = แดง (จับการอ่านค่าผิดที่)', () => {
  const shifted = fixture();
  shifted.reduced.rows = shifted.reduced.rows.map((r) => (r.id === 'battery' ? { ...r, value: 'on' } : r));
  const result = evaluateRuns(shifted);
  assert.equal(result.ok, false);
  assert.deepEqual(result.failures.map((f) => f.row), ['rows-stable']);
  assert.deepEqual(result.failures[0].observed, ['battery']);
});

test('มีคำตัดสินชัดเจนเมื่อไม่มีเงื่อนไขใดทำงาน', () => {
  const panel = read(PANEL);
  assert.ok(panel.includes('data-motion-verdict'), 'panel must expose a verdict attribute');
  assert.ok(/ไม่มีเงื่อนไขใดหยุด/.test(panel), 'panel must say explicitly that no cause is active');
  assert.ok(panel.includes('decision.animate'), 'verdict must follow the shared decision');
});
