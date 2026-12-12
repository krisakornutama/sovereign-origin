// src/modules/tax/business-tax.routes.ts
//
// TAXREPO-001 — route ภาษีธุรกิจในโปรเจ็กต์หลัก (สร้างใหม่ 2026-12-09 ตามคำสั่งเจ้าของ)
// 12/12/69 (NEXT1-005): ย้ายจาก modules/business/ (ถูกจัดเป็นกลุ่ม Pro โดย
//   tools/verify/open-core-boundary.mjs) มา modules/tax/ ซึ่งเป็น CE — เจ้าของสั่งให้
//   ภาษีธุรกิจอยู่ในโปรเจ็กต์หลักอันเดียวแล้ว จึงไม่ควรถูกด่าน CE/Pro จับเป็นไฟล์ Pro
//   path และสิทธิ์ทุกอย่างคงเดิม (mount ที่ /api/business ใน routes.ts)
// เดิม business module ทั้งก้อนย้ายไป private repo ตั้งแต่ 5/11/69 แล้วหา repo นั้นไม่พบบนเครื่องนี้
// เจ้าของสั่ง "ปกติรวมไว้ใน Sovereign Origin โปรเจ็กต์หลักอันเดียว — ถ้าไม่มีสร้างให้"
// ⇒ ไฟล์นี้เป็น route อ่านอย่างเดียวของภาษี ไม่ได้กู้ business platform ทั้งก้อนกลับมา
//
//   GET /api/business/:id/tax           — ภาพรวมภาษี (ภ.พ.30 / รายปี / CIT / PIT / ปฏิทินยื่น)
//   GET /api/business/:id/tax?month=YYYY-MM — เลือกงวด VAT ย้อนหลัง
//   GET /api/business/mine             — รายการธุรกิจที่ผู้ใช้คนนี้อ่านภาษีได้ (ใช้เติมตัวเลือกในหน้า)
//
// สิทธิ์: authenticate + featureGuard('/business') ที่จุด mount (เหมือนรายงาน) +
// ตรวจสิทธิ์ต่อธุรกิจใน service (SUPERADMIN / เจ้าของ / OWNER·MANAGER·ACCOUNTANT)
// Express 4: async handler ที่ throw จะค้างไม่ตอบ ⇒ ทุก handler มี try/catch ของตัวเองเสมอ

import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import {
  BusinessTaxError,
  UUID_RE,
  getBusinessTaxOverview,
  listMyTaxBusinesses,
  loadBusinessForTax,
} from '../../services/business-tax.service';

const router = Router();

router.get('/mine', authenticate, async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Not authenticated' });
    const businesses = await listMyTaxBusinesses({ userId: user.id, role: user.role });
    return res.json({ businesses });
  } catch (err) {
    console.error('Business tax list error:', err);
    return res.status(500).json({ error: 'โหลดรายการธุรกิจไม่สำเร็จ' });
  }
});

router.get('/:id/tax', authenticate, async (req, res) => {
  try {
    const user = req.user;
    if (!user) return res.status(401).json({ error: 'Not authenticated' });

    const businessId = String(req.params.id || '');
    if (!UUID_RE.test(businessId)) {
      return res.status(400).json({ error: 'business id ไม่ถูกต้อง (ต้องเป็น UUID)' });
    }

    const rawMonth = req.query.month;
    const month = typeof rawMonth === 'string' && rawMonth ? rawMonth : undefined;

    const business = await loadBusinessForTax({ userId: user.id, role: user.role, businessId });
    const overview = await getBusinessTaxOverview(business, month);
    return res.json(overview);
  } catch (err) {
    if (err instanceof BusinessTaxError) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('Business tax overview error:', err);
    return res.status(500).json({ error: 'ดึงข้อมูลภาษีไม่สำเร็จ' });
  }
});

export default router;
