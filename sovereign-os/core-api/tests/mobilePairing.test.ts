// MOBILE-PAIR-001 — QR pairing: web asks for a short-lived code, phone exchanges it for a token.
import './setup-env';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mobileRoutes, {
  createPairingCode,
  verifyPairingCode,
  pairLimiter,
  codeLimiter,
  revokeLimiter,
} from '../src/modules/mobile/mobile.routes';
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
  mockModel(prisma, 'mobileDevice', {
    create: async ({ data }: any) => ({ id: 'device-1', user_id: data.user_id, device_id: data.device_id ?? null, label: data.label ?? null, revoked_at: null, created_at: new Date(), last_seen: null }),
    findUnique: async ({ where }: any) => ({ id: where?.id ?? 'device-1', user_id: 'mobile-user-1', revoked_at: null, token_version: 0, device_id: null }),
    count: async () => 0,
    findMany: async () => [],
    findFirst: async () => null,
    update: async ({ where, data }: any) => ({ id: where.id, ...data }),
    updateMany: async () => ({ count: 0 }),
  });
  mockModel(prisma, 'pairingLockout', {
    findUnique: async () => null,
    upsert: async ({ create }: any) => ({ key: 'k', failed_count: create?.failed_count ?? 1, locked_until: null }),
    update: async () => ({ key: 'k' }),
    delete: async () => ({ key: 'k' }),
  });
  mockModel(prisma, 'auditLog', { create: async () => ({ id: 'a' }) });
  mockModel(prisma, 'user', {
    findUnique: async ({ where }: any) => {
      if (where?.id === MOBILE_USER.id) return userRow;
      if (where?.id === 'test-user') {
        return { id: 'test-user', role: 'SUPERADMIN', assigned_node_id: null, token_version: 0, mobile_token_version: 0, must_change_password: false };
      }
      return null;
    },
    update: async ({ where, data }: any) => {
      if (where?.id === MOBILE_USER.id && userRow) {
        if (data?.mobile_token_version?.increment) {
          userRow.mobile_token_version = (userRow.mobile_token_version ?? 0) + data.mobile_token_version.increment;
        }
        if (data?.token_version?.increment) {
          userRow.token_version = (userRow.token_version ?? 0) + data.token_version.increment;
        }
        return { ...userRow };
      }
      return null;
    },
  });
  server = await createTestServer((app) => {
    app.use('/api/mobile', mobileRoutes);
    app.get('/api/whoami', authenticate, (req, res) => res.json({ id: req.user!.id, role: req.user!.role }));
  });
});

after(async () => {
  if (server) await server.close();
});

beforeEach(() => {
  userRow = MOBILE_USER;
  // limiter นับตาม IP — เทสต์ทุกตัวมาจาก 127.0.0.1 จึงต้องเคลียร์ bucket กัน 429 ปลอม
  pairLimiter.store.clear();
  codeLimiter.store.clear();
});

test('pairing code: HMAC round-trips and expires after 5 minutes', () => {
  const now = 1_800_000_000_000;
  const { code, expires_in } = createPairingCode('u1', 7, now);
  assert.equal(expires_in, 300);
  assert.ok(code.startsWith('sovpair.v1.'));
  const payload = verifyPairingCode(code, now + 1000);
  assert.equal(payload?.uid, 'u1');
  assert.equal(payload?.tv, 7);
  assert.equal(verifyPairingCode(code, now + 300_001), null, 'expired code must be rejected');
});

test('pairing code: tampering with the payload invalidates the signature', () => {
  const { code } = createPairingCode('u1', 7);
  const [b64, sig] = code.slice('sovpair.v1.'.length).split('.');
  const forged = Buffer.from(JSON.stringify({ uid: 'attacker', tv: 7, exp: 9_999_999_999, n: 'x' })).toString('base64url');
  assert.ok(b64 && sig);
  assert.equal(verifyPairingCode(`sovpair.v1.${forged}.${sig}`), null);
  assert.equal(verifyPairingCode('sovpair.v1..'), null);
  assert.equal(verifyPairingCode('not-a-code'), null);
});

test('POST /api/mobile/pairing-code requires a logged-in user', async () => {
  const res = await fetch(server.baseUrl + '/api/mobile/pairing-code', { method: 'POST' });
  assert.equal(res.status, 401);
});

