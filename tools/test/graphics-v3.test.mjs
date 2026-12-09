// GRAPHICS-V3 — ชั้นกราฟิก futuristic ของแอป desktop
// คุมพฤติกรรม: โทเคน/คลาสใหม่ต้องมีจริง, ใช้ตัวแปรสี (ไม่ hardcode), เคารพ reduced-motion,
// ไม่เพิ่ม dependency, และหน้าจอหลัก (dashboard/Sidebar) ใช้คลาสใหม่จริง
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

test('โทเคนใหม่ของ GRAPHICS-V3 อยู่ใน :root', () => {
  for (const token of ['--fx-grid-line', '--fx-grain-opacity', '--fx-scan', '--fx-sweep-duration']) {
    assert.ok(CSS.includes(token), `missing token ${token}`);
  }
});

test('คลาสใหม่ครบ: fx-grid, fx-grain, fx-scan, edge-dual, hud-brackets, ping-dot, nav-rail, readout', () => {
  for (const cls of ['.fx-grid', '.fx-grain', '.fx-scan', '.edge-dual', '.hud-brackets', '.ping-dot', '.nav-rail', '.readout']) {
    assert.ok(CSS.includes(cls), `missing class ${cls}`);
  }
});

test('มี keyframes สำหรับ sweep และ ping', () => {
  assert.ok(/@keyframes\s+fx-sweep/.test(CSS), 'missing @keyframes fx-sweep');
  assert.ok(/@keyframes\s+fx-ping/.test(CSS), 'missing @keyframes fx-ping');
});

test('เคารพ prefers-reduced-motion: ปิด sweep/ping', () => {
  const reduceBlocks = CSS.split('@media (prefers-reduced-motion: reduce)').slice(1).join('\n');
  assert.ok(reduceBlocks.length > 0, 'no reduced-motion block');
  assert.ok(/fx-sweep|fx-ping|animation:\s*none/.test(reduceBlocks), 'reduced-motion does not stop fx animations');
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

test('dashboard ใช้คลาสใหม่จริง', () => {
  assert.ok(DASH.includes('hud-brackets'), 'dashboard missing hud-brackets');
  assert.ok(DASH.includes('edge-dual'), 'dashboard missing edge-dual');
  assert.ok(DASH.includes('ping-dot'), 'dashboard missing ping-dot');
  assert.ok(DASH.includes('fx-scan'), 'dashboard missing fx-scan');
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
