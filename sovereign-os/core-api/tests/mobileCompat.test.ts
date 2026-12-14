// Mobile client compat — ให้ sovereign-mobile (Flutter) คุยกับ core API ได้
//  - GET /api/telemetry คืน { data: [{name, value}] }
//  - POST /api/relay/:relayId รับ {state: bool} (role gate เหมือน /control)
//  - GET /api/devices คืน alias name/state/on (additive)
import './setup-env';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import telemetryRoutes from '../src/modules/telemetry/telemetry.routes';
import relayRoutes from '../src/modules/relay/relay.routes';
import deviceRoutes from '../src/modules/devices/device.routes';
import { prisma } from '../src/lib/prisma';
import { createTestServer, makeToken, TestServer, mockModel } from './helpers';

// ── telemetry root ──
let tServer: TestServer;
let tCalls: Array<{ sql: string; params: any[] }> = [];
let tHandler: (sql: string, params: any[]) => any = () => [];

before(async () => {
  (prisma as any).$queryRawUnsafe = async (sql: string, ...params: any[]) => {
    tCalls.push({ sql, params });
    return tHandler(sql, params);
  };
  tServer = await createTestServer((app) => app.use('/api/telemetry', telemetryRoutes));
});

after(async () => {
  if (tServer) await tServer.close();
});

beforeEach(() => {
  tCalls = [];
  tHandler = () => [];
});

test('GET /api/telemetry (root) คืน {data:[{name,value}]} สำหรับ mobile', async () => {
  tHandler = (_sql, params) => (params[params.length - 1] === 'battery_soc' ? [{ value: 87.5 }] : []);
  const res = await fetch(tServer.baseUrl + '/api/telemetry', {
    headers: { Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
  });
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.ok(Array.isArray(body.data), 'ต้องมี data เป็น array');
  const names = body.data.map((x: any) => x.name);
  assert.ok(names.includes('battery_soc'));
  const b = body.data.find((x: any) => x.name === 'battery_soc');
  assert.equal(b.value, 87.5);
});

test('GET /api/telemetry (root) ไม่มี token = 401', async () => {
  const res = await fetch(tServer.baseUrl + '/api/telemetry');
  assert.equal(res.status, 401);
});

// ── relay compat by id ──
let rServer: TestServer;
before(async () => {
  mockModel(prisma, 'relay', {
    findUnique: async ({ where }: any) => (where?.id === 'relay1' ? { id: 'relay1', node_id: 'node-a', label: 'ปั๊ม', state: 0 } : null),
    update: async () => ({ id: 'relay1', state: 1 }),
  });
  rServer = await createTestServer((app) => app.use('/api/relay', relayRoutes));
});
after(async () => {
  if (rServer) await rServer.close();
});

test('POST /api/relay/:id รับ {state:true} → 200 + state=1 (mobile compat)', async () => {
  const res = await fetch(rServer.baseUrl + '/api/relay/relay1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
    body: JSON.stringify({ state: true }),
  });
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.state, 1);
});

test('POST /api/relay/:id ไม่มี token = 401', async () => {
  const res = await fetch(rServer.baseUrl + '/api/relay/relay1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state: true }),
  });
  assert.equal(res.status, 401);
});

test('POST /api/relay/:id: SYSTEM_AI / SITE_ADMIN / KID โดน 403', async () => {
  for (const role of ['SYSTEM_AI', 'SITE_ADMIN', 'KID']) {
    const res = await fetch(rServer.baseUrl + '/api/relay/relay1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${makeToken(role)}` },
      body: JSON.stringify({ state: true }),
    });
    assert.equal(res.status, 403, `${role} ต้องถูกปฏิเสธ`);
  }
});

test('POST /api/relay/:id relay ไม่มีอยู่ = 404', async () => {
  const res = await fetch(rServer.baseUrl + '/api/relay/nope', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
    body: JSON.stringify({ state: true }),
  });
  assert.equal(res.status, 404);
});

// ── device alias ──
let dServer: TestServer;
before(async () => {
  mockModel(prisma, 'device', {
    findMany: async () => [{ id: 'd1', type: 'ESP32', is_active: true }],
  });
  dServer = await createTestServer((app) => app.use('/api/devices', deviceRoutes));
});
after(async () => {
  if (dServer) await dServer.close();
});

test('GET /api/devices คืน alias name/state/on (additive)', async () => {
  const res = await fetch(dServer.baseUrl + '/api/devices', {
    headers: { Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
  });
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.ok(Array.isArray(body));
  assert.equal(body[0].type, 'ESP32');
  assert.equal(body[0].name, 'ESP32');
  assert.equal(body[0].state, 1);
  assert.equal(body[0].on, true);
});
