// DEPSEC-001 — ประตู audit: production dependencies ต้องไม่มีช่องโหว่ high/critical
// เดิม: npm audit ฝั่ง production มี high ทั้ง frontend (ws ผ่าน socket.io-client) และ core (ws ผ่าน socket.io)
// แก้ให้แดงก่อนแก้: รัน npm audit --omit=dev ใน sovereign-frontend และ sovereign-os/core-api
// แล้ว assert high+critical = 0 ทั้งสองฝั่ง (moderat/dev-tooling ใน electron-builder/c8 ไม่ใช่เกณฑ์ปิดรอบนี้
// แต่จะรายงานตัวเลขจริงไว้ใน queue entry)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

function auditProd(relDir) {
  const cwd = path.join(ROOT, relDir);
  const r = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
    cwd, encoding: 'utf8', timeout: 120000, windowsHide: true, shell: true,
  });
  const out = String(r.stdout || '');
  assert.ok(out.trim(), `npm audit ไม่ได้ผล (${relDir}): ${r.error ? r.error.message : 'empty stdout'}`);
  const data = JSON.parse(out);
  return data?.metadata?.vulnerabilities || {};
}

test('frontend production: ไม่มี high/critical', () => {
  const v = auditProd('sovereign-frontend');
  assert.equal((v.high || 0) + (v.critical || 0), 0, `frontend prod vulns=${JSON.stringify(v)}`);
});

test('core-api production: ไม่มี high/critical', () => {
  const v = auditProd('sovereign-os/core-api');
  assert.equal((v.high || 0) + (v.critical || 0), 0, `core prod vulns=${JSON.stringify(v)}`);
});
