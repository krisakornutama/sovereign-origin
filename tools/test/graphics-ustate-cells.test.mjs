// GRAPHICS-USTATE-001 — uState/uSpeed ต้องเป็นค่าฉากจริงครบทั้ง 6 เซลล์ (3 ระดับ × 2 ธีม)
// เดิมรายงานทุกเซลล์มี uState=null, uSpeed=null เพราะธาตุ [data-shader-motion] ที่อ่านค่าอยู่
// เฉพาะแผงในหน้า Settings แต่ด่านวัดหน้า dashboard — verdict จึงพึ่งแอนิเมชันหัวหน้าแทนค่าฉากจริง
// เทสต์นี้คุม: (1) เซลล์ใด null/หาย/ค่าผิดจากที่คาดต้องแดงที่ชื่อเซลล์นั้น
// (2) ตัวตัดสินบังคับค่าตามระดับ: high=moving/0.28, medium=moving/0.12, low=stopped/0
// (3) ตัวเก็บค่าต้องอ่านแผง Settings รายเซลล์จริง ไม่ใช่ค่าตายตัวในโค้ดตัวเก็บค่า
// (4) backdrop ที่อยู่หลังฉากจริงต้องเปิดเผยความเร็วฉาก (data-shader-motion-speed)
//     ให้ตัววัดหน้าใดก็อ่านค่าเดียวกันได้โดยไม่ต้องเดา
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { STATES, checkProof } from '../graphics/proof-matrix.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('ตัวตัดสินบังคับ uState/uSpeed รายเซลล์: null หาย หรือค่าผิดจากระดับต้องแดงทุกเซลล์', () => {
  const expected = {
    'high/dark': ['moving', '0.28'],
    'high/light': ['moving', '0.28'],
    'medium/dark': ['moving', '0.12'],
    'medium/light': ['moving', '0.12'],
    'low/dark': ['stopped', '0'],
    'low/light': ['stopped', '0'],
  };
  for (const st of STATES) {
    const [wantState, wantSpeed] = expected[st.key];
    const base = makeReport();
    // เซลล์นี้ถูกต้องเป๊ะ — ห้ามมีจุดแดง
    assert.deepEqual(sceneFailures(checkProof(cellReport(base, st.key))), [], `${st.key} ค่าถูกต้องต้องผ่าน`);

    for (const field of ['uState', 'uSpeed']) {
      const nulled = checkProof(cellReport(base, st.key, (m) => { m[field] = null; }));
      assert.ok(
        nulled.failures.some((f) => f.where === st.key && f.field === field),
        `${st.key}.${field}=null ต้องแดงที่เซลล์นี้ ได้: ${JSON.stringify(nulled.failures)}`,
      );
      const deleted = checkProof(cellReport(base, st.key, (m) => { delete m[field]; }));
      assert.ok(
        deleted.failures.some((f) => f.where === st.key && f.field === field),
        `${st.key}.${field} หายไปต้องแดง ได้: ${JSON.stringify(deleted.failures)}`,
      );
    }
    const wrongState = checkProof(cellReport(base, st.key, (m) => { m.uState = wantState === 'moving' ? 'stopped' : 'moving'; }));
    assert.ok(wrongState.failures.some((f) => f.where === st.key && f.field === 'uState'), `${st.key} uState สลับค่าต้องแดง`);
    const wrongSpeed = checkProof(cellReport(base, st.key, (m) => { m.uSpeed = wantSpeed === '0.28' ? '0.12' : '0.28'; }));
    assert.ok(wrongSpeed.failures.some((f) => f.where === st.key && f.field === 'uSpeed'), `${st.key} uSpeed ผิดค่าต้องแดง`);
  }
});

