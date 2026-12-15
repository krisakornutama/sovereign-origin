import './setup-env';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mobileRoutes, { createPairingCode } from '../src/modules/mobile/mobile.routes';
import { authenticate } from '../src/middleware/auth.middleware';
import { verifyJwt } from '../src/lib/jwt-verify';
import { prisma } from '../src/lib/prisma';
import { createTestServer, makeToken, mockModel, TestServer } from './helpers';

const MOBILE_USER = {
  id: 'mobile-user-1',
  username: 'owner',
  role: 'SUPERADMIN',
  assigned_node_id: null,
  token_version: 3,
  mobile_token_version: 0,
  must_change_password: false,
};

let server: TestServer;
let userRow: any = MOBILE_USER;

before(async () => {
  mockModel(prisma, 'user', {
    findUnique: async ({ where }: any) => {
      if (where?.id === MOBILE_USER.id) return userRow;
      return null;
    },
    update: async ({ where, data }: any) => {
      if (where?.id === MOBILE_USER.id && userRow) {
        if (data?.mobile_token_version?.increment) {
          userRow.mobile_token_version = (userRow.mobile_token_version ?? 0) + data.mobile_token_version.increment;
        }
        return { ...userRow };
      }
      return null;
    },
  });
  mockModel(prisma, 'pairingLockout', {
    findUnique: async () => null,
    upsert: async ({ create }: any) => ({ key: 'k', failed_count: create?.failed_count ?? 1, locked_until: null }),
    update: async () => ({ key: 'k' }),
    delete: async () => ({ key: 'k' }),
  });
  mockModel(prisma, 'mobileDevice', {
    create: async ({ data }: any) => ({ id: 'device-1', user_id: data.user_id, device_id: data.device_id ?? null, label: data.label ?? null, revoked_at: null, created_at: new Date(), last_seen: null }),
    findUnique: async () => ({ revoked_at: null }),
    count: async () => 0,
    findMany: async ({ where }: any) => ([
      { id: 'device-1', device_id: 'fp1', label: 'phone', revoked_at: null, created_at: new Date(), last_seen: null },
    ]),
    findFirst: async ({ where }: any) => (where?.id === 'device-1' ? { id: 'device-1', user_id: MOBILE_USER.id, revoked_at: null } : null),
    update: async ({ where, data }: any) => ({ id: where.id, ...data }),
    updateMany: async () => ({ count: 1 }),
  });
  server = await createTestServer((app) => {
    app.use('/api/mobile', mobileRoutes);
  });
});

after(async () => {
  if (server) await server.close();
});

beforeEach(() => {
  userRow = MOBILE_USER;
  // reset count mock to 0 by re-mocking
  mockModel(prisma, 'mobileDevice', {
    count: async () => 0,
  });
});

test('GET /api/mobile/devices requires auth', async () => {
  const res = await fetch(server.baseUrl + '/api/mobile/devices');
  assert.equal(res.status, 401);
});

test('GET /api/mobile/devices lists paired devices for logged-in user', async () => {
  const token = makeToken('SUPERADMIN', { userId: MOBILE_USER.id, token_version: 3 });
  const res = await fetch(server.baseUrl + '/api/mobile/devices', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.ok(Array.isArray(body.devices));
  assert.equal(body.devices.length, 1);
  assert.equal(body.devices[0].id, 'device-1');
});

test('POST /api/mobile/devices/:id/revoke returns 404 for unknown device', async () => {
  mockModel(prisma, 'mobileDevice', { findFirst: async () => null });
  const token = makeToken('SUPERADMIN', { userId: MOBILE_USER.id, token_version: 3 });
  const res = await fetch(server.baseUrl + '/api/mobile/devices/unknown/revoke', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 404);
});

test('POST /api/mobile/devices/:id/revoke revokes an existing device', async () => {
  mockModel(prisma, 'mobileDevice', {
    findFirst: async ({ where }: any) => (where?.id === 'device-1' ? { id: 'device-1', user_id: MOBILE_USER.id, revoked_at: null } : null),
    update: async ({ where, data }: any) => ({ id: where.id, ...data }),
  });
  const token = makeToken('SUPERADMIN', { userId: MOBILE_USER.id, token_version: 3 });
  const res = await fetch(server.baseUrl + '/api/mobile/devices/device-1/revoke', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.equal(body.revoked, true);
});

test('POST /api/mobile/pair returns 409 when device cap reached', async () => {
  mockModel(prisma, 'mobileDevice', { count: async () => 5, create: async () => ({ id: 'x' }) });
  const { code } = createPairingCode('mobile-user-1', 3);
  const res = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  assert.equal(res.status, 409);
  const body: any = await res.json();
  assert.equal(body.code, 'DEVICE_LIMIT_REACHED');
});

test('GET /api/mobile/version-check returns version gate info', async () => {
  const res = await fetch(server.baseUrl + '/api/mobile/version-check?platform=android&version=0.9.0');
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.ok(body.minVersion);
  assert.ok(body.latestVersion);
  assert.equal(typeof body.forceUpdate, 'boolean');
});

void express;

test('persisted failed-auth counter increments on mobile auth failure', async () => {
  userRow = { ...MOBILE_USER, mobile_token_version: 5 };
  const increments: number[] = [];
  mockModel(prisma, 'mobileDevice', {
    findUnique: async () => ({ revoked_at: null, failed_auth_count: 0 }),
    update: async ({ data }: any) => {
      if (data?.failed_auth_count?.increment) increments.push(data.failed_auth_count.increment);
      return { failed_auth_count: increments.length, revoked_at: null };
    },
    updateMany: async () => ({ count: 0 }),
  });
  const token = makeToken('SUPERADMIN', { userId: MOBILE_USER.id, token_version: 3, mobile_token_version: 0, client: 'mobile', did: 'device-1' });
  const res = await fetch(server.baseUrl + '/api/mobile/devices', {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 401);
  assert.equal(increments.length, 1);
  assert.equal(increments[0], 1);
});
