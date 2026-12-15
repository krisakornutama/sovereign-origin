// src/modules/mobile/mobile.routes.ts
// MOBILE-PAIR-001 — pair a phone with a Sovereign Origin server using a
// short-lived code shown as QR in the web Settings page.
//
// Flow:
//   1. Logged-in web user asks POST /api/mobile/pairing-code
//      → { code, expires_at, expires_in } (valid 5 minutes, HMAC-signed, stateless)
//   2. Web shows a QR with: sovereign-pair:1|<server origin>|<code>
//   3. Phone scans the QR and calls POST /api/mobile/pair { code }
//      → { token, user } — a 90-day JWT with mfa_verified=true + client='mobile'
//
// Why stateless: no new table, no migration. Changing the password bumps
// User.token_version, which invalidates every issued mobile token.
import { Router } from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { prisma } from '../../lib/prisma';
import { config } from '../../config';
import { authenticate } from '../../middleware/auth.middleware';
import { verifyJwt } from '../../lib/jwt-verify';
import { rateLimit } from '../../middleware/rateLimit.middleware';
import { AuditService } from '../../services/audit.service';

const PAIR_TTL_SECONDS = 5 * 60;
const PAIR_PREFIX = 'sovpair.v1.';
const MOBILE_TOKEN_TTL = '90d';
const MOBILE_MAX_DEVICES = Number(process.env.MOBILE_MAX_DEVICES || 5);

export function serverFingerprint(): string {
  return crypto.createHash('sha256').update(`${config.jwtSecret}:mobile-pair`).digest('hex').slice(0, 16);
}

function pairKey(): string {
  return `${config.jwtSecret}:mobile-pair`;
}

function sign(payloadB64: string): string {
  return crypto.createHmac('sha256', pairKey()).update(payloadB64).digest('base64url');
}

export interface PairingPayload {
  uid: string;
  tv: number;
  exp: number;
  n: string;
}

/** Create a short-lived pairing code bound to one user and their current token_version. */
export function createPairingCode(
  userId: string,
  tokenVersion: number,
  nowMs: number = Date.now(),
): { code: string; expires_at: string; expires_in: number; server_fingerprint: string } {
  const payload: PairingPayload = {
    uid: userId,
    tv: tokenVersion,
    exp: Math.floor(nowMs / 1000) + PAIR_TTL_SECONDS,
    n: crypto.randomBytes(8).toString('hex'),
  };
  const b64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return {
    code: `${PAIR_PREFIX}${b64}.${sign(b64)}`,
    expires_at: new Date(nowMs + PAIR_TTL_SECONDS * 1000).toISOString(),
    expires_in: PAIR_TTL_SECONDS,
    server_fingerprint: serverFingerprint(),
  };
}

/** Verify a pairing code. Returns the payload, or null when invalid/expired. */
export function verifyPairingCode(code: string, nowMs: number = Date.now()): PairingPayload | null {
  if (typeof code !== 'string' || !code.startsWith(PAIR_PREFIX)) return null;
  const body = code.slice(PAIR_PREFIX.length);
  const dot = body.lastIndexOf('.');
  if (dot <= 0) return null;
  const b64 = body.slice(0, dot);
  const sig = body.slice(dot + 1);
  if (!b64 || !sig) return null;

  const expected = sign(b64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  let payload: PairingPayload;
  try {
    payload = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload.uid !== 'string' || typeof payload.exp !== 'number') return null;
  if (payload.exp * 1000 <= nowMs) return null;
  return payload;
}

const router = Router();

// MOBILE-PAIR-LOCKOUT-001: persisted lockout (survives restarts / multi-instance).
const PAIR_LOCKOUT_THRESHOLD = 5;
const PAIR_LOCKOUT_MS = 15 * 60 * 1000;

async function pairingLockoutMiddleware(req: any, res: any, next: any) {
  const key = String(req.ip || req.socket?.remoteAddress || 'unknown');
  try {
    const row = await prisma.pairingLockout.findUnique({ where: { key } });
    if (row?.locked_until && row.locked_until.getTime() > Date.now()) {
      const retry = Math.max(1, Math.ceil((row.locked_until.getTime() - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({ error: 'Too many pairing attempts — try again later' });
    }
  } catch { /* ignore DB errors, fail open */ }
  // Record outcome after response is sent.
  res.on('finish', () => {
    const status = res.statusCode;
    if (status >= 400) {
      void (async () => {
        try {
          const row = await prisma.pairingLockout.upsert({
            where: { key },
            create: { key, failed_count: 1 },
            update: { failed_count: { increment: 1 } },
          });
          if ((row.failed_count ?? 0) >= PAIR_LOCKOUT_THRESHOLD) {
            await prisma.pairingLockout.update({
              where: { key },
              data: { locked_until: new Date(Date.now() + PAIR_LOCKOUT_MS) },
            });
          }
        } catch { /* ignore */ }
      })();
    } else {
      void prisma.pairingLockout.delete({ where: { key } }).catch(() => {});
    }
  });
  next();
}

export const codeLimiter = rateLimit({
  windowMs: 60_000,
  max: 15,
  message: 'Too many pairing codes requested — try again later',
});

// Brute-force protection on the public pair endpoint: the code is the
// credential, so lock the client out with exponential backoff after a
// handful of failed attempts (consistent with the auth account lockout).
export const pairLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  backoff: true,
  maxBlockMs: 24 * 60 * 60 * 1000,
  message: 'Too many pairing attempts — try again later',
});

// Rate limits for token-lifecycle endpoints (rotate/revoke).
export const rotateLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many token rotations — try again later',
});
export const revokeLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  message: 'Too many revocation requests — try again later',
});