test('ตัวเก็บค่าต้องอ่านแผง Settings รายเซลล์จริง (ห้ามค่าตายตัว ไม่ใช่ null บน dashboard)', () => {
  const src = read('tools/graphics/proof.mjs');
  // ต้องมีขั้นอ่านแผงรายเซลล์: ตั้งระดับ/ธีม -> เข้า Settings -> เลื่อนแผงเข้าจอ -> อ่านค่า
  assert.match(src, /readScenePanelCells|sceneCells/, 'proof.mjs ต้องเก็บค่าฉากรายเซลล์จากแผง Settings');
  assert.match(src, /data-shader-motion/, 'ต้องอ่านจากธาตุแผงจริง [data-shader-motion]');
  assert.match(src, /\/settings\//, 'ต้องเข้าหน้า Settings เพื่ออ่านแผงรายเซลล์');
});

test('backdrop เปิดเผยความเร็วฉากจริง data-shader-motion-speed ทุกสถานะ', () => {
  const src = read('sovereign-frontend/src/components/glass/ShaderGradientBackdrop.tsx');
  assert.match(src, /data-shader-motion-speed/, 'backdrop ต้องใส่ data-shader-motion-speed=ค่าฉากจริง (animate ? speed : 0)');
  assert.match(src, /animate \? speed : 0/, 'ความเร็วที่เปิดเผยต้องเป็น 0 เมื่อฉากหยุด ไม่ใช่ค่าตายตัว');
});

function sceneFailures(result) {
  return result.failures.filter((f) => f.field === 'uState' || f.field === 'uSpeed');
}

function cellReport(report, key, mutate) {
  const copy = JSON.parse(JSON.stringify(report));
  const cell = copy.cells.find((c) => c.key === key);
  if (mutate) mutate(cell.measured);
  return copy;
}

// รายงานที่ถูกต้องครบ (เขียนค่าด้วยมือ ไม่สร้างจากตัวตัดสิน)
function makeReport() {
  const expected = {
    'high/dark': { uState: 'moving', uSpeed: '0.28', fx: 'on', anim: 'fx-v10-diag', moved: true, visible: true },
    'high/light': { uState: 'moving', uSpeed: '0.28', fx: 'on', anim: 'fx-v10-diag', moved: true, visible: true },
    'medium/dark': { uState: 'moving', uSpeed: '0.12', fx: 'on', anim: 'none', moved: false, visible: true },
    'medium/light': { uState: 'moving', uSpeed: '0.12', fx: 'on', anim: 'none', moved: false, visible: false },
    'low/dark': { uState: 'stopped', uSpeed: '0', fx: null, anim: 'none', moved: false, visible: false },
    'low/light': { uState: 'stopped', uSpeed: '0', fx: null, anim: 'none', moved: false, visible: false },
  };
  return {
    version: 3,
    origin: 'app://localhost',
    ui: { forcedReducedMotion: 'no-preference', rafFrames: 48, windowVisible: true },
    cells: STATES.map((st) => {
      const e = expected[st.key];
      return {
        key: st.key, level: st.level, theme: st.theme,
        measured: {
          graphics: st.level, themeAttr: st.theme, fxMotion: e.fx,
          uState: e.uState, uSpeed: e.uSpeed, uQuality: st.level,
          headDisplay: e.visible ? 'block' : 'none', headOpacity: '1', headAnimation: e.anim,
          headPlayState: 'running', headGradient: st.level !== 'low',
          headBackground: st.key === 'high/light' ? 'linear-gradient(rgba(5,122,85,0.14))' : 'linear-gradient(x)',
          headPosition: '100% 0px', p1: '100% 0px', p2: e.moved ? '110% 0px' : '100% 0px',
          moved: e.moved, rafFrames: 48, hasMain: true, hasSidebar: true,
        },
        verdict: { V8: 'pass', V9: 'pass', V11: 'pass', V13: 'pass', V16: 'pass' },
      };
    }),
    rules: { V8: 'pass', V9: 'pass', V11: 'pass', V13: 'pass', V16: 'pass' },
    probes: {
      css: { highHead: true, mediumHead: true, lightHigh: true, notFxOnGuard: true, keyframes: true },
      hidden: { attr: '1', paused: true, restored: true },
      offscreen: { canvases: 2 },
      reducedMotion: { emulated: true, matchesReduce: true, stopped: true, movedBefore: true, headAnimation: 'none' },
      motionPanel: {
        lowQualityClicked: true,
        baseline: { state: 'moving', reasons: [], speed: '0.28', summary: 'ไม่หยุด uSpeed=0.28', gates: { reduced: 'off', battery: 'off', offscreen: 'off', quality: 'off', hidden: 'off' } },
        reduced: { state: 'stopped', reasons: ['reduced-motion'], speed: '0.28', summary: 'หยุดเพราะ: x', gates: { reduced: 'on', battery: 'off', offscreen: 'off', quality: 'off', hidden: 'off' } },
        lowQuality: { state: 'stopped', reasons: ['low-quality'], speed: '0.28', summary: 'หยุดเพราะ: x', gates: { reduced: 'off', battery: 'off', offscreen: 'off', quality: 'on', hidden: 'off' } },
        offscreen: { state: 'stopped', reasons: ['offscreen'], speed: '0.28', summary: 'หยุดเพราะ: x', gates: { reduced: 'off', battery: 'off', offscreen: 'on', quality: 'off', hidden: 'off' } },
        restored: { state: 'moving', reasons: [], speed: '0.28', summary: 'ไม่หยุด', gates: { reduced: 'off', battery: 'off', offscreen: 'off', quality: 'off', hidden: 'off' } },
      },
    },
    badApi: [],
  };
}
