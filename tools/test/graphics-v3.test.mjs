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
  const APP = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/pages/_app.tsx'), 'utf8');
  assert.match(APP, /import '\.\.\/lib\/fxMotion';/, '_app ต้อง import โมดูลนี้ (ทุกหน้า ไม่ใช่แค่แดชบอร์ด)');
  assert.doesNotMatch(DASH, /import '\.\.\/lib\/fxMotion';/, 'แดชบอร์ดไม่ต้อง import ซ้ำ (ตั้งครั้งเดียวที่ _app)');
});

// ── GRAPHICS-V4 (คำสั่งเจ้าของ 10/12/69): เอฟเฟกต์ต้องครอบทุกหน้า ไม่ใช่แค่แดชบอร์ด ──
function v4Section() {
  const start = CSS.indexOf('GRAPHICS-V4 — ชั้นกราฟิก');
  return start > -1 ? CSS.slice(start) : '';
}
test('V4: มี selector กลางครอบการ์ดทุกหน้า', () => {
  const s = v4Section();
  assert.ok(s.length > 0, 'missing GRAPHICS-V4 section');
  assert.ok(s.includes('.card:not(.tax-paper)'), 'V4 must target .card globally (every page, not only main)');
  assert.ok(s.includes(':not(.hud-brackets)::after'), 'V4 orbit must not override the dashboard sweep on hud-brackets cards');
  assert.ok(s.includes('.panel:not(.tax-paper)'), 'V4 must cover .panel pages like machine-console');
  const block = reduceMotionText();
  assert.ok(block.includes("html:not([data-fx-motion='on']) .card:not(.tax-paper)::after"), 'off state must kill orbit via html:not selector');
  assert.ok(block.includes('.machine-panel::after'), 'off state must kill orbit on machine-console panels too');
  // machine-console ใช้ Tailwind classes ไม่มี .card/.panel — แผงหลักต้องใช้คลาสกลาง .machine-panel
  const MC = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/pages/machine-console.tsx'), 'utf8');
  assert.ok(MC.includes('machine-panel'), 'machine-console must use the global .machine-panel orbit class');
  // กฎเปิดคืนเฉพาะ data-fx-motion=on ห้ามหลงเหลือในบล็อก reduced-motion (กฎ V4 อยู่ปลายไฟล์ ไม่ใช่ในบล็อกนี้)
  assert.ok(!block.includes("html[data-fx-motion='on'] .card"), 'reduced block must not re-enable orbit for .card (off must kill it)');
  assert.ok(s.includes('conic-gradient'), 'V4 orbit light must use conic-gradient');
  assert.ok(s.includes('@keyframes fx-orbit'), 'V4 must define fx-orbit keyframes');
  assert.ok(s.includes('@keyframes fx-rail-run'), 'V4 must define fx-rail-run keyframes');
});
test('V4: ยกเว้นแท็บภาษี ธีมรายโดเมน และธีมสว่าง', () => {
  const s = v4Section();
  assert.ok(s.includes('.tax-paper'), 'V4 must exclude .tax-paper');
  assert.ok(s.includes('[class*="atmo-"]'), 'V4 must exclude atmo-* themes');
  assert.ok(s.includes("[data-theme='light']"), 'V4 must exclude light theme');
});
test('V4: reduced-motion ปิด orbit/rail และเปิดคืนเฉพาะ data-fx-motion=on', () => {
  const block = reduceMotionText();
  assert.ok(block.includes("html:not([data-fx-motion='on']) .card:not(.tax-paper)::after"), 'fx off must stop fx-orbit on cards');
  assert.ok(block.includes("html:not([data-fx-motion='on']) .nav-rail::after"), 'fx off must stop fx-rail-run');
  assert.ok(block.includes("html[data-fx-motion='on']"), 'fx-motion must reopen V3 effects');
  const s = v4Section();
  assert.ok(s.includes('--fx-orbit-duration'), 'V4 must have orbit duration token');
});
test('V4: มือถือลดเอฟเฟกต์ (media max-width 767px)', () => {
  const s = v4Section();
  assert.ok(s.includes('@media (max-width: 767px)'), 'V4 must have mobile media block');
  assert.ok(s.includes('opacity: 0.35'), 'mobile must dim orbit light');
});

// ── GRAPHICS-V5 (คำสั่งเจ้าของ 10/12/69): หรูหรา เห็นชัดทันทีในภาพนิ่ง ไม่ใช่เส้นแสงบาง ๆ ──
function v5Section() {
  const start = CSS.indexOf('GRAPHICS-V5 — ชั้นหรูหรา');
  return start > -1 ? CSS.slice(start) : '';
}
test('V5: พื้นหลังหรูหลายชั้น + vignette เห็นตั้งแต่เปิดหน้า (CSS นิ่ง เห็นบนเว็บด้วย)', () => {
  const s = v5Section();
  assert.ok(s.length > 0, 'missing GRAPHICS-V5 section');
  assert.ok(s.includes('--lux-gold'), 'V5 must define gold token');
  assert.ok(s.includes('body::before'), 'V5 must restyle page background');
  assert.ok(s.includes('radial-gradient'), 'V5 background must be layered gradients');
});
test('V5: ขอบการ์ดหรู หนา สว่าง เห็นในภาพนิ่ง (วงเล็บใหญ่ขึ้น)', () => {
  const s = v5Section();
  assert.ok(s.includes('padding: 2px'), 'V5 orbit border must be 2px (was 1px)');
  assert.ok(s.includes('opacity: 0.95'), 'V5 orbit must be bright (was 0.7)');
  assert.ok(s.includes('34px'), 'V5 corner brackets must be larger (was 22px)');
  assert.ok(s.includes('conic-gradient(from var(--fx-angle)'), 'V5 orbit must keep rotating conic light');
});
test('V5: แสงวิ่งทอง/ไซอันสลับ และพื้นผิวหรูแบบนิ่งเห็นบนเว็บ (ไม่ผูก reduced-motion)', () => {
  const s = v5Section();
  assert.ok(s.includes('#e7c87e') || s.includes('231, 200, 126'), 'V5 orbit must include gold light');
  assert.ok(s.includes('linear-gradient(180deg'), 'V5 cards must have layered glass surface');
  const block = reduceMotionText();
  assert.ok(block.includes('!important'), 'V5 off rule must win over orbit (animation none !important)');
});
test('V5: คงข้อยกเว้น tax/atmo/light และไม่ลบคลาสเดิม', () => {
  const s = v5Section();
  assert.ok(s.includes('.tax-paper'), 'V5 must still exclude .tax-paper');
  assert.ok(s.includes('[class*="atmo-"]'), 'V5 must still exclude atmo-*');
  assert.ok(s.includes("[data-theme='light']"), 'V5 must still exclude light theme');
});

