import './setup-env';
// NEXT1-012 — เส้นอ่านของหน้า /system ต้องเป็น SUPERADMIN เท่านั้น
//
// ที่มา: ตรวจการเรียกใช้จริงจากหน้าเว็บ — `pages/system.tsx` poll ทุก 10 วิ:
//   GET /api/system/processes, GET /api/system/services
// และ `components/system/RouterCard.tsx` (ใช้เฉพาะในหน้า /system) poll ทุก 15 วิ:
//   GET /api/system/wan, GET /api/system/wan/sim
// พร้อมปุ่มกด POST /api/system/wan/check และ /wan/speedtest
// ส่วน GET /api/system/wan/devices ไม่มีการเรียกจากหน้าเว็บฝั่ง frontend เลย
// (มีเฉพาะ route + service) — เป็นเส้นสแกน LAN แบบสั่งครั้งเดียว
//
// การตัดสินใจ (NEXT1-012):
// หน้า /system เองถูกประกาศเฉพาะ SUPERADMIN ไว้แล้วทั้งสามชั้น:
//   - `_app.tsx` ADMIN_PAGES มี '/system' (สมาชิกเห็น NoAccessScreen)
//   - feature catalog หมาย '/system' เป็น adminOnly (ไม่เปิดให้สมาชิกเด็ดขาด)
//   - ตาราง process ในหน้าเดียวกันเขียนชัดว่าเฉพาะ SUPERADMIN ปุ่ม Kill เป็น
//     โชว์เฉพาะ SUPERADMIN และเส้นเขียน kill/reboot/admin-password ล็อกอยู่แล้ว
// ดังนั้นเส้นอ่านทั้งแปดเส้นใต้หน้านี้ต้องใช้ด่านเดียวกัน ไม่ใช่ READ_ROLES:
//   processes, services, wan, wan/check, wan/devices, wan/speedtest, wan/sim
// NEXT1-013 ปิดเพิ่มสองเส้นที่เหลือ /health และ /client-health เป็น SUPERADMIN
// เท่านั้นเช่นกัน — ผู้เรียกหน้าเว็บจริงมีเฉพาะหน้า /system (การ์ด stat 4 ค่า
// และ ClientHealthPanel) จึงไม่ทำ widget หน้า dashboard หายตามที่กังวลใน
// NEXT1-012 เนื้อหา client-health เป็นข้อความ error จากเบราว์เซอร์ผู้ใช้อื่น
// ไม่ใช่ข้อมูลส่วนตัว (ไม่คืน UA ดิบ/IP/ผู้ใช้) แต่เป็นข้อมูลดูแลระบบของโฮสต์
//
// วิธีนับการเรียก service: route import ฟังก์ชันโมดูลแบบ named binding
// (proxy ซึ่ง mock.method มองไม่เห็น) จึงนับที่ชั้นล่างแทน — เส้น services
// อ่าน DB ผ่าน prisma.$queryRawUnsafe (probe) ส่วน WAN check/speedtest
// เขียน metric ผ่าน prisma.$queryRaw ทั้งสองคำสั่งถูกแทนด้วย stub นับจำนวน
// ที่บันทึกไว้ก่อนทุกเคส ซึ่งยังคืนค่าให้ผู้เรียกต่อได้เหมือนเดิม
// สำหรับ /wan/sim ใช้ delegate ของ systemSetting โดยไม่ตั้งรหัสผ่าน router
// ให้ loginRouter คืน null ทันที จึงไม่มีการยิงเครือข่ายจริงในเทสต์นี้
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import systemRoutes from '../src/modules/system/system.routes';
import { prisma } from '../src/lib/prisma';
import { createTestServer, makeToken, mockModel, TestServer } from './helpers';

let server: TestServer;

let probeCalls = 0;
let metricCalls = 0;

const headers = (role: string) => ({
  Authorization: `Bearer ${makeToken(role)}`,
  'Content-Type': 'application/json',
});

