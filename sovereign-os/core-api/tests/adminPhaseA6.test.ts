import './setup-env';
// เฟส A6 — จุดที่เขียนไว้ว่าเฉพาะผู้ดูแล แต่ยังไม่มีด่านบังคับจริง
//
// เทสต์นี้พิสูจน์พฤติกรรม ไม่ใช่คำในคอมเมนต์: ยิงเส้นทางที่สั่งงานหรืออ่านข้อมูล
// ระดับผู้ดูแลด้วยบัญชีผู้ใช้ธรรมดา (OPERATOR) ต้องถูกปฏิเสธ 403 และ service
// ใต้เส้นทางต้องไม่ถูกเรียกเลย. บัญชี SUPERADMIN ต้องเข้าได้เหมือนเดิม
// (กันการแก้ที่ล็อกผู้ดูแลจริงออกจากระบบของตัวเอง)
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import securityRoutes from '../src/modules/security/security.routes';
import visionRuleRoutes from '../src/modules/vision/vision-rule.routes';
import codingRoutes from '../src/modules/coding/coding.routes';
import governorRoutes from '../src/modules/governor/governor.routes';
import { agentActions } from '../src/services/agent-actions.service';
import * as visionService from '../src/services/vision-rule.service';
import { prisma as visionPrisma } from '../src/services/vision-rule.service';
import { governorService } from '../src/services/governor.service';
import { codingAgent } from '../src/services/coding-agent.service';
import { createTestServer, makeToken, mockModel, TestServer } from './helpers';

let security: TestServer;
let vision: TestServer;
let coding: TestServer;
let governor: TestServer;

let firewallCalls = 0;
let visionCalls = 0;
let codingCalls = 0;

const OPERATOR = { Authorization: `Bearer ${makeToken('OPERATOR')}`, 'Content-Type': 'application/json' };
const ADMIN = { Authorization: `Bearer ${makeToken('SUPERADMIN')}`, 'Content-Type': 'application/json' };

before(async () => {
  mock.method(agentActions, 'executeAction', async () => {
    firewallCalls += 1;
    return { status: 'executed', result: 'ok' };
  });
  // ตั้งใจไม่ mock ฟังก์ชันของ service โดยตรง: โมดูล ESM ที่ import แบบ named binding
  // มองไม่เห็นการสลับที่ทำในเทสต์ (mock.method ผูกกับ object ของโมดูล ไม่ใช่ตัวแปรใน route)
  // จึงนับการเรียกที่ชั้น Prisma แทน — route ผ่านด่านแล้วเท่านั้นที่จะแตะชั้นนี้
  mockModel(visionPrisma, 'knownFace', {
    create: async (args: any) => { visionCalls += 1; return { id: 'face-1', ...args.data }; },
    delete: async () => { visionCalls += 1; return { id: 'face-1' }; },
  });
  mockModel(visionPrisma, 'visionRule', {
    update: async (args: any) => { visionCalls += 1; return { id: 1, ...args.data }; },
    findFirst: async () => ({ id: 1, enabled: true, interval_min: 10, confidence_min: 0.7 }),
  });
  mockModel(visionPrisma, 'codingJob', {
    create: async () => { codingCalls += 1; return { id: 'job-1' }; },
    delete: async () => { codingCalls += 1; return { id: 'job-1' }; },
    findMany: async () => [],
  });
  // governor cycle ไม่ควรแตะ DB ในเทสต์นี้เลย — ถ้า OPERATOR หลุดด่านได้ ตัวนับจะไม่เพิ่ม
  // แต่สถานะตอบกลับจะไม่ใช่ 403 จึงยังจับช่องรั่วได้ด้วยเลขสถานะเพียงอย่างเดียว
  void visionService;
  void governorService;
  void codingAgent;

  security = await createTestServer((app) => app.use('/api/security', securityRoutes));
  vision = await createTestServer((app) => app.use('/api/vision', visionRuleRoutes));
  coding = await createTestServer((app) => app.use('/api/coding', codingRoutes));
  governor = await createTestServer((app) => app.use('/api/governor', governorRoutes));
});

after(async () => {
  mock.restoreAll();
  await Promise.all([security?.close(), vision?.close(), coding?.close(), governor?.close()]);
});

function call(base: string, path: string, method: string, headers: Record<string, string>, body?: unknown) {
  return fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

test('ไฟร์วอลล์: OPERATOR สั่ง block/unblock IP ไม่ได้ (403) และไม่แตะ service', async () => {
  firewallCalls = 0;
  const blocked = await call(security.baseUrl, '/api/security/firewall/block', 'POST', OPERATOR, { ip: '203.0.113.9' });
  assert.equal(blocked.status, 403);
  const unblocked = await call(security.baseUrl, '/api/security/firewall/unblock', 'POST', OPERATOR, { ip: '203.0.113.9' });
  assert.equal(unblocked.status, 403);
  assert.equal(firewallCalls, 0, 'ห้ามเรียก executeAction โดยไม่ผ่านด่านผู้ดูแล');
});

test('ไฟร์วอลล์: SUPERADMIN ยังสั่ง block IP ได้เหมือนเดิม (200)', async () => {
  firewallCalls = 0;
  const res = await call(security.baseUrl, '/api/security/firewall/block', 'POST', ADMIN, { ip: '203.0.113.9' });
  assert.equal(res.status, 200);
  assert.equal(firewallCalls, 1);
});

test('VISION: OPERATOR เพิ่ม/ลบใบหน้าและแก้กฎเฝ้าระวังไม่ได้ (403)', async () => {
  visionCalls = 0;
  const add = await call(vision.baseUrl, '/api/vision/known-faces', 'POST', OPERATOR, { name: 'คนแปลกหน้า' });
  assert.equal(add.status, 403);
  const del = await call(vision.baseUrl, '/api/vision/known-faces/face-1', 'DELETE', OPERATOR);
  assert.equal(del.status, 403);
  const rule = await call(vision.baseUrl, '/api/vision/rule', 'PUT', OPERATOR, { enabled: false });
  assert.equal(rule.status, 403);
  assert.equal(visionCalls, 0, 'ห้ามเรียก service ของ VISION โดยไม่ผ่านด่านผู้ดูแล');
});

test('VISION: SUPERADMIN ยังเพิ่มใบหน้าได้ (201)', async () => {
  visionCalls = 0;
  const res = await call(vision.baseUrl, '/api/vision/known-faces', 'POST', ADMIN, { name: 'พ่อ' });
  assert.equal(res.status, 201);
  assert.equal(visionCalls, 1);
});

test('CODING: OPERATOR สร้างและลบงานเขียนโค้ดไม่ได้ (403)', async () => {
  codingCalls = 0;
  const create = await call(coding.baseUrl, '/api/coding/jobs', 'POST', OPERATOR, { task: 'เขียนโค้ดทดสอบ' });
  assert.equal(create.status, 403);
  const del = await call(coding.baseUrl, '/api/coding/jobs/job-1', 'DELETE', OPERATOR);
  assert.equal(del.status, 403);
  assert.equal(codingCalls, 0, 'ห้ามเรียก service ของ CODING โดยไม่ผ่านด่านผู้ดูแล');
});

test('GOVERNOR: OPERATOR สั่งรันรอบ governor ไม่ได้ (403)', async () => {
  codingCalls = 0;
  const res = await call(governor.baseUrl, '/api/governor/cycle', 'POST', OPERATOR);
  assert.equal(res.status, 403);
  // สถานะ 403 คือหลักฐานของด่าน — service ใต้เส้นทางเป็นฟังก์ชันโมดูล แทนที่ไม่ได้ในเทสต์นี้
});
