import './setup-env';
// NEXT1-014 — เส้นอ่านของ AGENT ต้องไม่เปิดให้ทุกบัญชีที่ล็อกอิน
//
// ที่มา: ต่อจาก NEXT1-010 ที่บันทึกค้างว่า AGENT อ่าน roles/jobs ยังเป็น
// `authenticate` อย่างเดียว "รอคำตัดสินแยก" และแผนหลัง NEXT1-013 ที่สั่ง
// ให้ตรวจผู้เรียกจริงก่อนตัดสิน
//
// หลักฐานการใช้จริงฝั่งหน้าเว็บ:
// - `GET /api/agent/roles` และ `GET /api/agent/jobs` ถูกเรียกโดย hook
//   `components/ai-agent/use-ai-team.ts` ของหน้า `/ai-agent` โดยไม่กรองบทบาท
//   ในตัว hook (ปุ่มเขียนและส่วนคำขออนุมัติกรอง `isSuperadmin` อยู่แล้ว)
// - `AgentBackgroundBadge` (mounted ใน `_app.tsx` ทุกหน้า) poll
//   `GET /api/agent/jobs` เฉพาะเมื่อผู้ใช้มี feature grant `/ai-agent`
//   และหยุดถามถาวรทันทีที่เจอ 403 ครั้งแรก
// - `/ai-agent` ไม่อยู่ใน `ADMIN_PAGES` และไม่ใช่ `adminOnly` ใน feature
//   catalog — เป็นหน้าที่ผู้ใหญ่ (OPERATOR/NODE_ADMIN) เข้าได้ตาม grant
//   จึงใช้ `READ_ROLES` แบบ NEXT1-011 ไม่ใช่ `SUPERADMIN_ONLY` แบบ NEXT1-012
//
// พฤติกรรมที่ล็อกไว้ในเทสต์นี้:
// 1. OPERATOR และ NODE_ADMIN อ่าน roles/jobs/job เดียวได้ (200)
// 2. SITE_ADMIN และ KID อ่านไม่ได้ (403)
// 3. เส้นเขียนทุกเส้นยังเป็น SUPERADMIN เท่านั้น
// 4. SUPERADMIN อ่านและเขียนได้เหมือนเดิม
// 5. การอ่านที่ถูกปฏิเสธไม่แตะ service (ไม่มีการอ่าน DB ของ agent)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import agentRoutes from '../src/modules/agent/agent.routes';
import { prisma } from '../src/lib/prisma';
import { createTestServer, makeToken, mockModel, TestServer } from './helpers';

let server: TestServer;
let readCalls = 0;
let writeCalls = 0;
let findUniqueArgs: any = null;

const headers = (role: string) => ({
  Authorization: `Bearer ${makeToken(role)}`,
  'Content-Type': 'application/json',
});

before(async () => {
  mockModel(prisma as any, 'agentRole', {
    findMany: async () => { readCalls += 1; return [{ id: 'role-1', name: 'เฝ้าระวัง' }]; },
    create: async () => { writeCalls += 1; return { id: 'role-1' }; },
    update: async () => { writeCalls += 1; return { id: 'role-1' }; },
    delete: async () => { writeCalls += 1; return { id: 'role-1' }; },
  });
  mockModel(prisma as any, 'agentJob', {
    findMany: async () => { readCalls += 1; return [{ id: 'job-1', status: 'running' }]; },
    findUnique: async (args: any) => {
      findUniqueArgs = args;
      readCalls += 1;
      return { id: 'job-1', status: 'running', prompt: 'ทดสอบ', result: 'เสร็จ' };
    },
    update: async () => { writeCalls += 1; return { id: 'job-1' }; },
    delete: async () => { writeCalls += 1; return { id: 'job-1' }; },
  });
  server = await createTestServer((app) => app.use('/api/agent', agentRoutes));
});

after(async () => {
  await server?.close();
});

function call(path: string, method: string, role: string, body?: unknown) {
  return fetch(server.baseUrl + path, {
    method,
    headers: headers(role),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

for (const role of ['OPERATOR', 'NODE_ADMIN']) {
  test(`AGENT อ่านอย่างเดียว: ${role} โหลด roles/jobs/job เดียวได้ (200)`, async () => {
    const roles = await call('/api/agent/roles', 'GET', role);
    assert.equal(roles.status, 200);
    const jobs = await call('/api/agent/jobs', 'GET', role);
    assert.equal(jobs.status, 200);
    findUniqueArgs = null;
    const job = await call('/api/agent/jobs/job-1', 'GET', role);
    assert.equal(job.status, 200);
    assert.deepEqual(findUniqueArgs?.where, { id: 'job-1' });
  });
}

for (const role of ['SITE_ADMIN', 'KID']) {
  test(`AGENT อ่านไม่ได้: ${role} โดน 403 ทั้งสามเส้นอ่านและไม่แตะ service`, async () => {
    readCalls = 0;
    writeCalls = 0;
    for (const path of ['/api/agent/roles', '/api/agent/jobs', '/api/agent/jobs/job-1']) {
      const res = await call(path, 'GET', role);
      assert.equal(res.status, 403, path);
    }
    assert.equal(readCalls, 0, 'ห้ามอ่าน DB ของ agent โดยไม่ผ่านด่านอ่าน');
  });
}

for (const role of ['OPERATOR', 'NODE_ADMIN', 'SITE_ADMIN', 'KID']) {
  test(`AGENT เขียนยังล็อกสูงสุด: ${role} สร้าง role และยกเลิกงานไม่ได้ (403)`, async () => {
    writeCalls = 0;
    const create = await call('/api/agent/roles', 'POST', role, { name: 'x', description: 'y', system_prompt: 'z', capability: 'general' });
    assert.equal(create.status, 403);
    const cancel = await call('/api/agent/jobs/job-1/cancel', 'POST', role, {});
    assert.equal(cancel.status, 403);
    const run = await call('/api/agent/roles/role-1/run', 'POST', role, { prompt: 'งาน' });
    assert.equal(run.status, 403);
    assert.equal(writeCalls, 0, 'ห้ามเขียนข้อมูล agent โดยไม่ผ่านด่านผู้ดูแลสูงสุด');
  });
}

test('SUPERADMIN อ่านและเขียนได้เหมือนเดิม', async () => {
  const roles = await call('/api/agent/roles', 'GET', 'SUPERADMIN');
  assert.equal(roles.status, 200);
  const jobs = await call('/api/agent/jobs', 'GET', 'SUPERADMIN');
  assert.equal(jobs.status, 200);
  const job = await call('/api/agent/jobs/job-1', 'GET', 'SUPERADMIN');
  assert.equal(job.status, 200);
  const create = await call('/api/agent/roles', 'POST', 'SUPERADMIN', { name: 'บทบาททดสอบ', description: 'ทดสอบ', system_prompt: 'ทดสอบ', capability: 'general' });
  assert.equal(create.status, 201);
});