// ── GRAPHICS-V6 (คำสั่งเจ้าของ 10/12/69): ปุ่มปรับระดับกราฟิก ต่ำ/ปานกลาง/สูง ──
// ค่าเริ่มต้นต้องเป็น "สูง" เท่า V5 — ผู้ใช้เดิมไม่เห็นอะไรเปลี่ยนจนกว่าจะกดเอง
function v6Section() {
  const start = CSS.indexOf('GRAPHICS-V6');
  return start > -1 ? CSS.slice(start) : '';
}
const CONFIG_TS = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/lib/config.ts'), 'utf8');
const SETTINGS_TSX = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/pages/settings.tsx'), 'utf8');
const FXMOTION_TS = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/lib/fxMotion.ts'), 'utf8');

test('V6: config เก็บระดับกราฟิกและตั้ง data-graphics (ค่าเริ่มต้นสูง)', () => {
  assert.ok(CONFIG_TS.includes('sovereign-graphics-quality'), 'config must persist key sovereign-graphics-quality');
  assert.match(CONFIG_TS, /GraphicsQuality/, 'config must export GraphicsQuality type');
  assert.match(CONFIG_TS, /dataset\.graphics/, 'applyAppearance must set data-graphics on html');
  assert.match(CONFIG_TS, /export function getGraphicsQuality/, 'missing getGraphicsQuality');
  assert.match(CONFIG_TS, /export function setGraphicsQuality/, 'missing setGraphicsQuality');
});

test('V6: ระดับต่ำไม่เปิด data-fx-motion (fxMotion อ่านระดับก่อนตัดสิน)', () => {
  assert.ok(FXMOTION_TS.includes('sovereign-graphics-quality'), 'fxMotion must read graphics quality');
  assert.match(FXMOTION_TS, /'low'/, "fxMotion must special-case 'low'");
});

test('V6: Settings มีปุ่ม 3 ระดับ ต่ำ/ปานกลาง/สูง', () => {
  assert.ok(SETTINGS_TSX.includes('GraphicsQuality'), 'settings must use GraphicsQuality type');
  assert.ok(SETTINGS_TSX.includes('settings.graphics.'), 'settings must have i18n keys settings.graphics.*');
  for (const lvl of ["'low'", "'medium'", "'high'"]) {
    assert.ok(SETTINGS_TSX.includes(lvl), `settings missing level ${lvl}`);
  }
});

test('V6: Sidebar มีปุ่มลัดวงรอบระดับกราฟิก', () => {
  assert.ok(SIDEBAR.includes('GraphicsQuality') || SIDEBAR.includes('graphics'), 'sidebar must reference graphics quality');
  assert.ok(SIDEBAR.includes('setGraphicsQuality'), 'sidebar shortcut must call setGraphicsQuality');
});

test('V6: CSS ระดับต่ำปิดการเคลื่อนไหว/เงา/วงเล็บ พื้นเรียบ', () => {
  const s = v6Section();
  assert.ok(s.length > 0, 'missing GRAPHICS-V6 section');
  assert.ok(s.includes("html[data-graphics='low']"), 'V6 must scope low rules under html[data-graphics=low]');
  assert.ok(s.includes('animation: none'), 'low must kill animations');
  assert.ok(s.includes('box-shadow: none'), 'low must remove glow shadows');
  assert.ok(s.includes('display: none'), 'low must hide corner brackets');
});

test('V6: CSS ระดับปานกลางขอบนิ่งจางลง วงเล็บเล็กลง', () => {
  const s = v6Section();
  assert.ok(s.includes("html[data-graphics='medium']"), 'V6 must scope medium rules under html[data-graphics=medium]');
  assert.ok(s.includes('opacity: 0.6'), 'medium orbit must dim to 0.6');
  assert.ok(s.includes('22px'), 'medium brackets must shrink to 22px');
  assert.ok(s.includes('animation: none'), 'medium orbit must stop rotating (static border)');
});

test('V6: CSS ระดับสูงเพิ่มความล้ำสมัยแบบนิ่ง + คงข้อยกเว้นเดิม', () => {
  const s = v6Section();
  assert.ok(s.includes("html[data-graphics='high']"), 'V6 must scope high rules under html[data-graphics=high]');
  assert.ok(s.includes('linear-gradient'), 'high must add static futuristic decoration (gradient grid/sheens)');
  assert.ok(s.includes('.tax-paper'), 'V6 must still exclude .tax-paper');
  assert.ok(s.includes('[class*="atmo-"]'), 'V6 must still exclude atmo-*');
  assert.ok(s.includes("[data-theme='light']"), 'V6 must still exclude light theme');
});