before(async () => {
  mockModel(prisma as any, 'securityEvent', {
    findMany: async () => [], // /client-health อ่านสรุปจากตารางนี้เท่านั้น
  });
  mockModel(prisma as any, 'systemSetting', {
    findUnique: async () => null, // ไม่มีรหัสผ่าน router — /wan/sim ต้องคืน 200 degraded โดยไม่ยิงเน็ตจริง
  });
  const origUnsafe = (prisma as any).$queryRawUnsafe;
  (prisma as any).$queryRawUnsafe = async (...args: any[]) => {
    probeCalls += 1;
    if (typeof origUnsafe === 'function') return origUnsafe(...args);
    return undefined;
  };
  const origRaw = (prisma as any).$queryRaw;
  (prisma as any).$queryRaw = async (...args: any[]) => {
    metricCalls += 1;
    if (typeof origRaw === 'function') return origRaw(...args);
    return undefined;
  };

  server = await createTestServer((app) => app.use('/api/system', systemRoutes));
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

const SUPERADMIN_ROUTES = [
  ['GET', '/api/system/processes'],
  ['GET', '/api/system/services'],
  ['GET', '/api/system/wan'],
  ['GET', '/api/system/wan/sim'],
] as const;

for (const role of ['OPERATOR', 'NODE_ADMIN']) {
  test(`SUPERADMIN-only: ${role} อ่าน processes/services/wan/wan-sim ไม่ได้ (403) และไม่แตะ service`, async () => {
    probeCalls = 0;
    metricCalls = 0;
    for (const [method, path] of SUPERADMIN_ROUTES) {
      const res = await call(path, method, role);
      assert.equal(res.status, 403, `${method} ${path}`);
    }
    assert.equal(probeCalls, 0, 'ห้ามเรียก probe ฐานข้อมูลโดยไม่ผ่านด่านผู้ดูแลสูงสุด');
  });

  test(`SUPERADMIN-only: ${role} กดปุ่ม WAN (check/speedtest/devices) ไม่ได้ (403) และไม่แตะ service`, async () => {
    probeCalls = 0;
    metricCalls = 0;
    const check = await call('/api/system/wan/check', 'POST', role, {});
    assert.equal(check.status, 403);
    const speed = await call('/api/system/wan/speedtest', 'POST', role, {});
    assert.equal(speed.status, 403);
    const devices = await call('/api/system/wan/devices', 'GET', role);
    assert.equal(devices.status, 403);
    assert.equal(metricCalls, 0, 'ห้ามเขียน metric ของ WAN โดยไม่ผ่านด่านผู้ดูแลสูงสุด');
  });
}

test('SUPERADMIN อ่าน processes/services/wan/wan-sim ได้เหมือนเดิม (200)', async () => {
  for (const [method, path] of SUPERADMIN_ROUTES) {
    const res = await call(path, method, 'SUPERADMIN');
    assert.equal(res.status, 200, `${method} ${path}`);
  }
});

test('SUPERADMIN-only: OPERATOR อ่าน /health และ /client-health ไม่ได้ (403) — NEXT1-013', async () => {
  const health = await call('/api/system/health', 'GET', 'OPERATOR');
  assert.equal(health.status, 403);
  const clientHealth = await call('/api/system/client-health', 'GET', 'OPERATOR');
  assert.equal(clientHealth.status, 403);
});

test('SUPERADMIN อ่าน /health และ /client-health ได้เหมือนเดิม (200) — NEXT1-013', async () => {
  const health = await call('/api/system/health', 'GET', 'SUPERADMIN');
  assert.equal(health.status, 200);
  const clientHealth = await call('/api/system/client-health', 'GET', 'SUPERADMIN');
  assert.equal(clientHealth.status, 200);
});

test('บทบาทที่อ่านไม่ได้ (KID) โดน 403 ทั้งเส้นอ่านของหน้า /system', async () => {
  probeCalls = 0;
  metricCalls = 0;
  for (const [method, path] of [...SUPERADMIN_ROUTES, ['GET', '/api/system/health'], ['GET', '/api/system/client-health']] as const) {
    const res = await call(path, method, 'KID');
    assert.equal(res.status, 403, `${method} ${path}`);
  }
  assert.equal(probeCalls, 0);
  assert.equal(metricCalls, 0);
});
