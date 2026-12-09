/**
 * Business tax route — GET /api/business/:id/tax (สร้างใหม่ในโปรเจ็กต์หลัก TAXREPO-001)
 *
 * ผู้ใช้สั่งสร้างใน Sovereign Origin โปรเจ็กต์หลัก เพราะ private repo หาไม่พบ
 * เดิมมีแค่เครื่องคำนวณ thai-tax.service.ts (businessTaxOverview) แต่ไม่มี route/UI
 * ⇒ งานนี้ต่อ route อ่านอย่างเดียว: ธุรกิจของตัวเองหรือ SUPERADMIN เท่านั้น
 *
 * เขียนแบบ red-first: ก่อนมี route ไฟล์นี้ import ไม่ได้ = แดง
 */
import './setup-env';
import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mockModel, createTestServer, makeToken } from './helpers';
import { prisma } from '../src/lib/prisma';

const NOW = new Date('2026-12-09T12:00:00.000Z');
const REAL_DATE = Date;

function freezeNow() {
  class FrozenDate extends REAL_DATE {
    constructor(...args: any[]) {
      super(...(args.length ? args : [NOW.getTime()]));
    }
    static now() { return NOW.getTime(); }
  }
  (globalThis as any).Date = FrozenDate;
}
function unfreezeNow() { (globalThis as any).Date = REAL_DATE; }

const BIZ_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_BIZ_ID = '22222222-2222-2222-2222-222222222222';

function loadRouter() {
  // โหลดสดเพื่อให้ mockModel ของชุดนี้มีผล (แบบ agentMachinesRoutes)
  delete require.cache[require.resolve('../src/modules/business/business-tax.routes')];
  return require('../src/modules/business/business-tax.routes').default;
}

async function startServer() {
  const router = loadRouter();
  return createTestServer((app) => { app.use('/api/business', router); });
}

function mockBusinessRows(opts: { ownerId?: string; payments?: any[]; ledger?: any[] } = {}) {
  const ownerId = opts.ownerId ?? 'test-user';
  const business = { id: BIZ_ID, name: 'ร้านทดสอบ', vatRate: 0.07, ownerId, isActive: true };
  mockModel(prisma as any, 'business', {
    findUnique: async (args: any) => (args?.where?.id === BIZ_ID ? business : null),
  } as any);
  mockModel(prisma as any, 'businessMember', {
    findFirst: async () => null,
  } as any);
  mockModel(prisma as any, 'businessPayment', {
    findMany: async () => opts.payments ?? [],
  } as any);
  mockModel(prisma as any, 'businessLedgerEntry', {
    findMany: async () => opts.ledger ?? [],
  } as any);
  // ไม่ใช้ยอดสั่งซื้อแทนเงินสด: route ต้องอ่าน businessPayment เท่านั้น — ถ้าโค้ดเรียกหาออเดอร์ให้เทสต์แดง
  mockModel(prisma as any, 'businessOrder', {
    findMany: async () => { throw new Error('route ต้องไม่ใช้ businessOrder คำนวณภาษี'); },
  } as any);
  return business;
}

