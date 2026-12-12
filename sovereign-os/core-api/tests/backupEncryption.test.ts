// SEC-AUDIT-001 — backup ต้องเข้ารหัสที่พัก และถอดกลับได้จริง
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  encryptBackupBuffer,
  decryptBackupBuffer,
  backupKeyFingerprint,
  loadOrCreateBackupKey,
  BACKUP_ENC_SUFFIX,
} from '../src/services/backup.service';

const KEY = Buffer.alloc(32, 7);

test('roundtrip: เข้ารหัสแล้วถอดกลับได้เนื้อหาเดิมทุกไบต์', () => {
  const plain = Buffer.from('-- PostgreSQL database dump\nCREATE TABLE x(id int);\n', 'utf8');
  const enc = encryptBackupBuffer(plain, KEY);
  assert.ok(enc.length > plain.length);
  assert.deepEqual(decryptBackupBuffer(enc, KEY), plain);
});

test('ไฟล์ที่เข้ารหัสต้องมี magic SOBACK1 และไม่เห็นเนื้อหาต้นฉบับ', () => {
  const plain = Buffer.from('SECRET-ROW-12345', 'utf8');
  const enc = encryptBackupBuffer(plain, KEY);
  assert.equal(enc.subarray(0, 7).toString('ascii'), 'SOBACK1');
  assert.ok(!enc.includes(plain), 'ciphertext ต้องไม่มี plaintext ฝังอยู่');
});

test('แก้ ciphertext 1 ไบต์ → ถอดไม่ได้ (auth tag จับได้)', () => {
  const enc = encryptBackupBuffer(Buffer.from('data'), KEY);
  enc[enc.length - 1] = enc[enc.length - 1] ^ 0xff;
  assert.throws(() => decryptBackupBuffer(enc, KEY));
});

test('กุญแจผิดตัว → ถอดไม่ได้', () => {
  const enc = encryptBackupBuffer(Buffer.from('data'), KEY);
  assert.throws(() => decryptBackupBuffer(enc, Buffer.alloc(32, 9)));
});

test('ไฟล์ที่ไม่ใช่รูปแบบเรา → ปฏิเสธชัดเจน', () => {
  assert.throws(() => decryptBackupBuffer(Buffer.alloc(64, 1), KEY), /ไม่ใช่ไฟล์ backup/);
});

test('กุญแจ: สร้างครั้งแรกเป็น hex 64 ตัว และอ่านซ้ำได้ตัวเดิม', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sovereign-backup-key-'));
  const file = path.join(dir, 'backup-key');
  try {
    const k1 = loadOrCreateBackupKey(file);
    assert.equal(k1.length, 32);
    assert.match(fs.readFileSync(file, 'utf8').trim(), /^[0-9a-f]{64}$/);
    const k2 = loadOrCreateBackupKey(file);
    assert.deepEqual(k1, k2);
    assert.equal(backupKeyFingerprint(k1), backupKeyFingerprint(k2));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('กุญแจไฟล์เสียรูป → throw ไม่สร้างทับ', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sovereign-backup-key-'));
  const file = path.join(dir, 'backup-key');
  try {
    fs.writeFileSync(file, 'not-a-key');
    assert.throws(() => loadOrCreateBackupKey(file), /ผิดรูป/);
    assert.equal(fs.readFileSync(file, 'utf8'), 'not-a-key');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('นามสกุลไฟล์เข้ารหัสคือ .enc ต่อท้าย .sql.gz', () => {
  assert.equal(BACKUP_ENC_SUFFIX, '.enc');
});
