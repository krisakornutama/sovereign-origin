import './setup-env';
// NEXT1-011 — แยกด่านอ่านออกจากด่านเขียนของ VISION และ CODING
//
// ที่มา: หลังเฟส A6 (NEXT1-010) เส้นอ่านของ VISION (known-faces, rule, alerts)
// และ CODING (jobs) ถูกปิดเป็น SUPERADMIN เท่ากับเส้นเขียน
// แต่หน้าเว็บจริงเรียกสองเส้นนี้แบบอ่านอย่างเดียวโดยบัญชีที่ล็อกอินอยู่:
// - `/vision` (`sovereign-frontend/src/pages/vision.tsx`) โหลดใบหน้า/กฎ/
//   แจ้งเตือนทุกครั้งที่เปิดหน้า หน้าเว็บไม่มีการกรองบทบาทเลย — เงื่อนไขการ
//   เห็นเมนูมาจาก feature grant ของแต่ละคน (`useFeatureStore`/`Sidebar`)
// - ลิ้นชักงานของ Coding IDE (`use-coding-jobs.ts`) poll `GET /api/coding/jobs`
//   ทุก 4 วินาทีโดยไม่มีเงื่อนไขบทบาท ส่วนปุ่มเขียนซ่อน/ปิดไว้ให้ SUPERADMIN อยู่แล้ว
//   (`startCoding`/`deleteCodingJob` เช็ก `isSuperadmin` ก่อนเรียก API)
//
// พฤติกรรมที่ล็อกไว้ในเทสต์นี้:
// 1. OPERATOR และ NODE_ADMIN อ่าน VISION/CODING ได้ (200)
// 2. กดเขียนยังโดน 403 (เพิ่ม/ลบใบหน้า, แก้กฎ, ตรวจ, เคลียร์แจ้งเตือน,
//    สร้าง/ลบงาน, apply, suggest)
// 3. บัญชีที่อ่านไม่ได้ (KID) ยังโดน 403 ทั้งอ่านและเขียน
// 4. SUPERADMIN อ่านและเขียนได้เหมือนเดิม
// 5. `/honeypot` ยังเป็น SUPERADMIN เท่านั้นสำหรับทุกบทบาทอื่น (อ่านอย่างเดียว
//    ไม่ได้แปลว่าเปิดทุกเส้นอ่าน — เส้นนี้ตั้งใจล็อกแคบไว้ก่อนเฟส A6)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import visionRuleRoutes from '../src/modules/vision/vision-rule.routes';
import codingRoutes from '../src/modules/coding/coding.routes';
import { prisma as visionPrisma } from '../src/services/vision-rule.service';
import { createTestServer, makeToken, mockModel, TestServer } from './helpers';

let vision: TestServer;
let coding: TestServer;

let visionWriteCalls = 0;
let codingWriteCalls = 0;

const headers = (role: string) => ({
  Authorization: `Bearer ${makeToken(role)}`,
  'Content-Type': 'application/json',
});

before(async () => {
  mockModel(visionPrisma, 'knownFace', {
    findMany: async () => [{ id: 'face-1', name: 'พ่อ' }],
    create: async (args: any) => { visionWriteCalls += 1; return { id: 'face-1', ...args.data }; },
    delete: async () => { visionWriteCalls += 1; return { id: 'face-1' }; },
  });
  mockModel(visionPrisma, 'visionRule', {
    findFirst: async () => ({ id: 1, enabled: true, interval_min: 10, confidence_min: 0.7 }),
    update: async (args: any) => { visionWriteCalls += 1; return { id: 1, ...args.data }; },
  });
  mockModel(visionPrisma, 'visionAlert', {
    findMany: async () => [],
    update: async () => { visionWriteCalls += 1; return { id: 'alert-1' }; },
  });
  mockModel(visionPrisma, 'codingJob', {
    findMany: async () => [{ id: 'job-1', status: 'done' }],
    create: async () => { codingWriteCalls += 1; return { id: 'job-1' }; },
    delete: async () => { codingWriteCalls += 1; return { id: 'job-1' }; },
  });

  vision = await createTestServer((app) => app.use('/api/vision', visionRuleRoutes));
  coding = await createTestServer((app) => app.use('/api/coding', codingRoutes));
});

after(async () => {
  await Promise.all([vision?.close(), coding?.close()]);
});

