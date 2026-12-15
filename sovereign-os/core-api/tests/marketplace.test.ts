import './setup-env';
import { describe, test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import { mockModel, makeToken } from './helpers';
import { prisma } from '../src/lib/prisma';

process.env.FIELD_CRYPTO_KEY_FILE = path.join(
  os.tmpdir(),
  `sovereign-marketplace-test-${process.pid}-${Date.now()}.key`,
);

let conns: any[] = [];
let events: any[] = [];
let convs: any[] = [];
let msgs: any[] = [];
let audits: any[] = [];
let seq = 0;

let svc: typeof import('../src/services/marketplace.service');
let server: http.Server;
let baseUrl = '';

const OWNER = 'test-user';
const OTHER = 'test-user-operator';

function now() { return new Date(); }

before(async () => {
  mockModel(prisma as any, 'marketplaceConnection', {
    findMany: async (args: any) => {
      let r = [...conns];
      if (args?.where?.user_id) r = r.filter((x) => x.user_id === args.where.user_id);
      if (args?.where?.platform) r = r.filter((x) => x.platform === args.where.platform);
      if (args?.where?.shop_id) r = r.filter((x) => x.shop_id === args.where.shop_id);
      return r;
    },
    findFirst: async (args: any) => {
      const w = args?.where || {};
      return conns.find((x) =>
        (w.id ? x.id === w.id : true) &&
        (w.user_id ? x.user_id === w.user_id : true) &&
        (w.platform ? x.platform === w.platform : true) &&
        (w.shop_id ? x.shop_id === w.shop_id : true) &&
        (w.connection_id ? x.connection_id === w.connection_id : true)
      ) ?? null;
    },
    create: async (args: any) => {
      const row = { id: `conn-${++seq}`, created_at: now(), updated_at: now(), ...args.data };
      conns.push(row);
      return row;
    },
    delete: async (args: any) => {
      const idx = conns.findIndex((x) => x.id === args?.where?.id);
      if (idx < 0) throw new Error('not found');
      return conns.splice(idx, 1)[0];
    },
    update: async (args: any) => {
      const row = conns.find((x) => x.id === args?.where?.id);
      if (!row) throw new Error('not found');
      Object.assign(row, args.data, { updated_at: now() });
      return row;
    },
  });

  mockModel(prisma as any, 'marketplaceEvent', {
    findMany: async (args: any) => {
      let r = [...events];
      if (args?.where?.connection_id?.in) r = r.filter((x) => args.where.connection_id.in.includes(x.connection_id));
      return r;
    },
    create: async (args: any) => {
      const row = { id: `evt-${++seq}`, created_at: now(), ...args.data };
      events.push(row);
      return row;
    },
  });

  mockModel(prisma as any, 'marketplaceConversation', {
    findMany: async (args: any) => {
      let r = [...convs];
      if (args?.where?.connection_id?.in) r = r.filter((x) => args.where.connection_id.in.includes(x.connection_id));
      return r;
    },
    findFirst: async (args: any) => {
      const w = args?.where || {};
      return convs.find((x) =>
        (w.id ? x.id === w.id : true) &&
        (w.connection_id ? x.connection_id === w.connection_id : true) &&
        (w.conversation_id ? x.conversation_id === w.conversation_id : true)
      ) ?? null;
    },
    create: async (args: any) => {
      const row = { id: `conv-${++seq}`, created_at: now(), updated_at: now(), ...args.data };
      convs.push(row);
      return row;
    },
    update: async (args: any) => {
      const row = convs.find((x) => x.id === args?.where?.id);
      if (!row) throw new Error('not found');
      Object.assign(row, args.data, { updated_at: now() });
      return row;
    },
  });

  mockModel(prisma as any, 'marketplaceMessage', {
    findMany: async (args: any) => {
      let r = [...msgs];
      if (args?.where?.conversation_id) r = r.filter((x) => x.conversation_id === args.where.conversation_id);
      return r;
    },
    create: async (args: any) => {
      const row = { id: `msg-${++seq}`, created_at: now(), ...args.data };
      msgs.push(row);
      return row;
    },
  });

  mockModel(prisma as any, 'auditLog', {
    create: async (args: any) => { audits.push(args.data); return args.data; },
  });

  svc = await import('../src/services/marketplace.service');
  const { default: marketplaceRoutes } = await import('../src/modules/marketplace/marketplace.routes');
  const express = (await import('express')).default;

  const app = express();
  app.use('/api/marketplace/webhook', express.raw({ type: 'application/json', limit: '256kb' }));
  app.use(express.json());
  app.use('/api/marketplace', marketplaceRoutes);
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

beforeEach(() => {
  conns = [];
  events = [];
  convs = [];
  msgs = [];
  audits = [];
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function api(method: string, p: string, token?: string, body?: unknown, raw?: string, headers?: Record<string, string>) {
  const res = await fetch(`${baseUrl}${p}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(raw === undefined && body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(raw !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(headers || {}),
    },
    body: raw !== undefined ? raw : (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const OWNER_TOKEN = () => makeToken('SUPERADMIN', { userId: OWNER });

describe('marketplace signatures', () => {
  test('shopee: valid signature passes', () => {
    const body = JSON.stringify({ code: 10, shop_id: '1' });
    const cb = 'https://sovereignoriginshop.dpdns.org/api/marketplace/webhook/shopee/';
    const key = 'partner-key';
    const sig = crypto.createHmac('sha256', key).update(cb + '|' + body).digest('hex');
    assert.equal(svc.verifyShopeeSignature(cb, body, key, sig), true);
  });

  test('shopee: invalid signature fails', () => {
    const body = JSON.stringify({ code: 10, shop_id: '1' });
    const cb = 'https://sovereignoriginshop.dpdns.org/api/marketplace/webhook/shopee/';
    assert.equal(svc.verifyShopeeSignature(cb, body, 'partner-key', 'deadbeef'), false);
  });

  test('lazada: valid signature passes (uppercase hex)', () => {
    const body = JSON.stringify({ message_type: 2, seller_id: '9' });
    const appKey = 'app-key';
    const secret = 'app-secret';
    const sig = crypto.createHmac('sha256', secret).update(appKey + body).digest('hex').toUpperCase();
    assert.equal(svc.verifyLazadaSignature(appKey, body, secret, sig), true);
  });

  test('lazada: invalid signature fails', () => {
    const body = JSON.stringify({ message_type: 2, seller_id: '9' });
    assert.equal(svc.verifyLazadaSignature('app-key', body, 'app-secret', 'NOPE'), false);
  });
});

describe('marketplace connection encryption + scoping', () => {
  test('createConnection encrypts access token (enc:v1:)', async () => {
    const dto = await svc.createConnection(OWNER, {
      platform: 'shopee',
      shopId: 'shop-1',
      accessToken: 'plain-token-xyz',
    });
    assert.equal(dto.hasToken, true);
    const stored = conns[0];
    assert.ok(stored.access_token_enc?.startsWith('enc:v1:'), 'must be enc:v1:');
    assert.ok(!String(stored.access_token_enc).includes('plain-token-xyz'));
  });

  test('listConnections filters by user_id (other user sees none)', async () => {
    await svc.createConnection(OWNER, { platform: 'shopee', shopId: 'shop-1', accessToken: 't' });
    const ownerList = await svc.listConnections(OWNER);
    const otherList = await svc.listConnections(OTHER);
    assert.equal(ownerList.length, 1);
    assert.equal(otherList.length, 0);
  });

  test('deleteConnection by other user = 404', async () => {
    const dto = await svc.createConnection(OWNER, { platform: 'shopee', shopId: 'shop-1', accessToken: 't' });
    await assert.rejects(
      () => svc.deleteConnection(OTHER, dto.id),
      (e: any) => e.status === 404,
    );
    assert.equal(conns.length, 1);
  });
});

describe('marketplace webhook ingest + routes', () => {
  test('shopee webhook without signature = 401', async () => {
    const body = JSON.stringify({ code: 10, shop_id: 'shop-1' });
    const r = await api('POST', '/api/marketplace/webhook/shopee', undefined, undefined, body);
    assert.equal(r.status, 401);
  });

  test('shopee webhook with valid signature ingests event + conversation + message', async () => {
    await svc.createConnection(OWNER, { platform: 'shopee', shopId: 'shop-1', accessToken: 't' });
    const payload = { code: 10, shop_id: 'shop-1', data: { conversation_id: 'c1', from_name: 'buyer1', content: 'hello' } };
    const body = JSON.stringify(payload);
    const cb = 'https://sovereignoriginshop.dpdns.org/api/marketplace/webhook/shopee/';
    const key = process.env.SHOPEE_PARTNER_KEY || '';
    // ensure partner key env for route (route reads process.env)
    if (!process.env.SHOPEE_PARTNER_KEY) process.env.SHOPEE_PARTNER_KEY = 'partner-key';
    const sig = crypto.createHmac('sha256', process.env.SHOPEE_PARTNER_KEY).update(cb + '|' + body).digest('hex');
    const r = await api('POST', '/api/marketplace/webhook/shopee', undefined, undefined, body, { authorization: sig });
    assert.equal(r.status, 200);
    assert.equal(events.length, 1);
    assert.equal(convs.length, 1);
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].content, 'hello');
  });

  test('lazada webhook with valid signature ingests event', async () => {
    await svc.createConnection(OWNER, { platform: 'lazada', shopId: 'shop-2', accessToken: 't' });
    const payload = { message_type: 2, seller_id: 'shop-2', data: { session_id: 's1', content: 'hi' } };
    const body = JSON.stringify(payload);
    const appKey = process.env.LAZADA_APP_KEY || 'app-key';
    const appSecret = process.env.LAZADA_APP_SECRET || 'app-secret';
    process.env.LAZADA_APP_KEY = appKey;
    process.env.LAZADA_APP_SECRET = appSecret;
    const sig = crypto.createHmac('sha256', appSecret).update(appKey + body).digest('hex').toUpperCase();
    const r = await api('POST', '/api/marketplace/webhook/lazada', undefined, undefined, body, { authorization: sig });
    assert.equal(r.status, 200);
    assert.equal(events.length, 1);
  });

  test('auth: connections list returns only owner data', async () => {
    await svc.createConnection(OWNER, { platform: 'shopee', shopId: 'shop-1', accessToken: 't' });
    const token = makeToken('SUPERADMIN', { userId: OWNER });
    const r = await api('GET', '/api/marketplace/connections', token);
    assert.equal(r.status, 200);
    assert.equal((r.body.connections || []).length, 1);
  });
});
