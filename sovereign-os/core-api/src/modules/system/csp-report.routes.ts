// src/modules/system/csp-report.routes.ts
// ── CSP violation report (SEC-AUDIT-001) ──
// เบราว์เซอร์ส่งรายงานเมื่อหน้าเว็บถูกละเมิด Content-Security-Policy (เช่น มีคนพยายาม
// ฝังสคริปต์แปลกปลอม) — ถ้าไม่มีจุดรับ รายงานจะหายไปและเราไม่รู้ว่ามีการยิง XSS เลย
//
// หลักการ:
//   1) สาธารณะโดยจำเป็น (รายงานมาจากหน้า /login ที่ยังไม่ล็อกอินก็ต้องรับ)
//   2) rate limit ต่อ IP — กันการถม log
//   3) log อย่างเดียว ไม่เขียน DB — payload มาจากภายนอก ไว้ใจไม่ได้
//   4) ตัดทุก field ให้สั้นและคืนค่าที่ normalize แล้ว (pure function → เทสต์ได้)
import express, { Router } from 'express';
import { rateLimit } from '../../middleware/rateLimit.middleware';

const router = Router();

const cspLimiter = rateLimit({
  windowMs: 60_000,
  max: 60,
  message: 'csp-report: ส่งรายงานถี่เกินไป',
});

// application/csp-report ไม่ถูก parse โดย express.json() ทั้งแอป — parser เฉพาะ route นี้
const cspParser = express.json({ limit: '8kb', type: ['application/csp-report', 'application/reports+json', 'application/json'] });

/** ความยาวสูงสุดต่อ field — รายงานจริงสั้นกว่านี้มาก ค่าที่ยาวผิดปกติ = ของปลอม/spam */
export const MAX_CSP_FIELD = 300;

export interface CspViolation {
  documentUri: string | null;
  violatedDirective: string | null;
  effectiveDirective: string | null;
  blockedUri: string | null;
  sourceFile: string | null;
}

function clip(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length > MAX_CSP_FIELD ? trimmed.slice(0, MAX_CSP_FIELD) : trimmed;
}

/**
 * แปลง body ที่มาจากเบราว์เซอร์เป็น CspViolation
 * รองรับ 2 รูปแบบ: `{"csp-report": {...}}` (CSP2) และ array ของ Report-To (CSP3)
 * ไม่ throw ทุกกรณี — ผู้เรียกต้องตอบ 204 เสมอ ไม่ให้ beacon ค้าง
 */
export function parseCspReport(body: unknown): CspViolation {
  let raw: any = body;
  if (Array.isArray(raw)) raw = raw[0];
  if (raw && typeof raw === 'object' && raw['csp-report']) raw = raw['csp-report'];
  if (raw && typeof raw === 'object' && raw.body && typeof raw.body === 'object') raw = raw.body;
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    documentUri: clip(src['document-uri'] ?? src.documentURL ?? src.documentUri),
    violatedDirective: clip(src['violated-directive'] ?? src.violatedDirective),
    effectiveDirective: clip(src['effective-directive'] ?? src.effectiveDirective),
    blockedUri: clip(src['blocked-uri'] ?? src.blockedURL ?? src.blockedUri),
    sourceFile: clip(src['source-file'] ?? src.sourceFile),
  };
}

// POST /api/csp-report — รับรายงานแล้วจบ (ไม่แตะ DB)
router.post('/csp-report', cspLimiter, cspParser, (req, res) => {
  try {
    const report = parseCspReport(req.body);
    // log บรรทัดเดียวต่อรายงาน — ตัวเฝ้าระวัง grep "csp-violation" ได้
    console.warn(
      'csp-violation ' +
        JSON.stringify({ ...report, ip: req.ip, at: new Date().toISOString() }),
    );
  } catch {
    // payload ผิดรูป = ไม่มีอะไรต้องรายงาน (ห้ามให้ 500 เพราะ beacon จะ retry)
  }
  res.status(204).end();
});

export default router;