function call(base: string, path: string, method: string, role: string, body?: unknown) {
  return fetch(base + path, {
    method,
    headers: headers(role),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

for (const role of ['OPERATOR', 'NODE_ADMIN']) {
  test(`VISION อ่านอย่างเดียว: ${role} โหลดใบหน้า/กฎ/แจ้งเตือนได้ (200)`, async () => {
    const faces = await call(vision.baseUrl, '/api/vision/known-faces', 'GET', role);
    assert.equal(faces.status, 200);
    const rule = await call(vision.baseUrl, '/api/vision/rule', 'GET', role);
    assert.equal(rule.status, 200);
    const alerts = await call(vision.baseUrl, '/api/vision/alerts', 'GET', role);
    assert.equal(alerts.status, 200);
  });

  test(`CODING อ่านอย่างเดียว: ${role} โหลดรายการงานได้ (200)`, async () => {
    const jobs = await call(coding.baseUrl, '/api/coding/jobs', 'GET', role);
    assert.equal(jobs.status, 200);
    const data: any = await jobs.json();
    assert.ok(Array.isArray(data.jobs));
  });
}

for (const role of ['OPERATOR', 'NODE_ADMIN']) {
  test(`VISION เขียน: ${role} เพิ่ม/ลบใบหน้า แก้กฎ ตรวจ เคลียร์แจ้งเตือนไม่ได้ (403)`, async () => {
    visionWriteCalls = 0;
    const add = await call(vision.baseUrl, '/api/vision/known-faces', 'POST', role, { name: 'คนทดสอบ' });
    assert.equal(add.status, 403);
    const del = await call(vision.baseUrl, '/api/vision/known-faces/face-1', 'DELETE', role);
    assert.equal(del.status, 403);
    const rule = await call(vision.baseUrl, '/api/vision/rule', 'PUT', role, { enabled: false });
    assert.equal(rule.status, 403);
    const check = await call(vision.baseUrl, '/api/vision/check', 'POST', role, {});
    assert.equal(check.status, 403);
    const clear = await call(vision.baseUrl, '/api/vision/alerts/alert-1/clear', 'POST', role, {});
    assert.equal(clear.status, 403);
    assert.equal(visionWriteCalls, 0, 'ห้ามเรียก service เขียนของ VISION โดยไม่ผ่านด่านผู้ดูแล');
  });

  test(`CODING เขียน: ${role} สร้าง/ลบงาน apply suggest ไม่ได้ (403)`, async () => {
    codingWriteCalls = 0;
    const create = await call(coding.baseUrl, '/api/coding/jobs', 'POST', role, { task: 'เขียนโค้ดทดสอบ' });
    assert.equal(create.status, 403);
    const del = await call(coding.baseUrl, '/api/coding/jobs/job-1', 'DELETE', role);
    assert.equal(del.status, 403);
    const apply = await call(coding.baseUrl, '/api/coding/jobs/job-1/apply', 'POST', role, {});
    assert.equal(apply.status, 403);
    const suggest = await call(coding.baseUrl, '/api/coding/suggest', 'POST', role, { task: 'งาน', summary: 'ผล' });
    assert.equal(suggest.status, 403);
    assert.equal(codingWriteCalls, 0, 'ห้ามเรียก service เขียนของ CODING โดยไม่ผ่านด่านผู้ดูแล');
  });
}

test('บทบาทที่อ่านไม่ได้ (KID) โดน 403 ทั้งอ่านและเขียนของ VISION/CODING', async () => {
  visionWriteCalls = 0;
  codingWriteCalls = 0;
  assert.equal((await call(vision.baseUrl, '/api/vision/known-faces', 'GET', 'KID')).status, 403);
  assert.equal((await call(vision.baseUrl, '/api/vision/rule', 'GET', 'KID')).status, 403);
  assert.equal((await call(vision.baseUrl, '/api/vision/alerts', 'GET', 'KID')).status, 403);
  assert.equal((await call(coding.baseUrl, '/api/coding/jobs', 'GET', 'KID')).status, 403);
  assert.equal((await call(vision.baseUrl, '/api/vision/known-faces', 'POST', 'KID', { name: 'ทดสอบ' })).status, 403);
  assert.equal((await call(coding.baseUrl, '/api/coding/jobs', 'POST', 'KID', { task: 'ทดสอบ' })).status, 403);
  assert.equal(visionWriteCalls, 0);
  assert.equal(codingWriteCalls, 0);
});

test('SUPERADMIN อ่านและเขียน VISION/CODING ได้เหมือนเดิม', async () => {
  visionWriteCalls = 0;
  codingWriteCalls = 0;
  assert.equal((await call(vision.baseUrl, '/api/vision/known-faces', 'GET', 'SUPERADMIN')).status, 200);
  assert.equal((await call(vision.baseUrl, '/api/vision/known-faces', 'POST', 'SUPERADMIN', { name: 'พ่อ' })).status, 201);
  assert.equal(visionWriteCalls, 1);
  assert.equal((await call(coding.baseUrl, '/api/coding/jobs', 'GET', 'SUPERADMIN')).status, 200);
  assert.equal((await call(coding.baseUrl, '/api/coding/jobs/job-1', 'DELETE', 'SUPERADMIN')).status, 200);
  assert.equal(codingWriteCalls, 1);
});

test('/honeypot ยังล็อกแคบ: OPERATOR/NODE_ADMIN อ่านไม่ได้ (403) SUPERADMIN อ่านได้ (200)', async () => {
  assert.equal((await call(vision.baseUrl, '/api/vision/honeypot', 'GET', 'OPERATOR')).status, 403);
  assert.equal((await call(vision.baseUrl, '/api/vision/honeypot', 'GET', 'NODE_ADMIN')).status, 403);
  assert.equal((await call(vision.baseUrl, '/api/vision/honeypot', 'GET', 'SUPERADMIN')).status, 200);
});