// POST /api/mobile/pairing-code — authenticated web user creates a QR code
router.post('/pairing-code', pairingLockoutMiddleware, codeLimiter, authenticate, async (req, res) => {
  try {
    const authHeader = req.headers.authorization || '';
    const decoded = verifyJwt(authHeader.split(' ')[1]) as any;
    const tokenVersion = Number(decoded?.token_version ?? 0);
    const result = createPairingCode(req.user!.id, tokenVersion);
    return res.json(result);
  } catch (err) {
    console.error('Mobile pairing-code error:', err);
    return res.status(500).json({ error: 'Failed to create pairing code' });
  }
});

// POST /api/mobile/pair — public (the code is the credential), exchanges code for a mobile token
router.post('/pair', pairingLockoutMiddleware, pairLimiter, async (req, res) => {
  try {
    const code = String(req.body?.code ?? '').trim();
    const deviceId = typeof req.body?.device_id === 'string' ? req.body.device_id.trim().slice(0, 128) : '';
    const label = typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 64) : null;
    const payload = verifyPairingCode(code);
    if (!payload) {
      return res.status(400).json({ error: 'Pairing code is invalid or expired' });
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.uid },
      select: {
        id: true,
        username: true,
        role: true,
        assigned_node_id: true,
        token_version: true,
        mobile_token_version: true,
        must_change_password: true,
      },
    });
    if (!user) {
      return res.status(400).json({ error: 'Pairing code is invalid or expired' });
    }
    if (Number(user.token_version ?? 0) !== Number(payload.tv)) {
      return res.status(400).json({ error: 'Pairing code is invalid or expired' });
    }
    if (user.must_change_password === true) {
      return res.status(403).json({ error: 'Password change required', code: 'MUST_CHANGE_PASSWORD' });
    }

    // MOBILE-DEVICE-001: cap paired (non-revoked) devices per user.
    const activeCount = await prisma.mobileDevice.count({
      where: { user_id: user.id, revoked_at: null },
    });
    if (activeCount >= MOBILE_MAX_DEVICES) {
      return res.status(409).json({ error: 'Device limit reached', code: 'DEVICE_LIMIT_REACHED' });
    }

    const device = await prisma.mobileDevice.create({
      data: {
        user_id: user.id,
        device_id: deviceId || null,
        label,
      },
    });
    const dfp = deviceId ? crypto.createHash('sha256').update(deviceId).digest('hex').slice(0, 16) : null;

    void AuditService.logAction({ userId: user.id, actionType: 'MOBILE_PAIR', payload: { deviceId: device.id, clientDeviceId: deviceId || null } });

    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role,
        assigned_node_id: user.assigned_node_id,
        mfa_verified: true,
        must_change_password: false,
        token_version: user.token_version,
        mobile_token_version: user.mobile_token_version ?? 0,
        client: 'mobile',
        did: device.id,
        dfp,
        dtv: 0,
      },
      config.jwtSecret,
      { expiresIn: MOBILE_TOKEN_TTL, algorithm: 'HS256' },
    );

    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        assigned_node_id: user.assigned_node_id ?? null,
      },
    });
  } catch (err) {
    console.error('Mobile pair error:', err);
    return res.status(500).json({ error: 'Pairing failed' });
  }
});

