// src/services/business-tax.service.ts
//
// TAXREPO-001 (เจ้าของสั่งสร้างใหม่ 2026-12-09): เดิมเครื่องคำนวณภาษีไทย
// (`thai-tax.service.ts` — `businessTaxOverview`) มีอยู่แล้วแต่ไม่มีใครเรียก
// เพราะ route/UI ของ business ถูกย้ายไป private repo ตั้งแต่ 5/11/69 แล้วหาไม่เจอบนเครื่องนี้
// ไฟล์นี้เป็นชั้นข้อมูลของ route ภาษีในโปรเจ็กต์หลัก: อ่านยอดจ่ายจริง + สมุดบัญชี
// แล้วประกอบด้วย `businessTaxOverview` ตัวเดิม (ไม่เขียนสูตรภาษีซ้ำ — ตัวเลขมาจาก RATES ที่เดียว)
//
// กติกาความปลอดภัยของ route นี้:
//  - อ่านอย่างเดียว ไม่แก้ข้อมูล ไม่แตะตารางของโมดูลอื่น (ธุรกิจ/จ่ายเงิน/สมุดบัญชี = เจ้าของคือ business)
//  - เห็นภาษีได้เฉพาะ SUPERADMIN, เจ้าของธุรกิจ, หรือสมาชิกตำแหน่ง OWNER/MANAGER/ACCOUNTANT
//  - ยอดขาย ภ.พ.30 นับจากเงินที่ "จ่ายแล้วจริง" (business_payments) เท่านั้น —
//    ออเดอร์ที่ยังไม่จ่ายและรายการที่ถูกปฏิเสธ (rejectedAt) ไม่เข้าฐานภาษี

import { prisma } from '../lib/prisma';
import { businessTaxOverview, endOfMonth } from './thai-tax.service';

export class BusinessTaxError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** UUID แบบที่คอลัมน์ @db.Uuid รับได้ — กัน id ทั่วไปหลุดเข้า Prisma แล้วโยน P2023 (500 ทั้งที่ควรเป็น 400) */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** เดือนที่เลือกต้องเป็น YYYY-MM และเดือนจริง 01–12 (thai-tax.endOfMonth โยนถ้าผิดรูป — route แปลงเป็น 400 ก่อน) */
export const TAX_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** ตำแหน่งสมาชิกธุรกิจที่อ่านภาษีได้ — VIEWER/SALES/TECHNICIAN/STOCK_KEEPER ไม่เห็นข้อมูลภาษี */
const TAX_READ_POSITIONS = new Set(['OWNER', 'MANAGER', 'ACCOUNTANT']);

export interface BusinessTaxAccessArgs {
  userId: string;
  role: string;
  businessId: string;
}

export interface BusinessTaxBusiness {
  id: string;
  name: string;
  vatRate: number;
  ownerId: string;
}

export interface BusinessTaxListItem {
  id: string;
  name: string;
  vatRate: number;
  isActive: boolean;
  myRole: 'OWNER' | 'MANAGER' | 'ACCOUNTANT' | 'SUPERADMIN';
}

/** รายการธุรกิจที่ผู้ใช้คนนี้อ่านภาษีได้ — ไม่คืน taxId หรือข้อมูลส่วนตัวอื่น */
export async function listMyTaxBusinesses(args: { userId: string; role: string }): Promise<BusinessTaxListItem[]> {
  const rows = await prisma.business.findMany({
    where: args.role === 'SUPERADMIN' ? {} : {
      OR: [
        { ownerId: args.userId },
        { members: { some: { userId: args.userId, position: { in: [...TAX_READ_POSITIONS] } } } },
      ],
    },
    select: { id: true, name: true, vatRate: true, ownerId: true, isActive: true, members: { where: { userId: args.userId }, select: { position: true }, take: 1 } },
    orderBy: { name: 'asc' },
  });
  return rows.map((b) => ({
    id: b.id,
    name: b.name,
    vatRate: b.vatRate,
    isActive: b.isActive,
    myRole: b.ownerId === args.userId ? 'OWNER' : args.role === 'SUPERADMIN' ? 'SUPERADMIN' : (String(b.members?.[0]?.position ?? 'ACCOUNTANT') as BusinessTaxListItem['myRole']),
  }));
}

