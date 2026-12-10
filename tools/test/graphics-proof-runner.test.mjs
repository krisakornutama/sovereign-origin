// GRAPHICS-PROOF-003 — ตัวรันด่านอัตโนมัติ + ด่าน build-stamp (ตราประทับต้นทางของตัวแพ็ก)
// เดิมด่านกราฟิกต้องเปิดแอป/สร้างบัญชี/โชว์หน้าต่างเองหลายขั้น และไม่มีอะไรบอกว่าตัวแพ็กที่วัด
// มาจาก commit ไหน — เสี่ยงวัดแอปเก่าแล้วสรุปว่าโค้ดใหม่ใช้ได้
// เทสต์นี้คุม: (1) ตราประทับต้องตรง HEAD (ยอมเฉพาะ docs-only ที่ขยับหลัง build) (2) รายงานที่แนบ
// ตราประทับไม่ตรงต้องแดง (3) ตัวรันต้องหยุดที่ด่านตราประทับก่อนแตะแอป/บัญชีเมื่อตราไม่ตรง
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkStamp, isDocsOnlyPath } from '../graphics/build-stamp.mjs';
import { parseRunnerArgs, THROTTLE_FLAGS } from '../graphics/run-proof.mjs';
import { checkProof, PROOF_VERSION, STATES } from '../graphics/proof-matrix.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const RUNNER = path.join(ROOT, 'tools/graphics/run-proof.mjs');
const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);

const stamp = (over = {}) => ({ commit: HEAD, dirty: false, builtAt: '2026-12-10T00:00:00.000Z', ...over });

test('build-stamp: ตราตรง HEAD และสะอาดตอน build = ผ่าน', () => {
  const r = checkStamp(stamp(), HEAD, []);
  assert.equal(r.ok, true, JSON.stringify(r.reasons));
});

test('build-stamp: build ตอน tree สกปรก (dirty) ต้องแดง — ไม่รู้ว่าของในแพ็กตรงกับ commit ไหม', () => {
  const r = checkStamp(stamp({ dirty: true }), HEAD, []);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.some((x) => /dirty|สกปรก/.test(x)), JSON.stringify(r.reasons));
});

test('build-stamp: commit ไม่ตรง HEAD และมีไฟล์โค้ดเปลี่ยนระหว่างนั้น = แดง (แพ็กเก่า)', () => {
  const r = checkStamp(stamp({ commit: OLD }), HEAD, ['sovereign-frontend/src/pages/settings.tsx']);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.some((x) => /commit|HEAD/.test(x)), JSON.stringify(r.reasons));
});

test('build-stamp: commit ไม่ตรง HEAD แต่เปลี่ยนเฉพาะ docs/และ .md = ผ่าน (แพ็กไม่เกี่ยว)', () => {
  const r = checkStamp(stamp({ commit: OLD }), HEAD, ['docs/LIVING-QUEUE.md', 'README.md']);
  assert.equal(r.ok, true, JSON.stringify(r.reasons));
  assert.equal(isDocsOnlyPath('docs/evidence/x.png'), true);
  assert.equal(isDocsOnlyPath('tools/graphics/proof.mjs'), false);
  assert.equal(isDocsOnlyPath('sovereign-frontendx/a.ts'), false);
});

test('build-stamp: ตราเสีย (ไม่มี commit / commit ไม่ใช่ sha) = แดง fail-closed', () => {
  assert.equal(checkStamp(null, HEAD, []).ok, false);
  assert.equal(checkStamp({ dirty: false }, HEAD, []).ok, false);
  assert.equal(checkStamp(stamp({ commit: 'short' }), HEAD, []).ok, false);
  assert.equal(checkStamp(stamp(), 'not-a-sha', []).ok, false);
});

test('รายงาน proof ที่แนบ buildStamp ไม่ตรง (ไฟล์โค้ดเปลี่ยน) ต้องแดงที่ buildStamp', () => {
  // ใช้รายงานเปล่า: checkProof จะแดงเรื่องอื่นอยู่แล้ว — ดูเฉพาะจุด buildStamp
  const report = { version: PROOF_VERSION, origin: 'app://localhost', buildStamp: { stamp: stamp({ commit: OLD }), headCommit: HEAD, changedFiles: ['tools/graphics/proof.mjs'] } };
  const result = checkProof(report);
  assert.ok(result.failures.some((f) => f.where === 'buildStamp'), JSON.stringify(result.failures));
});

test('รายงาน proof ที่แนบ buildStamp ตรงต้องไม่มีจุดแดง buildStamp', () => {
  const report = { version: PROOF_VERSION, origin: 'app://localhost', buildStamp: { stamp: stamp(), headCommit: HEAD, changedFiles: [] } };
  const result = checkProof(report);
  assert.ok(!result.failures.some((f) => f.where === 'buildStamp'), JSON.stringify(result.failures));
});

test('ตัวรัน: parseRunnerArgs ค่าเริ่มต้นชี้ตัวแพ็ก dist-bundle และมี flag กัน throttle ครบ', () => {
  const args = parseRunnerArgs([]);
  assert.match(args.app.replace(/\\/g, '/'), /dist-bundle\/win-unpacked\/Sovereign OS\.exe$/);
  assert.equal(args.keepAccount, false);
  assert.equal(args.keepApp, false);
  assert.equal(args.skipStamp, false);
  for (const flag of ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling', '--disable-features=CalculateNativeWinOcclusion']) {
    assert.ok(THROTTLE_FLAGS.includes(flag), flag);
  }
  assert.throws(() => parseRunnerArgs(['--nonsense=1']), /ไม่รู้จัก/);
  assert.throws(() => parseRunnerArgs(['--app']), /--key=value/);
});

test('CLI ตัวรัน: --help exit 0 · แอปปลอมที่ตราไม่ตรง HEAD จริงต้องหยุด exit 1 ก่อนเปิดแอป', () => {
  const help = spawnSync(process.execPath, [RUNNER, '--help'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.match(help.stdout, /graphics-run|ตัวรันด่าน/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'graphics-runner-'));
  try {
    const exeDir = path.join(dir, 'win-unpacked');
    const stampDir = path.join(exeDir, 'resources', 'out');
    fs.mkdirSync(stampDir, { recursive: true });
    fs.writeFileSync(path.join(exeDir, 'Sovereign OS.exe'), 'not-an-exe');
    fs.writeFileSync(path.join(stampDir, 'build-stamp.json'), JSON.stringify({ commit: '0'.repeat(40), dirty: false, builtAt: '2026-12-10T00:00:00.000Z' }));
    const r = spawnSync(process.execPath, [RUNNER, `--app=${path.join(exeDir, 'Sovereign OS.exe')}`], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 1, `${r.stdout}\n${r.stderr}`);
    assert.match(`${r.stdout}\n${r.stderr}`, /build-stamp/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
