// C1 — offline install bundle: manifest ต้องจับการแก้ไขได้ และ hash ต้องซ้ำได้
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BUNDLE_PACKAGES,
  ROOT,
  buildPackageEntry,
  hashTree,
  verifyBundle,
} from '../offline-bundle.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'sovereign-offline-'));
}

test('hashTree ซ้ำได้ และเปลี่ยนเมื่อไฟล์เปลี่ยน', () => {
  const dir = tempDir();
  try {
    fs.mkdirSync(path.join(dir, 'a'));
    fs.writeFileSync(path.join(dir, 'a', 'x.txt'), 'one');
    fs.writeFileSync(path.join(dir, 'b.txt'), 'two');
    const h1 = hashTree(dir);
    const h2 = hashTree(dir);
    assert.deepEqual(h1, h2, 'hash ของโฟลเดอร์เดิมต้องเท่ากันทุกครั้ง');
    assert.equal(h1.count, 2);
    assert.equal(h1.bytes, 6);
    fs.writeFileSync(path.join(dir, 'a', 'x.txt'), 'one!');
    const h3 = hashTree(dir);
    assert.notEqual(h3.sha256, h1.sha256, 'แก้ไฟล์แล้ว hash ต้องเปลี่ยน');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('hashTree ของโฟลเดอร์ที่ไม่มีอยู่ = ศูนย์ ไม่ throw', () => {
  const h = hashTree(path.join(os.tmpdir(), 'sovereign-does-not-exist-' + Date.now()));
  assert.equal(h.count, 0);
  assert.equal(h.bytes, 0);
});

test('verifyBundle: manifest ตรง = ไม่มีปัญหา', () => {
  const packageJson = Buffer.from('{"name":"x","version":"1.0.0"}');
  const lock = Buffer.from('{"lockfileVersion":3}');
  const cache = { count: 3, bytes: 30, sha256: 'abc' };
  const manifest = { package: 'x', cache, packages: { x: buildPackageEntry({ packageJson, lock }) } };
  assert.deepEqual(verifyBundle({ manifest, packageJson, lock, cache }), []);
});

test('verifyBundle: cache หรือ lock ถูกแก้ = รายงานปัญหา', () => {
  const packageJson = Buffer.from('{"name":"x"}');
  const lock = Buffer.from('{"lockfileVersion":3}');
  const cache = { count: 3, bytes: 30, sha256: 'abc' };
  const manifest = { package: 'x', cache, packages: { x: buildPackageEntry({ packageJson, lock }) } };
  const tampered = verifyBundle({ manifest, packageJson, lock, cache: { ...cache, sha256: 'zzz' } });
  assert.equal(tampered.length, 1);
  assert.match(tampered[0], /cache/);
  const stale = verifyBundle({ manifest, packageJson, lock: Buffer.from('{"changed":1}'), cache });
  assert.equal(stale.length, 1);
  assert.match(stale[0], /lock/);
});

test('แพ็กที่ต้องมีถุง: frontend + core-api และมี lockfile จริง', () => {
  assert.deepEqual(BUNDLE_PACKAGES, ['sovereign-frontend', 'sovereign-os/core-api']);
  for (const pkg of BUNDLE_PACKAGES) {
    assert.ok(fs.existsSync(path.join(ROOT, pkg, 'package-lock.json')), `${pkg} ไม่มี package-lock.json`);
    assert.ok(fs.existsSync(path.join(ROOT, pkg, 'package.json')), `${pkg} ไม่มี package.json`);
  }
});