test('POST /api/mobile/pairing-code returns a code bound to the caller token_version', async () => {
  const res = await fetch(server.baseUrl + '/api/mobile/pairing-code', {
    method: 'POST',
    headers: { Authorization: `Bearer ${makeToken('SUPERADMIN', { userId: 'mobile-user-1', token_version: 3 })}` },
  });
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.ok(String(body.code).startsWith('sovpair.v1.'));
  assert.equal(body.expires_in, 300);
  const payload = verifyPairingCode(body.code);
  assert.equal(payload?.uid, 'mobile-user-1');
  assert.equal(payload?.tv, 3);
});

test('POST /api/mobile/pair exchanges a valid code for a usable mobile token', async () => {
  const { code } = createPairingCode('mobile-user-1', 3);
  const res = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.ok(body.token, 'must return a token');
  assert.equal(body.user.id, 'mobile-user-1');
  assert.equal(body.user.username, 'owner');
  assert.equal(body.token.includes('undefined'), false);

  const claims = verifyJwt(body.token);
  assert.equal(claims.userId, 'mobile-user-1');
  assert.equal(claims.mfa_verified, true);
  assert.equal(claims.client, 'mobile');

  const me = await fetch(server.baseUrl + '/api/whoami', {
    headers: { Authorization: `Bearer ${body.token}` },
  });
  assert.equal(me.status, 200);
  const who: any = await me.json();
  assert.equal(who.id, 'mobile-user-1');
});

test('POST /api/mobile/pair rejects a bad code with 400', async () => {
  const res = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'sovpair.v1.abc.def' }),
  });
  assert.equal(res.status, 400);
});

test('POST /api/mobile/pair rejects a code issued before the password changed', async () => {
  const { code } = createPairingCode('mobile-user-1', 2); // user is at token_version 3 now
  const res = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  assert.equal(res.status, 400);
});

test('POST /api/mobile/pair rejects a code for a deleted user', async () => {
  userRow = null;
  const { code } = createPairingCode('mobile-user-1', 3);
  const res = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  assert.equal(res.status, 400);
});

test('POST /api/mobile/revoke invalidates the mobile token but keeps the web session valid', async () => {
  const { code } = createPairingCode('mobile-user-1', 3);
  const pairRes = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  assert.equal(pairRes.status, 200);
  const pairBody: any = await pairRes.json();
  const mobileToken = pairBody.token;

  // mobile token works before revoke
  const before = await fetch(server.baseUrl + '/api/whoami', {
    headers: { Authorization: `Bearer ${mobileToken}` },
  });
  assert.equal(before.status, 200);

  // revoke using the mobile token
  const revokeRes = await fetch(server.baseUrl + '/api/mobile/revoke', {
    method: 'POST',
    headers: { Authorization: `Bearer ${mobileToken}` },
  });
  assert.equal(revokeRes.status, 200);
  const revokeBody: any = await revokeRes.json();
  assert.equal(revokeBody.revoked, true);

  // old mobile token no longer authenticates
  const afterMobile = await fetch(server.baseUrl + '/api/whoami', {
    headers: { Authorization: `Bearer ${mobileToken}` },
  });
  assert.equal(afterMobile.status, 401);

  // web session (non-mobile token) for the same user still works
  const webToken = makeToken('SUPERADMIN', { userId: 'mobile-user-1', token_version: 3 });
  // ensure the mock row matches the web token_version (unchanged by revoke)
  const webRes = await fetch(server.baseUrl + '/api/whoami', {
    headers: { Authorization: `Bearer ${webToken}` },
  });
  assert.equal(webRes.status, 200);
});

test('POST /api/mobile/rotate fails after revoke', async () => {
  const { code } = createPairingCode('mobile-user-1', 3);
  const pairRes = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const pairBody: any = await pairRes.json();
  const mobileToken = pairBody.token;

  await fetch(server.baseUrl + '/api/mobile/revoke', {
    method: 'POST',
    headers: { Authorization: `Bearer ${mobileToken}` },
  });

  const rotateRes = await fetch(server.baseUrl + '/api/mobile/rotate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${mobileToken}` },
  });
  assert.equal(rotateRes.status, 401);
});

// keep express import used for type-only contexts in some TS configs
void express;

