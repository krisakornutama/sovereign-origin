// DEPSEC-004 — ด่าน audit ต้องครอบทุก manifest ที่รันโค้ดจริง ไม่เว้นจุดที่ไม่มี lock เดิม
// ตัดสินขอบเขต (13 ธ.ค. 69, หลักฐานสดใน LIVING-QUEUE):
//   root             — ไม่มี dependencies เลย ไม่มี lock ก็ audit ไม่ได้ (ENOLOCK):
//                      สร้าง lockfile ว่าง (packages[""] อย่างเดียว) เพื่อให้ audit ตอบ 0
//                      และเทสต์นี้ล็อกว่า root ต้องไม่มี deps ใหม่โดยไม่ผ่านด่าน
//   agent-runner     — ใช้เฉพาะ node: stdlib ไม่มี dependencies: สร้าง lock ว่างเช่นกัน
//                      (กัน ENOLOCK เงียบ ๆ) + ล็อกว่า deps ว่าง
//   .opencode        — มี @opencode-ai/plugin จริง (เดิม gitignore ทั้ง manifest+lock
//                      และ audit พัง 3 critical/3 high): อัน-ignore เฉพาะ package.json
//                      + package-lock.json ให้ขึ้น git, อัปเกรด plugin 1.19.6 + overrides
//                      (cross-spawn/zod/effect) ให้ audit ทั้งชุด = 0 แล้วล็อกไว้
// ห้ามลบการตัดสินนี้โดยไม่แทนด้วยหลักฐานใหม่ — ถ้าเพิ่ม dependency ในจุดที่ตัดสินว่า
// "ว่าง" เทสต์นี้ต้องแดงก่อน แล้วค่อยตัดสินใหม่พร้อมหลักฐาน
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function readJson(p) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
}
function audit(relDir) {
  const r = spawnSync('npm', ['audit', '--json'], {
    cwd: path.join(ROOT, relDir), encoding: 'utf8', timeout: 180000, shell: true, windowsHide: true,
  });
  const out = String(r.stdout || '');
  const start = out.indexOf('{');
  assert.ok(start >= 0, `npm audit ไม่คืน JSON (${relDir}): ${String(r.stderr || '').slice(0, 200)}`);
  return JSON.parse(out.slice(start));
}
function assertZeroDeps(relDir, label, lockRel) {
  const pkg = readJson(path.join(relDir, 'package.json'));
  assert.equal(Object.keys(pkg.dependencies || {}).length, 0, `${label}: ห้ามมี dependencies — เพิ่มแล้วต้องตัดสินขอบเขตใหม่พร้อมหลักฐาน`);
  assert.equal(Object.keys(pkg.devDependencies || {}).length, 0, `${label}: ห้ามมี devDependencies — เพิ่มแล้วต้องตัดสินขอบเขตใหม่พร้อมหลักฐาน`);
  assert.ok(pkg.overrides === undefined || Object.keys(pkg.overrides).length === 0, `${label}: ห้ามมี overrides ทั้งที่ไม่มี deps`);
  const lock = readJson(lockRel);
  assert.equal(lock.lockfileVersion, 3, `${label}: lock ต้องเป็น v3`);
  const pkgs = Object.keys(lock.packages || {}).filter((k) => k !== '');
  assert.equal(pkgs.length, 0, `${label}: lock ต้องว่างจริง (มีแต่ root) — เจอ ${pkgs.join(', ')}`);
  const data = audit(relDir);
  const v = data.metadata?.vulnerabilities || {};
  assert.equal(v.total || 0, 0, `${label}: audit ต้อง = 0: ${JSON.stringify(v)}`);
}

test('DEPSEC-004 root: ไม่มี dependencies และ audit = 0 (lock ว่างที่ commit ไว้)', () => {
  assertZeroDeps('.', 'root', 'package-lock.json');
});

test('DEPSEC-004 agent-runner: ใช้ stdlib ล้วน ไม่มี dependencies และ audit = 0', () => {
  assertZeroDeps('sovereign-os/agent-runner', 'agent-runner', 'sovereign-os/agent-runner/package-lock.json');
});

test('DEPSEC-004 .opencode: plugin ถูก pin และ audit ทั้งชุด = 0', () => {
  const pkg = readJson('.opencode/package.json');
  const lock = readJson('.opencode/package-lock.json');
  const direct = (pkg.dependencies || {})['@opencode-ai/plugin'];
  assert.ok(direct, '.opencode ต้องประกาศ @opencode-ai/plugin');
  assert.ok(!/^[~^><=*]/.test(direct), `.opencode ต้อง pin รุ่นตรง ๆ (เจอ ${direct}) กัน lock เลื่อนเงียบ`);
  const entry = lock.packages?.['node_modules/@opencode-ai/plugin'];
  assert.ok(entry?.version, 'lock ต้องมี @opencode-ai/plugin');
  assert.equal(entry.version, direct, 'lock version ต้องตรง manifest ที่ pin');
  // overrides ที่ปิด advisory ต้องอยู่จริงและตรงรุ่นใน lock
  for (const name of ['cross-spawn', 'zod', 'effect']) {
    assert.ok(pkg.overrides?.[name], `.opencode ต้องมี override ${name}`);
    const e = lock.packages?.[`node_modules/${name}`];
    assert.ok(e?.version, `.opencode lock ต้องมี ${name}`);
  }
  const data = audit('.opencode');
  const v = data.metadata?.vulnerabilities || {};
  assert.equal(v.total || 0, 0, `.opencode: audit ต้อง = 0: ${JSON.stringify(v)}`);
});

test('DEPSEC-004 .opencode: manifest+lock ไม่ถูก gitignore (ต้องขึ้น git ให้ CI ตรวจได้)', () => {
  const gi = fs.readFileSync(path.join(ROOT, '.opencode/.gitignore'), 'utf8');
  const lines = gi.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  assert.ok(!lines.includes('package.json'), '.opencode/.gitignore ห้าม ignore package.json');
  assert.ok(!lines.includes('package-lock.json'), '.opencode/.gitignore ห้าม ignore package-lock.json');
  assert.ok(lines.includes('node_modules'), '.opencode/.gitignore ต้องยัง ignore node_modules');
});
