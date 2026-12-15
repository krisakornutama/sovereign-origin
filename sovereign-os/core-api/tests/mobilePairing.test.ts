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
  must_change_password: false,
};

let server: TestServer;
let userRow: any = MOBILE_USER;

before(async () => {
  mockModel(prisma, 'user', {
    findUnique: async ({ where }: any) => {
      if (where?.id === MOBILE_USER.id) return userRow;
      if (where?.id === 'test-user') {
        return { id: 'test-user', role: 'SUPERADMIN', assigned_node_id: null, token_version: 0, must_change_password: false };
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

// keep express import used for type-only contexts in some TS configs
void express;