// ── GRAPHICS-V7 (แผนอนุมัติข้อ 1-2, 10/12/69): ปุ่มลัดกราฟิกบนมือถือ + ต่อระดับเข้ากับ WebGL/Glass ──
// ข้อ 1: Sidebar ซ่อนบนจอเล็ก (hidden md:flex) — MobileNav ต้องวงรอบระดับได้ทันทีด้วยค่าชุดเดิม
// ข้อ 2: ฉาก 3D/กระจกต้องรู้ระดับ V6 — ต่ำหยุดฉากและปิดหักเหแสง ปานกลางลดภาระ คงเดิมเมื่อสูง/reduced-motion
const MOBILENAV = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/components/layout/MobileNav.tsx'), 'utf8');
const GLASS_DIR = path.join(ROOT, 'sovereign-frontend/src/components/glass');
const readGlass = (n) => fs.readFileSync(path.join(GLASS_DIR, n), 'utf8');

test('V7 ข้อ 1: MobileNav มีปุ่มลัดวงรอบระดับกราฟิกที่ใช้ค่าชุดเดิม', () => {
  assert.ok(MOBILENAV.includes('setGraphicsQuality'), 'MobileNav must call setGraphicsQuality');
  assert.ok(MOBILENAV.includes('getGraphicsQuality'), 'MobileNav must read current level with getGraphicsQuality');
  assert.ok(MOBILENAV.includes('applyAppearance'), 'MobileNav must applyAppearance so the change is instant');
  assert.ok(MOBILENAV.includes('GraphicsQuality'), 'MobileNav must use the GraphicsQuality type from config');
  assert.ok(MOBILENAV.includes('settings.graphics.'), 'MobileNav button must reuse settings.graphics.* labels');
  assert.ok(MOBILENAV.includes('cycleGraphicsQuality'), 'MobileNav must have a cycle handler like Sidebar');
});

test('V7 ข้อ 2: hook กลางอ่านระดับกราฟิกและเปลี่ยนตามการกดปุ่มโดยไม่ต้องรีโหลดหน้า', () => {
  const hook = readGlass('useGraphicsQuality.ts');
  assert.ok(hook.includes('getGraphicsQuality'), 'hook must read level via getGraphicsQuality');
  assert.ok(hook.includes('MutationObserver'), 'hook must react to data-graphics changes (observer)');
  assert.ok(hook.includes('data-graphics'), 'hook must observe the data-graphics attribute');
  assert.ok(hook.includes('typeof window'), 'hook must be SSR-safe');
});

test('V7 ข้อ 2: ShaderGradientBackdrop หยุดฉากเมื่อต่ำและช้าลงเมื่อปานกลาง', () => {
  const src = readGlass('ShaderGradientBackdrop.tsx');
  const gatesSrc = readGlass('useShaderMotionGates.ts');
  const motionSrc = readGlass('shaderMotion.ts');
  // GRAPHICS-MOTION-001: สูตรย้ายไปอยู่ที่เดียว (shaderMotion.ts + gates hook) — ฉากกับแผงใช้ร่วมกัน
  assert.ok(src.includes('useShaderMotionGates'), 'backdrop must read the shared gates hook');
  assert.ok(gatesSrc.includes('useGraphicsQuality'), 'gates hook must read graphics quality');
  assert.ok(gatesSrc.includes('useReducedMotion'), 'gates hook must keep respecting prefers-reduced-motion');
  assert.ok(/quality\s*!==\s*'low'/.test(motionSrc) || /quality\s*===\s*'low'/.test(motionSrc), 'shared decision must special-case low (stop scene)');
  const scene = readGlass('ShaderGradientScene.tsx');
  assert.ok(/speed\?:/.test(scene) && scene.includes('uSpeed'), 'scene must accept a speed prop and drive uSpeed from it (medium = slower)');
});

test('V7 ข้อ 2: GlassOrb/GlassOrbScene ลดภาระเมื่อต่ำ/ปานกลาง (ต่ำ=เฟรมเดียว ปานกลาง=dpr ต่ำ)', () => {
  const orb = readGlass('GlassOrb.tsx');
  assert.ok(orb.includes('useGraphicsQuality'), 'GlassOrb must read graphics quality');
  assert.ok(/quality\s*!==\s*'low'/.test(orb) || /quality\s*===\s*'low'/.test(orb), 'GlassOrb must stop animating at low');
  const scene = readGlass('GlassOrbScene.tsx');
  assert.ok(/mode\?:/.test(scene), 'GlassOrbScene must accept a quality/mode prop');
  assert.ok(scene.includes('dpr'), 'GlassOrbScene must scale dpr by mode (medium lowers pixel density)');
});

test('V7 ข้อ 2: GlassSurface ปิดหักเหแสงเมื่อระดับต่ำ คงค่าที่ผู้เรียกส่งเมื่อสูง/ปานกลาง', () => {
  const src = readGlass('GlassSurface.tsx');
  assert.ok(src.includes('useGraphicsQuality'), 'GlassSurface must read graphics quality');
  assert.ok(/quality\s*!==\s*'low'/.test(src) && src.includes('refraction'), 'GlassSurface must gate refraction on quality !== low');
  assert.ok(src.includes('refraction ? 1 : 0'), 'GlassSurface must still pass refraction 1/0 to the library');
});

// ── GRAPHICS-V8 (แผนข้อ 3, 10/12/69): หยุดงานเบื้องหลังเมื่อหน้าต่างไม่แสดงผลอัตโนมัติ ──
// แอนิเมชัน CSS ต้องหยุดเมื่อ document.hidden และเล่นต่อเมื่อกลับมา (ไม่รีโหลดหน้า)
// งานถามข้อมูลหลักต้องใช้ pauseWhenHidden ของ usePolling ที่มีอยู่แล้ว — เดิมไม่มีผู้เรียกใช้เลย
// ฉาก WebGL ต้องหยุดเมื่อหน้าต่างไม่แสดงผลด้วย · ระดับ V6 / reduced-motion ยังเหนือกว่าเหมือนเดิม
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function v8Section() {
  const start = CSS.indexOf('GRAPHICS-V8');
  return start > -1 ? CSS.slice(start) : '';
}