describe('GET /api/business/:id/tax — สิทธิ์และผลลัพธ์', () => {
  beforeEach(() => { freezeNow(); });

  test('ไม่มี token = 401 (authenticate กันก่อน)', async () => {
    mockBusinessRows();
    const srv = await startServer();
    try {
      const res = await fetch(`${srv.baseUrl}/api/business/${BIZ_ID}/tax`);
      assert.equal(res.status, 401);
    } finally { await srv.close(); unfreezeNow(); }
  });

  test('เจ้าของธุรกิจเห็นยอดภาษีจาก payment ที่จ่ายแล้วเท่านั้น (ปฏิเสธแล้วไม่นับ)', async () => {
    mockBusinessRows({
      payments: [
        // 107 บาทรวม VAT 7% ในเดือนปัจจุบัน → base 100, vat 7
        { amount: 107, whtAmount: 3, paidAt: new Date('2026-12-05T00:00:00Z'), order: { businessId: BIZ_ID } },
        // รายการที่ถูกปฏิเสธ (rejectedAt) ต้องไม่เข้า ภ.พ.30
        { amount: 1070, whtAmount: 0, paidAt: new Date('2026-12-06T00:00:00Z'), rejectedAt: new Date('2026-12-07T00:00:00Z'), order: { businessId: BIZ_ID } },
        // เดือนก่อนหน้า
        { amount: 107, whtAmount: 0, paidAt: new Date('2026-11-05T00:00:00Z'), order: { businessId: BIZ_ID } },
      ],
      ledger: [
        { type: 'EXPENSE', category: 'RESTOCK', amount: 107, vatAmount: 7, whtAmount: 0, createdAt: new Date('2026-12-03T00:00:00Z') },
        { type: 'INCOME', category: 'OTHER', amount: 1000, vatAmount: 0, whtAmount: 0, createdAt: new Date('2026-12-04T00:00:00Z') },
      ],
    });
    const srv = await startServer();
    try {
      const res = await fetch(`${srv.baseUrl}/api/business/${BIZ_ID}/tax`, {
        headers: { Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
      });
      const body: any = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.businessId, BIZ_ID);
      assert.equal(body.vat.thisMonth.outputVat, 7);
      assert.equal(body.vat.thisMonth.inputVat, 7);
      assert.equal(body.vat.thisMonth.netVat, 0);
      assert.equal(body.vat.lastMonth.outputVat, 7);
      assert.equal(body.year.income, 1000);
      assert.equal(body.year.expense, 107);
      // กำไรก่อนภาษี = (1000-0) - (107-7) = 900
      assert.equal(body.year.netProfitBeforeTax, 900);
    } finally { await srv.close(); unfreezeNow(); }
  });

  test('month=YYYY-MM ย้อนงวดได้ และ month ผิดรูป = 400', async () => {
    mockBusinessRows({
      payments: [{ amount: 107, whtAmount: 0, paidAt: new Date('2026-11-05T00:00:00Z'), order: { businessId: BIZ_ID } }],
    });
    const srv = await startServer();
    try {
      const ok = await fetch(`${srv.baseUrl}/api/business/${BIZ_ID}/tax?month=2026-11`, {
        headers: { Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
      });
      const body: any = await ok.json();
      assert.equal(ok.status, 200);
      assert.equal(body.vat.thisMonth.outputVat, 7);

      const bad = await fetch(`${srv.baseUrl}/api/business/${BIZ_ID}/tax?month=2026-99`, {
        headers: { Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
      });
      assert.equal(bad.status, 400);
    } finally { await srv.close(); unfreezeNow(); }
  });

  test('ไม่ใช่เจ้าของ/สมาชิก/SUPERADMIN = 403, ธุรกิจที่ไม่มี = 404', async () => {
    mockBusinessRows({ ownerId: 'someone-else' });
    const srv = await startServer();
    try {
      const token = makeToken('OPERATOR');
      const forbidden = await fetch(`${srv.baseUrl}/api/business/${BIZ_ID}/tax`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(forbidden.status, 403);

      const missing = await fetch(`${srv.baseUrl}/api/business/${OTHER_BIZ_ID}/tax`, {
        headers: { Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
      });
      assert.equal(missing.status, 404);
    } finally { await srv.close(); unfreezeNow(); }
  });

  test('id ที่ไม่ใช่ UUID = 400 (กัน Prisma โยน P2023)', async () => {
    mockBusinessRows();
    const srv = await startServer();
    try {
      const res = await fetch(`${srv.baseUrl}/api/business/not-a-uuid/tax`, {
        headers: { Authorization: `Bearer ${makeToken('SUPERADMIN')}` },
      });
      assert.equal(res.status, 400);
    } finally { await srv.close(); unfreezeNow(); }
  });
});