// POST /api/mobile/rotate — exchange current mobile token for a fresh one (token rotation on app open)
// Token-family reuse detection: if a stale/revoked token is presented, revoke ALL devices for the user.
router.post('/rotate', pairingLockoutMiddleware, rotateLimiter, authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        username: true,
        role: true,
        assigned_node_id: true,
        token_version: true,
        mobile_token_version: true,
        must_change_password: true,
      },
    });
    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }
    if (user.must_change_password === true) {
      return res.status(403).json({ error: 'Password change required', code: 'MUST_CHANGE_PASSWORD' });
    }

    const did = (req.user as any)?.did;
    let device: any = null;
    if (did) {
      device = await prisma.mobileDevice.findUnique({
        where: { id: String(did) },
        select: { id: true, user_id: true, revoked_at: true, token_version: true, device_id: true, label: true },
      });
      if (!device || device.user_id !== user.id || device.revoked_at) {
        return res.status(401).json({ error: 'Mobile device revoked', code: 'MOBILE_DEVICE_REVOKED' });
      }
      const presentedDtv = Number((req.user as any)?.dtv ?? 0);
      if (presentedDtv !== Number(device.token_version ?? 0)) {
        // Reuse detected — invalidate the whole family.
        await prisma.user.update({
          where: { id: user.id },
          data: { mobile_token_version: { increment: 1 } },
        });
        await prisma.mobileDevice.updateMany({
          where: { user_id: user.id, revoked_at: null },
          data: { revoked_at: new Date() },
        });
        void AuditService.logAction({ userId: user.id, actionType: 'MOBILE_TOKEN_REUSE_DETECTED', payload: { deviceId: String(did) } });
        return res.status(401).json({ error: 'Token reuse detected', code: 'TOKEN_REUSE_DETECTED' });
      }
    }

    let newDtv = 0;
    if (device) {
      const updated = await prisma.mobileDevice.update({
        where: { id: device.id },
        data: { token_version: { increment: 1 } },
        select: { token_version: true },
      });
      newDtv = Number(updated.token_version ?? 1);
    }
    const dfp = (req.user as any)?.dfp ?? (device?.device_id ? crypto.createHash('sha256').update(device.device_id).digest('hex').slice(0, 16) : null);

    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role,
        assigned_node_id: user.assigned_node_id,
        mfa_verified: true,
        must_change_password: false,
        token_version: user.token_version,
        mobile_token_version: user.mobile_token_version ?? 0,
        client: 'mobile',
        did: did ?? null,
        dfp,
        dtv: newDtv,
      },
      config.jwtSecret,
      { expiresIn: MOBILE_TOKEN_TTL, algorithm: 'HS256' },
    );

    return res.json({ token });
  } catch (err) {
    console.error('Mobile rotate error:', err);
    return res.status(500).json({ error: 'Token rotation failed' });
  }
});

// POST /api/mobile/revoke — invalidate all mobile tokens for this user (panic wipe)
router.post('/revoke', pairingLockoutMiddleware, revokeLimiter, authenticate, async (req, res) => {
  try {
    // Bump mobile_token_version only — web session (token_version) stays valid.
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { mobile_token_version: { increment: 1 } },
    });
    // Revoke every paired device row for this user.
    await prisma.mobileDevice.updateMany({
      where: { user_id: req.user!.id, revoked_at: null },
      data: { revoked_at: new Date() },
    });
    void AuditService.logAction({ userId: req.user!.id, actionType: 'MOBILE_REVOKE_ALL', payload: {} });
    return res.json({ revoked: true });
  } catch (err) {
    console.error('Mobile revoke error:', err);
    return res.status(500).json({ error: 'Token revocation failed' });
  }
});

// GET /api/mobile/devices — list paired phones for this user
router.get('/devices', authenticate, async (req, res) => {
  try {
    const devices = await prisma.mobileDevice.findMany({
      where: { user_id: req.user!.id },
      orderBy: { created_at: 'desc' },
      select: { id: true, device_id: true, label: true, revoked_at: true, created_at: true, last_seen: true },
    });
    return res.json({ devices });
  } catch (err) {
    console.error('Mobile devices list error:', err);
    return res.status(500).json({ error: 'Failed to list devices' });
  }
});

// POST /api/mobile/devices/:id/revoke — revoke one paired phone
router.post('/devices/:id/revoke', authenticate, async (req, res) => {
  try {
    const id = String(req.params.id);
    const dev = await prisma.mobileDevice.findFirst({ where: { id, user_id: req.user!.id } });
    if (!dev) {
      return res.status(404).json({ error: 'Device not found' });
    }
    if (!dev.revoked_at) {
      await prisma.mobileDevice.update({ where: { id }, data: { revoked_at: new Date() } });
    }
    void AuditService.logAction({ userId: req.user!.id, actionType: 'MOBILE_REVOKE_DEVICE', payload: { deviceId: id } });
    return res.json({ revoked: true });
  } catch (err) {
    console.error('Mobile device revoke error:', err);
    return res.status(500).json({ error: 'Device revocation failed' });
  }
});

// GET /api/mobile/version-check — app version gate (dependency-free)
router.get('/version-check', (req, res) => {
  const platform = String(req.query?.platform ?? 'android');
  const clientVersion = String(req.query?.version ?? '0.0.0');
  const minVersion = process.env.MOBILE_MIN_VERSION || '1.0.0';
  const latestVersion = process.env.MOBILE_LATEST_VERSION || minVersion;
  const cmp = (a: string, b: string) => {
    const pa = a.split('.').map((x) => Number(x) || 0);
    const pb = b.split('.').map((x) => Number(x) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const x = pa[i] ?? 0;
      const y = pb[i] ?? 0;
      if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  };
  const forceUpdate = cmp(clientVersion, minVersion) < 0;
  res.json({
    platform,
    minVersion,
    latestVersion,
    forceUpdate,
    message: forceUpdate ? 'Please update Sovereign Mobile to continue.' : 'OK',
  });
});

export default router;