test('V8: CSS หยุดแอนิเมชันทุกตัวเมื่อหน้าต่างไม่แสดงผล (data-app-hidden)', () => {
  const s = v8Section();
  assert.ok(s.length > 0, 'missing GRAPHICS-V8 CSS section');
  assert.ok(s.includes("html[data-app-hidden='1']"), 'V8 must scope rules under html[data-app-hidden=1]');
  assert.ok(s.includes('animation-play-state: paused'), 'hidden must pause animations (not remove them, so resume needs no reload)');
  assert.ok(s.includes('!important'), 'hidden pause must win over fx-on/V6 rules with higher specificity');
});

test('V8: fxMotion ตั้ง data-app-hidden ตาม visibilitychange โดยไม่ผูกกับ origin app:// เท่านั้น', () => {
  const fx = readSrc('sovereign-frontend/src/lib/fxMotion.ts');
  assert.ok(fx.includes('visibilitychange'), 'fxMotion must listen for visibilitychange');
  assert.ok(fx.includes('document.hidden') || fx.includes('visibilityState'), 'fxMotion must read hidden state');
  assert.ok(fx.includes('dataset.appHidden'), 'fxMotion must set data-app-hidden on html');
  assert.ok(fx.includes('delete') && (fx.includes('appHidden') || fx.includes('data-app-hidden')), 'fxMotion must clear data-app-hidden when visible again');
});

test('V8: งานถามข้อมูลหลักใช้ pauseWhenHidden ของ usePolling (หยุดตอนซ่อน เดินต่อตอนกลับมา)', () => {
  assert.ok(/pauseWhenHidden/.test(readSrc('sovereign-frontend/src/hooks/usePolling.ts')), 'usePolling must keep the pauseWhenHidden option');
  for (const [rel, ms] of [
    ['sovereign-frontend/src/pages/dashboard.tsx', '5000'],
    ['sovereign-frontend/src/pages/agent-queue.tsx', '5000'],
    ['sovereign-frontend/src/pages/ota.tsx', '5000'],
    ['sovereign-frontend/src/pages/alerts.tsx', '10000'],
    ['sovereign-frontend/src/components/AgentBackgroundBadge.tsx', '4000'],
  ]) {
    const src = readSrc(rel);
    assert.ok(src.includes('usePolling'), `${rel} must use usePolling`);
    assert.ok(src.includes('pauseWhenHidden: true'), `${rel} must pass pauseWhenHidden: true`);
    assert.ok(src.includes(ms), `${rel} must keep its ${ms}ms interval`);
  }
});

// ── GRAPHICS-V9 (แผนข้อ 4, 10/12/69): เสนอลดระดับกราฟิกเมื่อเฟรมตกต่อเนื่องจนเครื่องหน่วงจริง ──
// ห้ามบังคับเปลี่ยน: คำเสนอต้องรอผู้ใช้กดลดก่อน (setGraphicsQuality/applyAppearance เดิมเท่านั้น)
// ปฏิเสธ/ปิดแล้วไม่ถามซ้ำในเซสชันเดียวกัน · ไม่นับเฟรมช่วงหน้าต่างไม่แสดงผล · เคารพ reduced-motion และระดับ V6 เหนือกว่า
const PERF_HINT = 'sovereign-frontend/src/components/layout/PerfHint.tsx';
const PERF_HOOK = 'sovereign-frontend/src/hooks/useFpsWatch.ts';

test('V9: ตัววัดเฟรมตกต่อเนื่องมีอยู่ วัดด้วย rAF และหยุดนับเมื่อหน้าต่างไม่แสดงผล', () => {
  const hook = readSrc(PERF_HOOK);
  assert.ok(hook.length > 0, 'missing useFpsWatch hook');
  assert.ok(hook.includes('requestAnimationFrame'), 'hook must measure frame rate with requestAnimationFrame');
  assert.ok(hook.includes('document.hidden'), 'hook must not count frames while the page is hidden (seam: GRAPHICS-V8)');
  assert.ok(hook.includes('visibilitychange'), 'hook must re-baseline its clock when the page becomes visible');
  assert.ok(/sustained|continuous|ต่อเนื่อง/.test(hook), 'hook must require sustained low fps, not a single hiccup');
});

