// GRAPHICS-V3 — ชั้นกราฟิก futuristic ของแอป desktop
// คุมพฤติกรรม: โทเคน/คลาสใหม่ต้องมีจริง, ใช้ตัวแปรสี (ไม่ hardcode), เคารพ reduced-motion
// ครบทุกเอฟเฟกต์ที่เพิ่ม, ไม่เพิ่ม dependency, และหน้าจอหลัก (dashboard/Sidebar) ใช้คลาสใหม่จริง
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/styles/globals.css'), 'utf8');
const DASH = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/pages/dashboard.tsx'), 'utf8');
const SIDEBAR = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/components/layout/Sidebar.tsx'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'sovereign-frontend/package.json'), 'utf8'));

/** เนื้อในของ @media (prefers-reduced-motion: reduce) ทุกบล็อก รวมกัน */
function reduceMotionText() {
  const parts = [];
  let from = 0;
  for (;;) {
    const at = CSS.indexOf('@media (prefers-reduced-motion: reduce)', from);
    if (at < 0) break;
    const open = CSS.indexOf('{', at);
    let depth = 0;
    let i = open;
    for (; i < CSS.length; i++) {
      if (CSS[i] === '{') depth++;
      else if (CSS[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    parts.push(CSS.slice(open + 1, i));
    from = i + 1;
  }
  return parts.join('\n');
}

function graphicsSection() {
  const start = CSS.indexOf('GRAPHICS-V3 — ชั้นกราฟิก');
  const end = CSS.indexOf('แผงนีออนเขียว', start);
  return start > -1 && end > start ? CSS.slice(start, end) : '';
}

test('โทเคนใหม่ของ GRAPHICS-V3 อยู่ใน :root', () => {
  for (const token of ['--fx-grid-line', '--fx-grid-size', '--fx-grain-opacity', '--fx-scan', '--fx-sweep-duration']) {
    assert.ok(CSS.includes(token), `missing token ${token}`);
  }
});

test('คลาสใหม่ครบ: fx-grid, fx-grain, fx-scan, edge-dual, hud-brackets, ping-dot, nav-rail, readout', () => {
  const section = graphicsSection();
  assert.ok(section.length > 0, 'missing GRAPHICS-V3 section');
  for (const cls of ['.fx-grid', '.fx-grain', '.fx-scan', '.edge-dual', '.hud-brackets', '.ping-dot', '.nav-rail', '.readout']) {
    assert.ok(section.includes(cls + ' {') || section.includes(cls + '::'), `missing class ${cls} in GRAPHICS-V3 section`);
  }
});

test('มี keyframes ครบทุกเอฟเฟกต์: fx-sweep, fx-ping, fx-scan-run', () => {
  for (const kf of ['fx-sweep', 'fx-ping', 'fx-scan-run']) {
    assert.ok(CSS.includes('@keyframes ' + kf), `missing @keyframes ${kf}`);
  }
});

test('reduced-motion ปิดทุกเอฟเฟกต์ใหม่ (sweep, ping, scan)', () => {
  const reduce = reduceMotionText();
  assert.ok(reduce.length > 0, 'no reduced-motion block');
  for (const sel of ['.hud-brackets::after', '.ping-dot', '.fx-scan::after']) {
    const at = reduce.indexOf(sel);
    assert.ok(at > -1, `reduced-motion missing ${sel}`);
    const body = reduce.slice(at, reduce.indexOf('}', at));
    assert.match(body, /animation:\s*none/, `${sel} must stop its animation in reduced-motion`);
  }
});

test('คลาสใหม่ใช้ตัวแปรสี ไม่ hardcode hex ใหม่', () => {
  const start = CSS.indexOf('GRAPHICS-V3 — ชั้นกราฟิก');
  assert.ok(start > -1, 'missing GRAPHICS-V3 section marker');
  const end = CSS.indexOf('แผงนีออนเขียว', start);
  assert.ok(end > start, 'missing end marker of GRAPHICS-V3 section');
  const section = CSS.slice(start, end);
  const hex = section.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  assert.deepEqual(hex, [], `hardcoded hex in GRAPHICS-V3 section: ${hex.join(', ')}`);
  assert.ok(section.includes('var(--surface-edge'), 'new classes must use surface-edge tokens');
});

test('readout ใช้ tabular-nums และถูกใช้จริงในแดชบอร์ด', () => {
  const at = CSS.indexOf('.readout {');
  assert.ok(at > -1, 'missing .readout');
  const body = CSS.slice(at, CSS.indexOf('}', at));
  assert.match(body, /font-variant-numeric:\s*tabular-nums/, '.readout must set tabular-nums');
  assert.ok(DASH.includes('readout'), 'dashboard must use the readout class on numbers');
});

test('dashboard ใช้คลาสใหม่จริง', () => {
  for (const cls of ['hud-brackets', 'edge-dual', 'ping-dot', 'fx-scan', 'fx-grain']) {
    assert.ok(DASH.includes(cls), `dashboard missing ${cls}`);
  }
});

test('Sidebar ใช้ nav-rail กับรายการที่เลือก', () => {
  assert.ok(SIDEBAR.includes('nav-rail'), 'sidebar missing nav-rail');
});

test('ไม่เพิ่ม dependency ใหม่ (เทียบกับ commit backup 26646c9)', () => {
  const base = execSync('git show 26646c9:sovereign-frontend/package.json', { cwd: ROOT, encoding: 'utf8' });
  const before = JSON.parse(base);
  const keys = (p) => Object.keys({ ...(p.dependencies || {}), ...(p.devDependencies || {}) }).sort();
  assert.deepEqual(keys(PKG), keys(before), 'dependency list changed');
});

// ── แอป desktop ต้องเห็นเอฟเฟกต์จริง แม้ Windows ปิดการเคลื่อนไหว (คำสั่งเจ้าของ 10/12/69) ──
test("reduced-motion เปิดเอฟเฟกต์คืนได้ด้วย html[data-fx-motion='on']", () => {
  const block = reduceMotionText();
  for (const rule of [
    "html[data-fx-motion='on'] .hud-brackets::after { animation: fx-sweep",
    "html[data-fx-motion='on'] .ping-dot { animation: fx-ping",
    "html[data-fx-motion='on'] .fx-scan::after { animation: fx-scan-run",
  ]) {
    assert.ok(block.includes(rule), `กฎต้องอยู่ในบล็อก reduced-motion: ${rule}`);
  }
});

test('origin app:// ตั้ง data-fx-motion เอง และปิดได้ด้วย localStorage', () => {
  const mod = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/lib/fxMotion.ts'), 'utf8');
  assert.match(mod, /window\.location\.protocol === 'app:'/, 'ต้องจำกัดที่ origin app:// เท่านั้น');
  assert.match(mod, /localStorage\.getItem\('sovereign-fx-motion'\)/, 'ต้องอ่านค่าปิดจาก localStorage');
  assert.match(mod, /dataset\.fxMotion = 'on'/, 'ต้องตั้ง data-fx-motion=on');
  assert.match(DASH, /import '\.\.\/lib\/fxMotion';/, 'แดชบอร์ดต้อง import โมดูลนี้');
});
