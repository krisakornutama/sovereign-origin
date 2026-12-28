// SEC-059: POST /api/sensors/data writes telemetry evidence into sensor_telemetry
// while DELETE in the same module already requires SITE_WRITE_ROLES. Without a
// role gate any signed-in account (KID/SYSTEM_AI, ungranted members) can inject
// or forge sensor readings.
import './setup-env';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import sensorDataRoutes from '../src/modules/sensors/sensor-data.routes';
import { prisma } from '../src/lib/prisma';
import { createTestServer, makeToken, type TestServer } from './helpers';

let server: TestServer;
let rawCalls = 0;

before(async () => {
  (prisma as any).$queryRawUnsafe = async () => {
    rawCalls++;
    return [];
  };
  server = await createTestServer((app) => app.use('/api/sensors', sensorDataRoutes));
});

after(async () => {
  if (server) await server.close();
});

function post(role: string) {
  return fetch(server.baseUrl + '/api/sensors/data', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${makeToken(role)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ metric: 'temperature', value: 21 }),
  });
}

test('POST /api/sensors/data rejects KID and SYSTEM_AI (403, no DB write)', async () => {
  for (const role of ['KID', 'SYSTEM_AI']) {
    rawCalls = 0;
    const res = await post(role);
    assert.equal(res.status, 403, `${role} must be forbidden`);
    assert.equal(rawCalls, 0, `${role} must not reach TimescaleDB`);
  }
});

test('POST /api/sensors/data still accepts OPERATOR / SITE_ADMIN / SUPERADMIN', async () => {
  for (const role of ['OPERATOR', 'SITE_ADMIN', 'SUPERADMIN']) {
    rawCalls = 0;
    const res = await post(role);
    assert.equal(res.status, 201, `${role} should be allowed`);
    assert.equal(rawCalls, 1, `${role} should write once`);
  }
});