test('V9: กล่องคำเสนอไม่เปลี่ยนระดับเอง — เปลี่ยนเฉพาะเมื่อผู้ใช้กดลดผ่านกลไก V6 เดิม', () => {
  const hint = readSrc(PERF_HINT);
  assert.ok(hint.length > 0, 'missing PerfHint component');
  assert.ok(hint.includes('setGraphicsQuality'), 'accept must call setGraphicsQuality (the existing V6 mechanism)');
  assert.ok(hint.includes('applyAppearance'), 'accept must call applyAppearance so the change is instant');
  assert.ok(hint.includes('เครื่องหน่วงอยู่'), 'hint must tell the user why (สาเหตุเครื่องหน่วง)');
  assert.ok(hint.includes('ลดกราฟิกไหม'), 'hint must ask the user (ลดกราฟิกไหม), not force the change');
  assert.ok(!/useEffect\([\s\S]{0,300}setGraphicsQuality/.test(hint), 'must never set quality from an effect (no auto-apply)');
});

test('V9: ปฏิเสธ/ปิดแล้วไม่เปลี่ยนระดับและไม่ถามซ้ำในเซสชันเดียวกัน', () => {
  const hint = readSrc(PERF_HINT);
  assert.ok(/sessionStorage/.test(hint), 'dismissal must be remembered for the session (sessionStorage)');
  assert.ok(/dismiss|decline|ปิด|ปฏิเสธ/i.test(hint), 'hint must have a dismiss/decline action');
  assert.ok(/onClick/.test(hint), 'level change must happen behind a click handler, not automatically');
});

test('V9: เคารพระดับต่ำและ reduced-motion เหนือกว่า และไม่ได้ต้องตั้งค่าอะไรเพิ่มเพื่อเปิดใช้', () => {
  const hint = readSrc(PERF_HINT);
  assert.ok(hint.includes('useGraphicsQuality'), 'hint must read the current V6 level');
  assert.ok(/quality\s*===\s*'low'|quality\s*!==\s*'low'/.test(hint), 'hint must not offer anything at low (nothing lower to offer)');
  assert.ok(hint.includes('useReducedMotion') || hint.includes('prefers-reduced-motion'), 'hint must respect Windows reduced-motion');
  assert.ok(hint.includes('usePageHidden') || hint.includes('document.hidden'), 'hint must pause measuring while the page is hidden');
  const APP = readSrc('sovereign-frontend/src/pages/_app.tsx');
  assert.ok(APP.includes('PerfHint'), '_app must mount PerfHint once for every page (no per-page setup)');
});

test('V9-fix: ในแอป desktop ที่เอฟเฟกต์เปิดอยู่ (data-fx-motion=on) ตัววัดเฟรมทำงานแม้ Windows เปิด reduced-motion', () => {
  // บทเรียนจากพิสูจน์ packaged 10/12/69: เครื่องเจ้าของเปิด Windows reduced-motion ไว้
  // แต่แอป desktop เปิด fx เองตามคำสั่งเจ้าของ (fxMotion) — เครื่องหน่วงจริงก็ยังต้องเห็นคำเสนอ
  // เว็บปกติที่เคารพ OS (ไม่มี data-fx-motion=on) ยังถูกบล็อกโดย reduced-motion เหมือนเดิม
  const hint = readSrc(PERF_HINT);
  assert.ok(/data-fx-motion/.test(hint) || /fxMotion/.test(hint), 'hint gate must follow the desktop fx-on state (data-fx-motion)');
  assert.ok(/allowReducedWhenDesktopFxOn|desktopFxOn/.test(hint), 'hint must name the desktop-fx exception explicitly');
  const hook = readGlass('useReducedMotion.ts');
  assert.ok(hook.length > 0, 'useReducedMotion hook must remain the source of the OS value');
});

test('V8: hook อ่านสถานะหน้าต่างไม่แสดงผลแบบ SSR-safe และฉาก WebGL หยุดเมื่อซ่อน', () => {
  const hook = readGlass('usePageHidden.ts');
  assert.ok(hook.includes('visibilitychange'), 'hook must listen for visibilitychange');
  assert.ok(hook.includes('document.hidden'), 'hook must read document.hidden');
  assert.ok(hook.includes('typeof window'), 'hook must be SSR-safe');
  const backdrop = readGlass('ShaderGradientBackdrop.tsx');
  assert.ok(backdrop.includes('useShaderMotionGates'), 'ShaderGradientBackdrop must read the shared gates hook');
  assert.ok(readGlass('useShaderMotionGates.ts').includes('usePageHidden'), 'gates hook must read the page-hidden state');
  const orb = readGlass('GlassOrb.tsx');
  assert.ok(orb.includes('usePageHidden'), 'GlassOrb must stop when the page is hidden');
});

// ── GRAPHICS-V10 (แผนข้อ 5, 10/12/69): ตกแต่งเฉพาะระดับสูง — แสงเฉียงบนหัวหน้า + เส้นตารางรายหน้า ──
// ปรากฏเฉพาะ html[data-graphics='high'] ผ่านกลไก V6 เดิมเท่านั้น ต่ำ/ปานกลางต้องไม่มีชุดนี้
// เคารพ reduced-motion (เว็บปกติหยุด/ไม่แสดง, desktop fx-on ตามกติกา V3-V6) และหยุดเมื่อหน้าต่างซ่อนตาม V8
// ห้ามเปลี่ยนระดับเองเด็ดขาด และไม่แตะคำเสนอเฟรมตกของ V9
const cssFromV10 = () => {
  const i = CSS.indexOf('GRAPHICS-V10');
  assert.ok(i >= 0, 'globals.css must have a GRAPHICS-V10 block');
  return CSS.slice(i);
};

test('V10: แสงเฉียงบนหัวหน้ามีเฉพาะระดับสูง และหัวหน้าใช้คลาสเดียวกันครบทั้ง PageHeader และแดชบอร์ด', () => {
  const v10 = cssFromV10();
  assert.ok(/html\[data-graphics='high'\][^\{]*\.page-head::before/.test(v10), 'V10 diagonal light must be scoped to html[data-graphics=high] .page-head::before');
  assert.ok(/linear-gradient\(1(15|20|25)deg/.test(v10), 'V10 head light must be a diagonal gradient');
  assert.ok(/\.page-head::before[\s\S]{0,400}pointer-events:\s*none/.test(v10) || /pointer-events:\s*none/.test(v10), 'V10 head light must not block clicks (pointer-events: none)');
  const header = readSrc('sovereign-frontend/src/components/ui/PageHeader.tsx');
  assert.ok(header.includes('page-head'), 'PageHeader must carry the page-head class so every page head gets the V10 light');
  assert.ok(DASH.includes('page-head'), 'dashboard command bar must carry the page-head class (its head is not PageHeader)');
});

test('V10: เส้นตารางรายหน้าเป็นชั้นระดับสูงแยกต่างหาก ไม่ใช่กริดเดิมของ V5/V6', () => {
  const v10 = cssFromV10();
  assert.ok(/html\[data-graphics='high'\][^\{]*body::before/.test(v10), 'V10 page grid must live on the high-only body::before layer');
  assert.ok(v10.includes('28px 28px'), 'V10 grid must use its own finer 28px spacing, distinct from the V5 36px / V6 44px grids');
});

test('V10: ระดับต่ำไม่มีตกแต่งชุดนี้เด็ดขาด และธีมสว่างถูกยกเว้นตามกติกาเดิม (ปานกลางแบบนิ่งเป็นงานแยก V13)', () => {
  const v10 = cssFromV10();
  assert.ok(!/html\[data-graphics='low'\][^\{]*\.page-head/.test(v10), 'V10 head decoration must not exist at low');
  assert.ok(!/html\[data-graphics='(low|medium)'\][^\{]*28px/.test(v10), 'V10 grid must not exist at low/medium');
  assert.ok(/data-theme='light'/.test(v10), 'V10 block must exempt the light theme like V5/V6');
});

test('V10: เคารพ reduced-motion — เว็บปกติ (ไม่มี fx-on) ไม่แสดงและไม่วิ่ง ส่วน desktop fx-on เป็นข้อยกเว้นเดิม', () => {
  const v10 = cssFromV10();
  assert.ok(/@media \(prefers-reduced-motion: reduce\)/.test(v10), 'V10 block must include a reduced-motion guard');
  assert.ok(/html:not\(\[data-fx-motion='on'\]\)[^\{]*\.page-head::before/.test(v10), 'reduced-motion guard must target the web case (no data-fx-motion=on) head light');
  assert.ok(/animation:\s*none/.test(v10), 'reduced-motion guard must stop the V10 sweep animation');
});

test('V10: หยุดเมื่อหน้าต่างไม่แสดงผลตามกติกา V8 โดยอัตโนมัติ ไม่ต้องตั้งค่าอะไรเพิ่ม', () => {
  assert.ok(/html\[data-app-hidden='1'\] \*, html\[data-app-hidden='1'\] \*::after/.test(CSS) || /html\[data-app-hidden='1'\][\s\S]{0,200}animation-play-state:\s*paused/.test(CSS), 'V8 hidden rule must pause every animation including ::before (covers the V10 sweep)');
  assert.ok(CSS_FROM_V8_PAUSES(), 'hidden rule must keep pause behavior');
  function CSS_FROM_V8_PAUSES() { return /html\[data-app-hidden='1'\] \*::before/.test(CSS); }
});

test('V10: ไม่เปลี่ยนระดับกราฟิกเองและไม่แตะกลไกคำเสนอเฟรมตกของ V9', () => {
  const header = readSrc('sovereign-frontend/src/components/ui/PageHeader.tsx');
  assert.ok(!header.includes('setGraphicsQuality'), 'PageHeader must never change the graphics level');
  assert.ok(!header.includes('applyAppearance'), 'PageHeader must never re-apply appearance');
  const v10 = cssFromV10();
  assert.ok(!/PerfHint|useFpsWatch/.test(v10), 'V10 CSS must not touch the V9 perf hint');
});
// บล็อกเทสต์ใหม่ V11-V16 (แผนไอเดียต่อยอดข้อ 2-7) — ต่อท้าย tools/test/graphics-v3.test.mjs
// กติกาที่ต้องคงไว้ทุกข้อ: ไม่เปลี่ยนระดับกราฟิกเองโดยไม่ถามผู้ใช้, เคารพ reduced-motion และหน้าต่างซ่อนตาม V8,
// ไม่ผูกกับ origin เฉพาะ (เว็บปกติก็ได้ประโยชน์) ยกเว้นกติกา desktop fx-on เดิมของ V3-V6/V9

// ── GRAPHICS-V11 (แผนข้อ 2): หยุดฉาก WebGL เมื่อชิ้นนั้นอยู่นอกจอ ──
// พื้นหลังไล่สีใช้ ShaderGradientCanvas ของไลบรารีซึ่งมี lazyLoad/threshold อยู่แล้ว แต่ animate ยังเป็น
// true ตลอดตราบใดที่ไม่ reduced/hidden/low — ต้องผูกกับ useOnScreen (IntersectionObserver) ด้วย
// แสง CSS ที่อยู่นอกจอหยุดตามกฎ V8 เมื่อหน้าต่างซ่อนเท่านั้น ไม่ได้หยุดรายชิ้น (การตัดสินใจรอบ V11)
test('V11: ShaderGradientBackdrop หยุดฉากเมื่ออยู่นอกจอ (IntersectionObserver) และเดินต่อเมื่อกลับมา', () => {
  const src = readGlass('ShaderGradientBackdrop.tsx');
  assert.ok(src.includes('useOnScreen'), 'backdrop must use the useOnScreen hook (IntersectionObserver inside)');
  assert.ok(/onScreen|inView|visible/.test(src), 'backdrop must track on-screen state');
  assert.ok(/decideShaderMotion\(\{[^}]*onScreen/.test(src), 'backdrop must pass onScreen into the shared decision');
  assert.ok(/!inputs\.onScreen|inputs\.onScreen === false/.test(readGlass('shaderMotion.ts')), 'shared decision must include the on-screen gate');
});

test('V11-cleanup: GlassOrb ใช้ useOnScreen ตัวเดียวกับพื้นหลัง (ไม่มี IntersectionObserver เขียนเองซ้ำ)', () => {
  const orb = readGlass('GlassOrb.tsx');
  assert.ok(orb.includes('useOnScreen'), 'GlassOrb must use the shared useOnScreen hook');
  assert.ok(!orb.includes('IntersectionObserver'), 'GlassOrb must not duplicate the observer inline');
});

test('V11: hook อ่านชิ้นที่อยู่นอกจอแบบตั้งเวลาได้ และฉากหยุดโดยไม่เปลี่ยนระดับกราฟิก', () => {
  const hookPath = path.join(GLASS_DIR, 'useOnScreen.ts');
  assert.ok(fs.existsSync(hookPath), 'useOnScreen hook must exist');
  const hook = fs.readFileSync(hookPath, 'utf8');
  assert.ok(hook.includes('IntersectionObserver'), 'hook must use IntersectionObserver');
  assert.ok(hook.includes('typeof window') || hook.includes('typeof IntersectionObserver'), 'hook must be SSR-safe');
  const backdrop = readGlass('ShaderGradientBackdrop.tsx');
  assert.ok(!backdrop.includes('setGraphicsQuality'), 'off-screen stop must never change the graphics level');
});

// ── GRAPHICS-V12 (แผนข้อ 3): จำเครื่องช้าไว้ข้ามการเปิดแอป ──
// ปัจจุบันยอมลด (accept) เปลี่ยนระดับผ่าน localStorage ของ V6 อยู่แล้ว — ขาดการจำ "เหตุผล/ที่มา" และ
// ป้าย "ลดเองเพราะเครื่องช้า" ใน Settings พร้อมปุ่มคืนระดับสูงที่ชัด ต้องจำใน localStorage (ไม่ใช่ session)
// และต้องไม่บังคับ: ผู้ใช้คืนระดับสูงเองได้ทุกครั้งจาก Settings ซึ่งต้องล้างป้ายจำนั้น
test('V12: กดยอมลดจากคำเสนอแล้วจำที่มาข้ามการเปิดแอป (localStorage แยกคีย์ ไม่ใช่ session อย่างเดียว)', () => {
  const hint = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/components/layout/PerfHint.tsx'), 'utf8');
  assert.ok(hint.includes('localStorage'), 'accepted lowering must be remembered across launches via localStorage');
  assert.ok(/perf|slow|accepted|lowered/.test(hint), 'must record that the user accepted a perf lowering');
  assert.ok(hint.includes('setGraphicsQuality'), 'lowering still goes through the V6 setter');
  assert.ok(!/useEffect\([\s\S]{0,300}setGraphicsQuality/.test(hint), 'must never auto-apply from an effect');
});

test('V12: Settings บอกได้ว่าลดเพราะเครื่องช้า และคืนระดับสูงได้โดยล้างป้ายจำ', () => {
  assert.ok(SETTINGS_TSX.includes('getPerfAccepted'), 'settings must read the remembered perf-accepted marker via config helpers');
  assert.ok(/เครื่องช้า|perf|หน่วง/.test(SETTINGS_TSX), 'settings must explain the remembered lowering in plain words');
});

test('V12-cleanup: คีย์ป้ายเครื่องช้าเก็บที่ config ที่เดียว (ไม่มีตัวหนังสือคีย์กระจายตามไฟล์หน้า)', () => {
  const config = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/lib/config.ts'), 'utf8');
  assert.ok(config.includes('sovereign-perf-accepted'), 'config must own the perf-accepted key');
  assert.ok(config.includes('getPerfAccepted') && config.includes('setPerfAccepted') && config.includes('clearPerfAccepted'), 'config must expose get/set/clear helpers');
  const hint = readSrc(PERF_HINT);
  assert.ok(!hint.includes('sovereign-perf-accepted'), 'PerfHint must not hardcode the key');
  assert.ok(!SETTINGS_TSX.includes('sovereign-perf-accepted'), 'Settings must not hardcode the key');
});

// ── GRAPHICS-V13 (แผนข้อ 4): ระดับปานกลางมีแสงเฉียงแบบนิ่ง ──
// V10 ให้แสงเฉียงเฉพาะสูงและเคลื่อนไหว 9s — ปานกลางต้องมีแสงเดียวกันแบบนิ่ง (animation:none)
// ต่ำยังต้องไม่มีเลย และธีมสว่างยังยกเว้น (ยกเว้นกฎ V16 แสงธีมสว่างเฉพาะสูง ด้านล่าง)
test('V13: ระดับปานกลางเห็นแสงเฉียงนิ่งที่หัวหน้า ต่ำไม่มีเด็ดขาด', () => {
  assert.ok(/html\[data-graphics='medium'\]\s+\.page-head::before/.test(CSS), 'medium must get a static diagonal head light');
  const med = CSS.match(/html\[data-graphics='medium'\]\s+\.page-head::before\s*\{[^}]*\}/);
  assert.ok(med && /animation:\s*none/.test(med[0]), 'medium head light must be static (animation: none)');
  assert.ok(med && /linear-gradient\(115deg/.test(med[0]), 'medium head light must be the same diagonal gradient');
  const v13block = CSS.slice(CSS.indexOf('GRAPHICS-V13')); assert.ok(!/html\[data-graphics='low'\][^\{]*\.page-head/.test(v13block), 'low must have no head light at all in the V13/V16 block');
  assert.equal((CSS.match(/html\[data-graphics='medium'\] \.page-head \{/g) || []).length, 1, 'medium head positioning must be declared once only');
  assert.ok(!/\.page-head-v13-never/.test(CSS), 'dummy selector of V13 block must be gone');
});

// ── GRAPHICS-V14 (แผนข้อ 5): ตัววัดเฟรม + คำอธิบาย 3 ระดับใน Settings ──
// ตัววัดต้องใช้ rAF ชุดเดียวกับ useFpsWatch และหยุดเมื่อหน้าต่างซ่อน/เลื่อนออก (Settings เป็นหน้าที่อ่านจบแล้วเลื่อนลง)
test('V14: Settings มีตัววัดเฟรมปัจจุบันที่หยุดเมื่อหน้าต่างซ่อนและคำอธิบายครบ 3 ระดับ', () => {
  const graphicsPanelSrc = fs.readFileSync(path.join(ROOT, 'sovereign-frontend/src/components/settings/GraphicsPanel.tsx'), 'utf8');
  assert.ok(graphicsPanelSrc.includes('useLiveFps') || SETTINGS_TSX.includes('FpsMeter'), 'settings must show a live fps meter');
  assert.ok(graphicsPanelSrc.includes('settings.graphics.hintLow') && graphicsPanelSrc.includes('settings.graphics.hintMedium') && graphicsPanelSrc.includes('settings.graphics.hintHigh'), 'settings must explain all three levels');
  assert.ok(/เฟรม|fps/.test(graphicsPanelSrc), 'settings must use the word frames/fps in plain language');
});

test('V14-cleanup: useLiveFps ตรงไปตรงมา (ไม่มีตัวส่องคืนค่าซ้ำและไม่มี default export ที่ไม่ใช้)', () => {
  const p = path.join(ROOT, 'sovereign-frontend/src/hooks/useLiveFps.ts');
  const src = fs.readFileSync(p, 'utf8');
  assert.ok(!src.includes('cbRef'), 'useLiveFps must not wrap setFps in a ref mirror');
  assert.ok(!src.includes('export default'), 'useLiveFps must not keep an unused default export');
});

test('V14: ตัววัดเฟรมแยกไฟล์ SSR-safe หยุดนับเมื่อซ่อนและไม่เปลี่ยนระดับเอง', () => {
  const p = path.join(ROOT, 'sovereign-frontend/src/hooks/useLiveFps.ts');
  const c = path.join(ROOT, 'sovereign-frontend/src/components/ui/FpsMeter.tsx');
  assert.ok(fs.existsSync(p) || fs.existsSync(c), 'fps meter hook/component must exist');
  const src = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : fs.readFileSync(c, 'utf8');
  assert.ok(src.includes('requestAnimationFrame'), 'meter must measure with rAF');
  assert.ok(src.includes('document.hidden'), 'meter must not count frames while hidden');
  assert.ok(!src.includes('setGraphicsQuality'), 'meter must never change the level itself');
});

// ── GRAPHICS-V15 (แผนข้อ 6): โหมดประหยัดเมื่อใช้แบตเตอรี่ หยุดเฉพาะฉาก WebGL ──
// ใช้ navigator.getBattery() ถ้ามี (Chrome/Edge) + เหตุการณ์ chargingchange; เบราว์เซอร์ที่ไม่มีต้องไม่พัง
// ห้ามเปลี่ยนระดับกราฟิก (V12/V6 คงเดิม) — แค่หยุด animate ของฉากเหมือน reduced-motion ชั่วคราว
test('V15-cleanup: hook แบต/อยู่นอกจอไม่มี default export ที่ไม่ใช้', () => {
  for (const f of ['useBatterySaver.ts', 'useOnScreen.ts']) {
    const src = readGlass(f);
    assert.ok(!src.includes('export default'), `${f} must not keep an unused default export`);
  }
});

test('V15: ถอดปลั๊กแล้วหยุดเฉพาะฉาก WebGL ไม่เปลี่ยนระดับกราฟิก และไม่มี API แบตก็ไม่พัง', () => {
  const hookPath = path.join(GLASS_DIR, 'useBatterySaver.ts');
  assert.ok(fs.existsSync(hookPath), 'useBatterySaver hook must exist');
  const hook = fs.readFileSync(hookPath, 'utf8');
  assert.ok(hook.includes('getBattery'), 'must use navigator.getBattery when available');
  assert.ok(hook.includes('typeof window') || hook.includes('typeof navigator'), 'must be SSR-safe');
  assert.ok(!hook.includes('setGraphicsQuality'), 'battery saver must never change the graphics level');
  const backdrop = readGlass('ShaderGradientBackdrop.tsx');
  const orb = readGlass('GlassOrb.tsx');
  assert.ok(readGlass('useShaderMotionGates.ts').includes('useBatterySaver'), 'gates hook must consult the battery saver');
  assert.ok(orb.includes('useBatterySaver'), 'orb must consult the battery saver');
});

// ── GRAPHICS-V16 (แผนข้อ 7): แสงเฉียงและตารางสำหรับธีมสว่างเฉพาะระดับสูง ──
// เดิมธีมสว่างยกเว้นแสง V10 ทั้งหมด (display:none) — ต้องมีแสงเฉียงโทนสว่างเห็นได้บนพื้นสว่าง
// ระดับปานกลาง/ต่ำธีมสว่างยังไม่มี (V13 นิ่งเฉพาะธีมมืด) และแสงสว่างห้ามใช้สีขาวล้วนจนจางหาย
test('V16: ธีมสว่างระดับสูงมีแสงเฉียงโทนสว่าง และระดับปานกลาง/ต่ำธีมสว่างยังไม่มี', () => {
  assert.ok(/html\[data-theme='light'\]\[data-graphics='high'\][^\{]*\.page-head::before/.test(CSS) || /html\[data-graphics='high'\]\[data-theme='light'\][^\{]*\.page-head::before/.test(CSS), 'light theme high must get its own head light');
  assert.ok(!/html\[data-graphics='(low|medium)'\]\[data-theme='light'\][^\{]*\.page-head/.test(CSS), 'light theme low/medium must stay without the head light');
  assert.ok(/html\[data-theme='light'\]\[data-graphics='high'\][^\{]*\.page-head::before[^\{]*\{[^}]*display:\s*block/.test(CSS), 'light-theme high override must re-show the head light');
});
