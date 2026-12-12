import './setup-env';
// NEXT1-015 — เส้นอ่านของ ACTUATION (status/rules) ต้องไม่เปิดให้ทุกบัญชีที่ล็อกอิน
//
// ที่มา: ต่อจาก NEXT1-010/011/012/013/014 — ปิดคำถามค้างว่าเส้นอ่านที่ยังเป็น
// `authenticate` อย่างเดียวควรล็อกระดับไหน โดยตรวจผู้เรียกจริงก่อนตัดสิน
//
// หลักฐานการใช้จริง:
// - ไม่พบผู้เรียก `GET /api/actuation/status` หรือ `/rules` จาก frontend
//   (grep `api/actuation` ใน sovereign-frontend/src เจอเฉพาะข้อความ changelog
//   เรื่อง occupancy) และไม่พบใน tools/tests — ไม่มีหน้าเว็บให้พังไม่ว่าจะตัดสินทางไหน
// - ผู้ใช้ของโมดูลนี้คือมนุษย์ที่สั่ง actuator ผ่าน `POST /execute` ซึ่งล็อกเป็น
//   `WRITE_ROLES` (= SUPERADMIN/NODE_ADMIN/OPERATOR) ตั้งแต่ SEC-048 ที่ถอด
//   SITE_ADMIN ออกเพราะอ่านอย่างเดียว + ไม่ตรวจขอบเขตสาขา
// - ข้อมูลในสองเส้นนี้เป็นภาพรวมทั้งระบบไม่จำกัดสาขา: โหมด sandbox/real,
//   ค่า envelope (เกณฑ์แบต/อุณหภูมิ/relay วงจร critical), สถานะ actuator ทุกตัว,
//   occupiedOverride (สถานะ "มีคนอยู่บ้าน" ที่บังคับ), simFailureIds และประวัติคำสั่ง
//
// การตัดสิน: ใช้ `READ_ROLES` (= ชุดเดียวกับ WRITE_ROLES) ไม่ใช่ SUPERADMIN_ONLY
// - คนที่สั่ง actuator ได้ต้องอ่านโหมด/กฎ/สถานะที่ตัวเองสั่งภายใต้กฎนั้นได้
//   (ไม่งั้น OPERATOR สั่งได้แต่เห็นสถานะไม่ได้ = กลับหัวกับสิทธิ์จริง)
// - SUPERADMIN_ONLY ในไฟล์เดียวกันสงวนไว้ให้เส้นเปลี่ยนค่าตั้งค่า (mode, occupancy,
//   simulate-failure, sync-levers) และหน้าเว็บที่ล็อกเฉพาะ SUPERADMIN (NEXT1-012/013)
//   ซึ่งไม่ใช่กรณีของเส้นอ่านนี้
// - SITE_ADMIN (อ่านอย่างเดียวแบบจำกัดสาขาตาม docs/modules/fleet.md), SYSTEM_AI
//   ( AI ห้ามขับเคลื่อน actuator ผ่าน HTTP — strict separation) และ KID โดน 403
//
// พฤติกรรมที่ล็อกไว้ในเทสต์นี้:
// 1. OPERATOR และ NODE_ADMIN อ่าน status/rules ได้ (200)
// 2. SITE_ADMIN, SYSTEM_AI และ KID อ่านไม่ได้ (403) และไม่แตะ service
// 3. SUPERADMIN อ่านได้เหมือนเดิม, ไม่มี token = 401
// 4. เส้นเขียนคงด่านเดิม: execute = WRITE_ROLES, mode = SUPERADMIN_ONLY
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import actuationRoutes from '../src/modules/actuation/actuation.routes';
import { actuationService } from '../src/services/actuation.service';
import { prisma } from '../src/lib/prisma';
import { createTestServer, makeToken, TestServer } from './helpers';

let actuation: TestServer;
let readCalls = 0;
let executeCalls = 0;
let setModeCalls = 0;

