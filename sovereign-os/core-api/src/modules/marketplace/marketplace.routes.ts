// src/modules/marketplace/marketplace.routes.ts
//
// ── Marketplace (Shopee/Lazada) — ดึงเข้าควบคุมโดย Sovereign Origin (MARKETPLACE-001) ──
//   webhook: รับ event จาก Shopee/Lazada (ตรวจลายเซ็น) → บันทึก + แจ้ง Telegram
//   oauth callback: แลก code → token → เก็บ connection
//   auth endpoints: จัดการ connection / event / conversation (ผูก user_id)
import { Router, type Request, type Response } from 'express';
import { asyncRoute } from '../../lib/async-handler';
import { authenticate } from '../../middleware/auth.middleware';
import {
  MarketplaceError,
  listConnections,
  createConnection,
  deleteConnection,
  listEvents,
  listConversations,
  listMessages,
  ingestShopeeWebhook,
  ingestLazadaWebhook,
  verifyShopeeSignature,
  verifyLazadaSignature,
  exchangeShopeeCode,
  exchangeLazadaCode,
  findConnectionByShop,
} from '../../services/marketplace.service';
import { sendBusinessAlert } from '../../services/telegram-alert.service';

const router = Router();

function fail(res: Response, err: unknown, where: string) {
  if (err instanceof MarketplaceError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  console.error(`${where} error:`, err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'เกิดข้อผิดพลาดในระบบ Marketplace' });
}

// ── Webhook (no auth, signature verified) ─────────────────────────────────────
router.post(
  '/webhook/shopee',
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const raw = (req as any).body as Buffer;
      const partnerKey = process.env.SHOPEE_PARTNER_KEY || '';
      const callbackUrl = `${process.env.PUBLIC_BASE_URL || 'https://sovereignoriginshop.dpdns.org'}/api/marketplace/webhook/shopee/`;
      const authHeader = String(req.headers['authorization'] || '');
      if (!verifyShopeeSignature(callbackUrl, raw, partnerKey, authHeader)) {
        res.status(401).json({ error: 'invalid signature' });
        return;
      }
      const out = await ingestShopeeWebhook(raw);
      res.json(out);
    } catch (err) {
      fail(res, err, 'POST /api/marketplace/webhook/shopee');
    }
  }),
);

router.post(
  '/webhook/lazada',
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const raw = (req as any).body as Buffer;
      const appKey = process.env.LAZADA_APP_KEY || '';
      const appSecret = process.env.LAZADA_APP_SECRET || '';
      const authHeader = String(req.headers['authorization'] || '');
      if (!verifyLazadaSignature(appKey, raw, appSecret, authHeader)) {
        res.status(401).json({ error: 'invalid signature' });
        return;
      }
      const out = await ingestLazadaWebhook(raw);
      res.json(out);
    } catch (err) {
      fail(res, err, 'POST /api/marketplace/webhook/lazada');
    }
  }),
);

// ── OAuth callbacks ───────────────────────────────────────────────────────────
router.get(
  '/oauth/shopee/callback',
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const code = String(req.query.code || '');
      const shopId = String(req.query.shop_id || req.query.shopId || '');
      if (!code || !shopId) {
        res.status(400).json({ error: 'code และ shop_id จำเป็น' });
        return;
      }
      const data = await exchangeShopeeCode(code, shopId);
      const accessToken = data?.access_token;
      const refreshToken = data?.refresh_token;
      const expiresIn = Number(data?.expire_in ?? 0);
      const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000) : null;
      // userId ไม่มีใน callback (OAuth state) — เก็บเป็น system connection โดยไม่มี user
      // ในเฟสแรก: ต้องมี userId; ถ้าไม่มีให้ตอบข้อมูลกลับให้ frontend สร้าง connection เอง
      res.json({
        ok: true,
        platform: 'shopee',
        shopId,
        accessToken,
        refreshToken,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        message: 'แลก token สำเร็จ — สร้าง connection ผ่าน POST /api/marketplace/connections',
      });
    } catch (err) {
      fail(res, err, 'GET /api/marketplace/oauth/shopee/callback');
    }
  }),
);

router.get(
  '/oauth/lazada/callback',
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const code = String(req.query.code || '');
      if (!code) {
        res.status(400).json({ error: 'code จำเป็น' });
        return;
      }
      const data = await exchangeLazadaCode(code);
      const accessToken = data?.access_token;
      const refreshToken = data?.refresh_token;
      const expiresIn = Number(data?.expires_in ?? 0);
      const expiresAt = expiresIn ? new Date(Date.now() + expiresIn * 1000) : null;
      res.json({
        ok: true,
        platform: 'lazada',
        accessToken,
        refreshToken,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        message: 'แลก token สำเร็จ — สร้าง connection ผ่าน POST /api/marketplace/connections',
      });
    } catch (err) {
      fail(res, err, 'GET /api/marketplace/oauth/lazada/callback');
    }
  }),
);

// ── Auth-scoped endpoints ─────────────────────────────────────────────────────
router.get(
  '/connections',
  authenticate,
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const out = await listConnections(req.user!.id);
      res.json({ connections: out });
    } catch (err) {
      fail(res, err, 'GET /api/marketplace/connections');
    }
  }),
);

router.post(
  '/connections',
  authenticate,
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const conn = await createConnection(req.user!.id, req.body || {});
      res.status(201).json({ connection: conn });
    } catch (err) {
      fail(res, err, 'POST /api/marketplace/connections');
    }
  }),
);

router.delete(
  '/connections/:id',
  authenticate,
  asyncRoute(async (req: Request, res: Response) => {
    try {
      await deleteConnection(req.user!.id, String(req.params.id || ''));
      res.json({ success: true });
    } catch (err) {
      fail(res, err, 'DELETE /api/marketplace/connections/:id');
    }
  }),
);

router.get(
  '/events',
  authenticate,
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const limit = Math.min(parseInt(String(req.query.limit ?? '50'), 10) || 50, 200);
      const out = await listEvents(req.user!.id, limit);
      res.json({ events: out });
    } catch (err) {
      fail(res, err, 'GET /api/marketplace/events');
    }
  }),
);

router.get(
  '/conversations',
  authenticate,
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const out = await listConversations(req.user!.id);
      res.json({ conversations: out });
    } catch (err) {
      fail(res, err, 'GET /api/marketplace/conversations');
    }
  }),
);

router.get(
  '/conversations/:id/messages',
  authenticate,
  asyncRoute(async (req: Request, res: Response) => {
    try {
      const out = await listMessages(req.user!.id, String(req.params.id || ''));
      res.json({ messages: out });
    } catch (err) {
      fail(res, err, 'GET /api/marketplace/conversations/:id/messages');
    }
  }),
);

export default router;