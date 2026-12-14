// src/services/marketplace.service.ts
//
// Marketplace (Shopee/Lazada) - Sovereign Origin (MARKETPLACE-001)
import crypto from 'crypto';
import axios from 'axios';
import { prisma } from '../lib/prisma';
import { encryptField, decryptField } from './field-crypto.service';
import { AuditService } from './audit.service';
import { sendBusinessAlert } from './telegram-alert.service';

export type MarketplacePlatform = 'shopee' | 'lazada';

export class MarketplaceError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'MarketplaceError';
    this.status = status;
    this.code = code;
  }
}

function text(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function iso(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function verifyShopeeSignature(
  callbackUrl: string,
  rawBody: string | Buffer,
  partnerKey: string,
  authHeader: string,
): boolean {
  if (!partnerKey || !authHeader) return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const expected = crypto
    .createHmac('sha256', partnerKey)
    .update(callbackUrl + '|' + body)
    .digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(String(authHeader).trim().toLowerCase(), 'hex');
  if (a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyLazadaSignature(
  appKey: string,
  rawBody: string | Buffer,
  appSecret: string,
  authHeader: string,
): boolean {
  if (!appSecret || !authHeader) return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(appKey + body)
    .digest('hex')
    .toUpperCase();
  return expected === String(authHeader).trim().toUpperCase();
}

export interface ConnectionDto {
  id: string;
  platform: string;
  shopId: string;
  shopName: string | null;
  status: string;
  expiresAt: string | null;
  hasToken: boolean;
  createdAt: string;
  updatedAt: string;
}

function toConnectionDto(row: any): ConnectionDto {
  return {
    id: String(row.id),
    platform: String(row.platform),
    shopId: String(row.shop_id ?? row.shopId ?? ''),
    shopName: row.shop_name ? String(row.shop_name) : row.shopName ? String(row.shopName) : null,
    status: String(row.status ?? 'active'),
    expiresAt: iso(row.expires_at ?? row.expiresAt),
    hasToken: Boolean(row.access_token_enc ?? row.accessTokenEnc),
    createdAt: iso(row.created_at ?? row.createdAt) ?? '',
    updatedAt: iso(row.updated_at ?? row.updatedAt) ?? '',
  };
}

export async function listConnections(userId: string): Promise<ConnectionDto[]> {
  const rows = await (prisma as any).marketplaceConnection.findMany({
    where: { user_id: userId },
    orderBy: { created_at: 'desc' },
  });
  return (rows || []).map(toConnectionDto);
}

export async function createConnection(
  userId: string,
  body: any,
): Promise<ConnectionDto> {
  const platform = text(body?.platform).toLowerCase();
  if (platform !== 'shopee' && platform !== 'lazada') {
    throw new MarketplaceError(400, 'BAD_PLATFORM', 'platform must be shopee or lazada');
  }
  const shopId = text(body?.shopId || body?.shop_id);
  if (!shopId) throw new MarketplaceError(400, 'SHOP_ID_REQUIRED', 'shop_id required');

  const accessToken = typeof body?.accessToken === 'string' ? body.accessToken : body?.access_token;
  const refreshToken = typeof body?.refreshToken === 'string' ? body.refreshToken : body?.refresh_token;
  const expiresAtRaw = body?.expiresAt || body?.expires_at;
  const expiresAt = expiresAtRaw ? new Date(expiresAtRaw) : null;

  const row = await (prisma as any).marketplaceConnection.create({
    data: {
      user_id: userId,
      platform,
      shop_id: shopId,
      shop_name: text(body?.shopName || body?.shop_name) || null,
      access_token_enc: accessToken ? encryptField(String(accessToken)) : null,
      refresh_token_enc: refreshToken ? encryptField(String(refreshToken)) : null,
      expires_at: expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
      webhook_secret: text(body?.webhookSecret || body?.webhook_secret) || null,
      status: 'active',
    },
  });

  await AuditService.logAction({
    userId,
    actionType: 'MARKETPLACE_CONNECTION_CREATED',
    payload: { connectionId: row.id, platform, shopId },
  });

  return toConnectionDto(row);
}

export async function deleteConnection(userId: string, id: string): Promise<void> {
  const row = await (prisma as any).marketplaceConnection.findFirst({
    where: { id, user_id: userId },
  });
  if (!row) throw new MarketplaceError(404, 'NOT_FOUND', 'connection not found');
  await (prisma as any).marketplaceConnection.delete({ where: { id: row.id } });
  await AuditService.logAction({
    userId,
    actionType: 'MARKETPLACE_CONNECTION_DELETED',
    payload: { connectionId: row.id, platform: row.platform },
  });
}

async function findOwnedConnection(userId: string, id: string) {
  const row = await (prisma as any).marketplaceConnection.findFirst({
    where: { id, user_id: userId },
  });
  if (!row) throw new MarketplaceError(404, 'NOT_FOUND', 'connection not found');
  return row;
}

export async function findConnectionByShop(
  platform: MarketplacePlatform,
  shopId: string,
): Promise<any | null> {
  return (prisma as any).marketplaceConnection.findFirst({
    where: { platform, shop_id: shopId },
  });
}

export async function listEvents(userId: string, limit = 50): Promise<any[]> {
  const conns = await (prisma as any).marketplaceConnection.findMany({
    where: { user_id: userId },
    select: { id: true },
  });
  const ids = (conns || []).map((c: any) => c.id);
  if (ids.length === 0) return [];
  const rows = await (prisma as any).marketplaceEvent.findMany({
    where: { connection_id: { in: ids } },
    orderBy: { created_at: 'desc' },
    take: Math.min(Math.max(limit, 1), 200),
  });
  return (rows || []).map((r: any) => ({
    id: String(r.id),
    connectionId: String(r.connection_id),
    platform: String(r.platform),
    eventType: String(r.event_type),
    payload: r.payload,
    createdAt: iso(r.created_at) ?? '',
  }));
}

export async function listConversations(userId: string): Promise<any[]> {
  const conns = await (prisma as any).marketplaceConnection.findMany({
    where: { user_id: userId },
    select: { id: true, platform: true, shop_id: true, shop_name: true },
  });
  const ids = (conns || []).map((c: any) => c.id);
  if (ids.length === 0) return [];
  const rows = await (prisma as any).marketplaceConversation.findMany({
    where: { connection_id: { in: ids } },
    orderBy: { last_message_at: 'desc' },
    take: 100,
  });
  const connMap = new Map<string, any>((conns || []).map((c: any) => [String(c.id), c]));
  return (rows || []).map((r: any) => ({
    id: String(r.id),
    connectionId: String(r.connection_id),
    platform: String(r.platform),
    conversationId: String(r.conversation_id),
    buyerName: r.buyer_name ? String(r.buyer_name) : null,
    lastMessageAt: iso(r.last_message_at),
    shopName: connMap.get(String(r.connection_id))?.shop_name ?? null,
    createdAt: iso(r.created_at) ?? '',
  }));
}

export async function listMessages(
  userId: string,
  conversationDbId: string,
): Promise<any[]> {
  const conv = await (prisma as any).marketplaceConversation.findFirst({
    where: { id: conversationDbId },
  });
  if (!conv) throw new MarketplaceError(404, 'NOT_FOUND', 'conversation not found');
  const conn = await (prisma as any).marketplaceConnection.findFirst({
    where: { id: conv.connection_id, user_id: userId },
  });
  if (!conn) throw new MarketplaceError(404, 'NOT_FOUND', 'conversation not found');
  const rows = await (prisma as any).marketplaceMessage.findMany({
    where: { conversation_id: conversationDbId },
    orderBy: { created_at: 'asc' },
    take: 200,
  });
  return (rows || []).map((r: any) => ({
    id: String(r.id),
    platform: String(r.platform),
    messageId: r.message_id ? String(r.message_id) : null,
    sender: String(r.sender),
    content: String(r.content),
    createdAt: iso(r.created_at) ?? '',
  }));
}

function shopeeShopId(payload: any): string {
  return text(
    payload?.shop_id ?? payload?.data?.shop_id ?? payload?.shopId ?? payload?.data?.shopId,
  );
}

function lazadaShopId(payload: any): string {
  return text(
    payload?.seller_id ?? payload?.data?.seller_id ?? payload?.shop_id ?? payload?.data?.shop_id,
  );
}

export async function ingestShopeeWebhook(rawBody: Buffer): Promise<{ ok: boolean; reason?: string }> {
  let payload: any;
  try {
    payload = JSON.parse(rawBody.toString('utf8') || '{}');
  } catch {
    return { ok: false, reason: 'bad_json' };
  }

  const shopId = shopeeShopId(payload);
  const conn = shopId ? await findConnectionByShop('shopee', shopId) : null;

  const code = Number(payload?.code ?? payload?.data?.code ?? payload?.push_type);
  const eventType = `shopee_code_${Number.isNaN(code) ? 'unknown' : code}`;

  if (conn) {
    await (prisma as any).marketplaceEvent.create({
      data: {
        connection_id: conn.id,
        platform: 'shopee',
        event_type: eventType,
        payload,
      },
    });

    if (code === 10) {
      const data = payload?.data ?? payload;
      const conversationId = text(data?.conversation_id ?? data?.to_id ?? data?.from_id);
      if (conversationId) {
        let conv = await (prisma as any).marketplaceConversation.findFirst({
          where: { connection_id: conn.id, conversation_id: conversationId },
        });
        if (!conv) {
          conv = await (prisma as any).marketplaceConversation.create({
            data: {
              connection_id: conn.id,
              platform: 'shopee',
              conversation_id: conversationId,
              buyer_name: text(data?.from_name ?? data?.buyer_name) || null,
              last_message_at: new Date(),
            },
          });
        } else {
          await (prisma as any).marketplaceConversation.update({
            where: { id: conv.id },
            data: { last_message_at: new Date() },
          });
        }
        const content = text(data?.content ?? data?.message ?? data?.text);
        if (content) {
          await (prisma as any).marketplaceMessage.create({
            data: {
              conversation_id: conv.id,
              platform: 'shopee',
              message_id: text(data?.message_id) || null,
              sender: 'buyer',
              content,
            },
          });
        }
      }
    }

    const title = `Shopee: ${eventType}`;
    const detail = `shop ${shopId} · code ${code}`;
    try {
      await sendBusinessAlert('info', title, detail, `marketplace:shopee:${eventType}:${shopId}`);
    } catch {
      // soft-fail
    }
  }

  return { ok: true };
}

export async function ingestLazadaWebhook(rawBody: Buffer): Promise<{ ok: boolean; reason?: string }> {
  let payload: any;
  try {
    payload = JSON.parse(rawBody.toString('utf8') || '{}');
  } catch {
    return { ok: false, reason: 'bad_json' };
  }

  const shopId = lazadaShopId(payload);
  const conn = shopId ? await findConnectionByShop('lazada', shopId) : null;

  const messageType = Number(payload?.message_type ?? payload?.data?.message_type);
  const eventType = `lazada_msgtype_${Number.isNaN(messageType) ? 'unknown' : messageType}`;

  if (conn) {
    await (prisma as any).marketplaceEvent.create({
      data: {
        connection_id: conn.id,
        platform: 'lazada',
        event_type: eventType,
        payload,
      },
    });

    if (messageType === 2) {
      const data = payload?.data ?? payload;
      const sessionId = text(data?.session_id ?? data?.sessionId);
      if (sessionId) {
        let conv = await (prisma as any).marketplaceConversation.findFirst({
          where: { connection_id: conn.id, conversation_id: sessionId },
        });
        if (!conv) {
          conv = await (prisma as any).marketplaceConversation.create({
            data: {
              connection_id: conn.id,
              platform: 'lazada',
              conversation_id: sessionId,
              buyer_name: text(data?.buyer_name) || null,
              last_message_at: new Date(),
            },
          });
        } else {
          await (prisma as any).marketplaceConversation.update({
            where: { id: conv.id },
            data: { last_message_at: new Date() },
          });
        }
        const content = text(data?.content ?? data?.message ?? data?.text);
        const fromType = Number(data?.from_account_type ?? data?.fromAccountType);
        const sender = fromType === 2 ? 'seller' : 'buyer';
        if (content) {
          await (prisma as any).marketplaceMessage.create({
            data: {
              conversation_id: conv.id,
              platform: 'lazada',
              message_id: text(data?.message_id) || null,
              sender,
              content,
            },
          });
        }
      }
    }

    const title = `Lazada: ${eventType}`;
    const detail = `shop ${shopId} · type ${messageType}`;
    try {
      await sendBusinessAlert('info', title, detail, `marketplace:lazada:${eventType}:${shopId}`);
    } catch {
      // soft-fail
    }
  }

  return { ok: true };
}

export async function exchangeShopeeCode(code: string, shopId: string): Promise<any> {
  const partnerId = process.env.SHOPEE_PARTNER_ID || '';
  const host = process.env.SHOPEE_AUTH_HOST || 'https://open.shopee.com';
  const res = await axios.post(`${host}/api/v2/auth/token/get`, {
    code,
    shop_id: Number(shopId) || shopId,
    partner_id: Number(partnerId) || partnerId,
  });
  return res.data;
}

export async function exchangeLazadaCode(code: string): Promise<any> {
  const appKey = process.env.LAZADA_APP_KEY || '';
  const appSecret = process.env.LAZADA_APP_SECRET || '';
  const timestamp = Date.now();
  const sign = crypto
    .createHmac('sha256', appSecret)
    .update('/auth/token/create' + `app_key${appKey}code${code}sign_methodsha256timestamp${timestamp}`)
    .digest('hex')
    .toUpperCase();
  const host = process.env.LAZADA_AUTH_HOST || 'https://auth.lazada.com';
  const res = await axios.post(`${host}/rest/auth/token/create`, null, {
    params: {
      app_key: appKey,
      code,
      sign_method: 'sha256',
      timestamp,
      sign,
    },
  });
  return res.data;
}

export { findOwnedConnection };