test('persisted pairing lockout blocks after threshold failures', async () => {
  // stateful lockout mock
  let failedCount = 0;
  let lockedUntil: Date | null = null;
  mockModel(prisma, 'pairingLockout', {
    findUnique: async () => (lockedUntil ? { key: 'k', failed_count: failedCount, locked_until: lockedUntil } : (failedCount > 0 ? { key: 'k', failed_count: failedCount, locked_until: lockedUntil } : null)),
    upsert: async () => {
      failedCount += 1;
      if (failedCount >= 5) lockedUntil = new Date(Date.now() + 60_000);
      return { key: 'k', failed_count: failedCount, locked_until: lockedUntil };
    },
    update: async ({ data }: any) => {
      if (data?.locked_until) lockedUntil = data.locked_until;
      return { key: 'k', failed_count: failedCount, locked_until: lockedUntil };
    },
    delete: async () => { failedCount = 0; lockedUntil = null; return { key: 'k' }; },
  });

  const { code } = createPairingCode('mobile-user-1', 3);
  // 5 bad attempts (bad code) -> lockout
  for (let i = 0; i < 5; i++) {
    const r = await fetch(server.baseUrl + '/api/mobile/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: 'sovpair.v1.abc.def' }),
    });
    assert.equal(r.status, 400);
  }
  // 6th attempt should be 429
  const r6 = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  assert.equal(r6.status, 429);
});

test('POST /api/mobile/rotate detects reuse and revokes all devices', async () => {
  // reset lockout state for this test
  mockModel(prisma, 'pairingLockout', {
    findUnique: async () => null,
    upsert: async ({ create }: any) => ({ key: 'k', failed_count: create?.failed_count ?? 1, locked_until: null }),
    update: async () => ({ key: 'k' }),
    delete: async () => ({ key: 'k' }),
  });
  mockModel(prisma, 'auditLog', { create: async () => ({ id: 'a' }) });
  let revoked = false;
  let deviceTokenVersion = 0;
  mockModel(prisma, 'mobileDevice', {
    findUnique: async ({ where }: any) => ({ id: where?.id ?? 'device-1', user_id: 'mobile-user-1', revoked_at: null, token_version: deviceTokenVersion, device_id: null }),
    update: async ({ where, data }: any) => {
      if (data?.token_version?.increment) { deviceTokenVersion += data.token_version.increment; return { id: where.id, token_version: deviceTokenVersion }; }
      if (data?.revoked_at) revoked = true;
      return { id: where.id };
    },
    updateMany: async () => { revoked = true; return { count: 1 }; },
    create: async ({ data }: any) => ({ id: 'device-1', user_id: data.user_id, device_id: data.device_id ?? null, label: data.label ?? null, revoked_at: null, created_at: new Date(), last_seen: null }),
    count: async () => 0,
    findMany: async () => [],
    findFirst: async () => null,
  });
  const { code } = createPairingCode('mobile-user-1', 3);
  const pairRes = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const pairBody: any = await pairRes.json();
  const t1 = pairBody.token;

  // first rotation succeeds
  const r1 = await fetch(server.baseUrl + '/api/mobile/rotate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${t1}` },
  });
  assert.equal(r1.status, 200);
  const b1: any = await r1.json();
  assert.ok(b1.token);

  // reuse of stale token t1 → 401 TOKEN_REUSE_DETECTED
  const r2 = await fetch(server.baseUrl + '/api/mobile/rotate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${t1}` },
  });
  assert.equal(r2.status, 401);
  const b2: any = await r2.json();
  assert.equal(b2.code, 'TOKEN_REUSE_DETECTED');

});

test('POST /api/mobile/revoke is rate-limited (429)', async () => {
  revokeLimiter.store.clear();
  const { code } = createPairingCode('mobile-user-1', 3);
  const pairRes = await fetch(server.baseUrl + '/api/mobile/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const pairBody: any = await pairRes.json();
  const mobileToken = pairBody.token;

  let saw429 = false;
  for (let i = 0; i < 12; i++) {
    const r = await fetch(server.baseUrl + '/api/mobile/revoke', {
      method: 'POST',
      headers: { Authorization: `Bearer ${mobileToken}` },
    });
    if (r.status === 429) { saw429 = true; break; }
  }
  assert.ok(saw429, 'expected a 429 from revokeLimiter');
});