before(async () => {
  mock.method(actuationService, 'status', () => {
    readCalls += 1;
    return { mode: 'sandbox', envelope: {}, actuators: [], history: [] };
  });
  mock.method(actuationService, 'envelopeRules', () => {
    readCalls += 1;
    return { rules: [{ id: 'BATTERY_FLOOR', desc: 'ทดสอบ', active: true }] };
  });
  mock.method(actuationService, 'executeCommand', async () => {
    executeCalls += 1;
    return { ok: true, actuatorId: 'load-1', action: 'executed' } as any;
  });
  mock.method(actuationService, 'setMode', () => {
    setModeCalls += 1;
    return { ok: true };
  });
  actuation = await createTestServer((app) => app.use('/api/actuation', actuationRoutes));
});

after(async () => {
  mock.restoreAll();
  await actuation?.close();
  await prisma.$disconnect().catch(() => {});
});

function call(path: string, method: string, role?: string, body?: unknown) {
  return fetch(actuation.baseUrl + '/api/actuation' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(role ? { Authorization: `Bearer ${makeToken(role)}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

for (const role of ['OPERATOR', 'NODE_ADMIN', 'SUPERADMIN']) {
  test(`ACTUATION อ่านได้: ${role} โหลด status/rules ได้ (200)`, async () => {
    const status = await call('/status', 'GET', role);
    assert.equal(status.status, 200, role);
    const rules = await call('/rules', 'GET', role);
    assert.equal(rules.status, 200, role);
  });
}

for (const role of ['SITE_ADMIN', 'SYSTEM_AI', 'KID']) {
  test(`ACTUATION อ่านไม่ได้: ${role} โดน 403 ทั้ง status/rules และไม่แตะ service`, async () => {
    readCalls = 0;
    const status = await call('/status', 'GET', role);
    assert.equal(status.status, 403, role);
    const rules = await call('/rules', 'GET', role);
    assert.equal(rules.status, 403, role);
    assert.equal(readCalls, 0, 'ห้ามอ่านสถานะ actuation โดยไม่ผ่านด่านอ่าน');
  });
}

test('ACTUATION อ่านโดยไม่มี token = 401', async () => {
  const status = await call('/status', 'GET');
  assert.equal(status.status, 401);
  const rules = await call('/rules', 'GET');
  assert.equal(rules.status, 401);
});

test('ACTUATION เขียนคงด่านเดิม: execute ใช้ได้เฉพาะ WRITE_ROLES', async () => {
  for (const role of ['SUPERADMIN', 'NODE_ADMIN', 'OPERATOR']) {
    executeCalls = 0;
    const res = await call('/execute', 'POST', role, { actuatorId: 'load-1', state: 'on' });
    assert.equal(res.status, 200, role);
    assert.equal(executeCalls, 1, role);
  }
  for (const role of ['SITE_ADMIN', 'SYSTEM_AI', 'KID']) {
    executeCalls = 0;
    const res = await call('/execute', 'POST', role, { actuatorId: 'load-1', state: 'on' });
    assert.equal(res.status, 403, role);
    assert.equal(executeCalls, 0, role);
  }
});

test('ACTUATION เขียนคงด่านเดิม: เปลี่ยนโหมดเป็น SUPERADMIN เท่านั้น', async () => {
  for (const role of ['OPERATOR', 'NODE_ADMIN', 'SITE_ADMIN', 'SYSTEM_AI', 'KID']) {
    setModeCalls = 0;
    const res = await call('/mode', 'PUT', role, { mode: 'real' });
    assert.equal(res.status, 403, role);
    assert.equal(setModeCalls, 0, role);
  }
  setModeCalls = 0;
  const res = await call('/mode', 'PUT', 'SUPERADMIN', { mode: 'sandbox' });
  assert.equal(res.status, 200);
  assert.equal(setModeCalls, 1);
});
