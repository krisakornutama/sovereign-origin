// GRAPHICS-MOTION-001 — แผง "ทำไมแสงไม่ขยับ" ในหน้า Settings
// กติกา: แผงต้องตัดสินด้วยสูตรเดียวกับ ShaderGradientBackdrop (ไม่คำนวณซ้ำคนละสูตร)
// และต้องบอกเหตุผลจริงทุกข้อ: reduced-motion / ประหยัดแบต / อยู่นอกจอ / ระดับต่ำ (+ หน้าต่างถูกซ่อน V8)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const { decideShaderMotion, shaderMotionReasons, MOTION_REASON_ORDER } = await import(
  pathToFileURL(path.join(ROOT, 'sovereign-frontend/src/components/glass/shaderMotion.ts')).href
);

const base = { reduced: false, pageHidden: false, onScreen: true, batterySaver: false, quality: 'high' };
const decide = (patch) => decideShaderMotion({ ...base, ...patch });

test('ไม่มีเงื่อนไขใดทำงาน = เคลื่อน พร้อม speed ของระดับสูง', () => {
  const d = decide({});
  assert.equal(d.animate, true);
  assert.deepEqual(d.reasons, []);
  assert.equal(d.speed, 0.28);
});

test('ปานกลางยังเคลื่อน แต่ช้าลง (uSpeed 0.12) — ค่าเดียวกับ backdrop', () => {
  const d = decide({ quality: 'medium' });
  assert.equal(d.animate, true);
  assert.equal(d.speed, 0.12);
});

test('แต่ละเงื่อนไขเดี่ยว ๆ ต้องหยุดและบอกเหตุผลถูกข้อ', () => {
  const cases = [
    [{ reduced: true }, 'reduced-motion'],
    [{ batterySaver: true }, 'power-saver'],
    [{ onScreen: false }, 'offscreen'],
    [{ quality: 'low' }, 'low-quality'],
    [{ pageHidden: true }, 'page-hidden'],
  ];
  for (const [patch, reason] of cases) {
    const d = decide(patch);
    assert.equal(d.animate, false, `ต้องหยุดเมื่อ ${reason}`);
    assert.deepEqual(d.reasons, [reason], `เหตุผลต้องมีแค่ ${reason}`);
    assert.equal(d.speed, 0, `หยุดเพราะ ${reason} แล้ว uSpeed ของฉากต้องเป็น 0`);
  }
});

test('หลายเงื่อนไขทำงานพร้อมกันต้องรายงานครบและเรียงตามลำดับคงที่', () => {
  const d = decide({ reduced: true, batterySaver: true, onScreen: false, quality: 'low' });
  assert.deepEqual(d.reasons, ['reduced-motion', 'power-saver', 'offscreen', 'low-quality']);
  assert.deepEqual(MOTION_REASON_ORDER, ['reduced-motion', 'power-saver', 'offscreen', 'low-quality', 'page-hidden']);
});

test('shaderMotionReasons ตรงกับ decideShaderMotion ทุกกรณี', () => {
  for (const patch of [{}, { reduced: true }, { onScreen: false, quality: 'low' }, { pageHidden: true, batterySaver: true }]) {
    const inputs = { ...base, ...patch };
    assert.deepEqual(shaderMotionReasons(inputs), decideShaderMotion(inputs).reasons);
  }
});

test('ShaderGradientBackdrop ใช้ตัวตัดสินตัวเดียวกับแผง (ไม่มีสูตรซ้ำในไฟล์)', () => {
  const backdrop = read('sovereign-frontend/src/components/glass/ShaderGradientBackdrop.tsx');
  assert.ok(backdrop.includes('decideShaderMotion'), 'backdrop must call decideShaderMotion');
  assert.ok(backdrop.includes('useShaderMotionGates'), 'backdrop must read gates from the shared hook');
  assert.ok(!/const animate\s*=\s*!reduced/.test(backdrop), 'backdrop must not keep its own boolean formula');
  assert.ok(backdrop.includes('data-shader-motion={animate ?'), 'backdrop must expose the same state for comparison');
  assert.ok(!/quality === 'medium' \? 0\.12/.test(backdrop), 'backdrop must not compute speed itself');
});

test('แผงใน Settings อ่านค่าจาก hook จริงและประกาศสถานะให้ตรวจได้', () => {
  const panel = read('sovereign-frontend/src/components/glass/MotionStatusPanel.tsx');
  assert.ok(panel.includes('decideShaderMotion'), 'panel must use the shared decision');
  assert.ok(panel.includes('useShaderMotionGates'), 'panel must read the same gates hook');
  assert.ok(panel.includes('useOnScreen'), 'panel must read its own on-screen value from the shared hook');
  assert.ok(panel.includes('useBatteryState'), 'panel must show raw battery values');
  assert.ok(panel.includes('data-shader-motion='), 'panel must expose data-shader-motion for the proof gate');
  assert.ok(
    panel.includes('data-shader-motion={decision.animate ?') && panel.includes('data-shader-motion-reasons={decision.reasons'),
    'panel state must bind to the shared decision (not a hardcoded label)',
  );
  assert.ok(!/data-shader-motion="(moving|stopped)"/.test(panel), 'panel must not hardcode a motion state');
  assert.ok(panel.includes('data-shader-motion-reasons='), 'panel must expose the reasons');
  assert.ok(panel.includes('data-motion-gate='), 'each condition row must be machine-readable');
  assert.ok(!/const animate\s*=\s*!/.test(panel), 'panel must not invent its own boolean formula');
  for (const reason of ['reduced-motion', 'power-saver', 'offscreen', 'low-quality', 'page-hidden']) {
    assert.ok(panel.includes(reason), `panel must explain reason ${reason}`);
  }
});

test('Settings ใช้ GraphicsPanel และทุกไฟล์ยังอยู่ใต้เพดานบรรทัด', () => {
  const settings = read('sovereign-frontend/src/pages/settings.tsx');
  assert.ok(settings.includes('GraphicsPanel'), 'settings must use the extracted GraphicsPanel');
  assert.ok(settings.includes('MotionStatusPanel'), 'settings must render the motion panel (page → glass is allowed)');
  assert.ok(!settings.includes("settings.graphics.hintLow"), 'graphics block must leave settings.tsx');
  const lines = (rel) => read(rel).split('\n').length;
  assert.ok(lines('sovereign-frontend/src/pages/settings.tsx') < 800, 'settings.tsx must stay under 800 lines');
  for (const rel of ['sovereign-frontend/src/components/settings/GraphicsPanel.tsx', 'sovereign-frontend/src/components/glass/MotionStatusPanel.tsx']) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing ${rel}`);
    assert.ok(lines(rel) < 400, `${rel} must stay under 400 lines`);
  }
  const gpanel = read('sovereign-frontend/src/components/settings/GraphicsPanel.tsx');
  for (const keep of ['settings.graphics.title', 'settings.graphics.hintLow', 'data-fps-meter', 'data-perf-accepted']) {
    assert.ok(gpanel.includes(keep), `GraphicsPanel must keep existing behavior: ${keep}`);
  }
});