/** โหลดธุรกิจ + ตรวจสิทธิ์อ่านภาษี — ไม่พบ = 404, ไม่มีสิทธิ์ = 403 (id ผิดรูปให้ route ตอบ 400 ก่อนเรียก) */
export async function loadBusinessForTax(args: BusinessTaxAccessArgs): Promise<BusinessTaxBusiness> {
  const business = await prisma.business.findUnique({
    where: { id: args.businessId },
    select: { id: true, name: true, vatRate: true, ownerId: true },
  });
  if (!business) throw new BusinessTaxError(404, 'ไม่พบธุรกิจนี้');

  if (args.role === 'SUPERADMIN' || business.ownerId === args.userId) return business;

  const member = await prisma.businessMember.findFirst({
    where: { businessId: args.businessId, userId: args.userId },
    select: { position: true },
  });
  if (member && TAX_READ_POSITIONS.has(String(member.position))) return business;

  throw new BusinessTaxError(403, 'ไม่มีสิทธิ์ดูภาษีของธุรกิจนี้');
}

/**
 * ภาพรวมภาษีของธุรกิจหนึ่งราย — คืนรูปเดียวกับ `businessTaxOverview`
 * บวก `businessId`/`businessName` ให้หน้าเว็บแสดงได้โดยไม่ต้องเดา
 *
 * หน้าต่างวันที่ที่ดึง: ปีนี้ (ฐาน CIT/PIT รายปี) และงวดที่เลือกย้อนหลัง (ภ.พ.30)
 * เอาจุดเริ่มที่เร็วกว่าในสองก้อนนี้ เพื่อให้ ?month= ย้อนหลังยังเห็นยอดเดือนก่อนหน้านั้นด้วย
 */
export async function getBusinessTaxOverview(
  business: BusinessTaxBusiness,
  month?: string,
  now: Date = new Date(),
): Promise<Record<string, unknown>> {
  let anchor = now;
  if (month) {
    if (!TAX_MONTH_RE.test(month)) throw new BusinessTaxError(400, 'month ต้องเป็นรูปแบบ YYYY-MM');
    anchor = endOfMonth(month);
  }

  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const selectedPrevStart = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - 1, 1));
  const windowStart = selectedPrevStart < yearStart ? selectedPrevStart : yearStart;

  const [payments, ledger] = await Promise.all([
    prisma.businessPayment.findMany({
      where: {
        order: { businessId: business.id },
        rejectedAt: null,
        paidAt: { gte: windowStart },
      },
      select: { amount: true, whtAmount: true, paidAt: true, rejectedAt: true },
      orderBy: { paidAt: 'asc' },
    }),
    prisma.businessLedgerEntry.findMany({
      where: { businessId: business.id, createdAt: { gte: windowStart } },
      select: { type: true, category: true, amount: true, vatAmount: true, whtAmount: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  const overview = businessTaxOverview({
    vatRate: business.vatRate,
    // ยอดในใบเสร็จเป็น "รวม VAT" เสมอ และธุรกิจนี้ใช้อัตราเดียวทั้งร้าน (Business.vatRate)
    // กรอง rejectedAt ซ้ำในโค้ดด้วย — กันกรณี where ถูกแก้/ข้อมูลดิบหลุดเข้ามา (เงินที่ปฏิเสธไม่ใช่รายได้)
    salesPayments: payments
      .filter((p) => !p.rejectedAt)
      .map((p) => ({ amount: p.amount, vatRate: business.vatRate, paidAt: p.paidAt })),
    ledger: ledger.map((l) => ({
      type: l.type,
      category: l.category,
      amount: l.amount,
      vatAmount: l.vatAmount,
      whtAmount: l.whtAmount,
      createdAt: l.createdAt,
    })),
    month,
    now,
  });

  return { ...overview, businessId: business.id, businessName: business.name };
}
