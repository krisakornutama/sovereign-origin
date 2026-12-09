// sovereign-frontend/src/lib/businessTaxPage.ts
// ตัวช่วยล้วนของหน้า "ภาษีธุรกิจ" — แยกจาก pages/business-tax.tsx ให้เทสต์กับ gate อ่าน/รันได้ตรง ๆ
// หน้าใช้โค้ดชุดนี้ประกอบ URL เรียก API และจัดยอดจากผลลัพธ์ของ
// GET /api/business/:id/tax (backend: โมดูล business-tax.routes + thai-tax.service)

export interface BusinessTaxCalendarItem {
  key: string;
  label: string;
  due: string;
  periodLabel: string;
}

export interface BusinessTaxMonth {
  vatRate?: number;
  salesBase?: number;
  outputVat?: number;
  salesWithoutVat?: number;
  inputVat?: number;
  netVat?: number;
}

export interface BusinessTaxOverview {
  businessId?: string;
  businessName?: string;
  asOf?: string;
  vatRate?: number;
  currentVatRate?: number;
  vat?: {
    thisMonth?: BusinessTaxMonth;
    lastMonth?: BusinessTaxMonth;
  };
  year?: {
    income?: number;
    incomeVat?: number;
    expense?: number;
    expenseVat?: number;
    wht?: { received?: number; paid?: number };
    netProfitBeforeTax?: number;
  };
  cit?: {
    isSme?: boolean;
    netProfit?: number;
    grossTax?: number;
    whtCredits?: number;
    taxDue?: number;
  };
  pit?: {
    taxable?: number;
    grossTax?: number;
    taxDue?: number;
  };
  calendar?: BusinessTaxCalendarItem[];
}

/** รูปเดือน YYYY-MM เท่านั้น — กันค่าผิดรูปหลุดไป backend (backend ตอบ 400 อยู่แล้ว แต่กันตั้งแต่ต้นทาง) */
export const TAX_MONTH_INPUT_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isValidTaxMonth(v: string): boolean {
  return TAX_MONTH_INPUT_RE.test(v);
}

/** ค่าเริ่มต้นของช่องเดือน = เดือนปัจจุบัน (YYYY-MM ตามเวลาเครื่อง) */
export function currentTaxMonth(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}`;
}

/** ประกอบ URL เรียก API ภาษีของธุรกิจ — month ว่าง/ผิดรูปจะไม่ถูกแนบ (ใช้เดือนปัจจุบันฝั่ง server) */
export function buildBusinessTaxApiUrl(businessId: string, month: string): string {
  const id = encodeURIComponent(businessId.trim());
  return isValidTaxMonth(month)
    ? `/api/business/${id}/tax?month=${encodeURIComponent(month)}`
    : `/api/business/${id}/tax`;
}

/** ธุรกิจหนึ่งรายการจาก GET /api/business/mine — ใช้เติมตัวเลือกในหน้า ไม่ใช้ taxId */
export interface BusinessTaxListItem {
  id: string;
  name: string;
  vatRate?: number;
  isActive?: boolean;
  myRole?: string;
}

/** URL รายการธุรกิจของผู้ใช้ปัจจุบัน */
export function buildMyBusinessesApiUrl(): string {
  return '/api/business/mine';
}

/** จัดเงินบาทให้อ่านง่าย: 1,234.50 บาท (ค่าไม่ใช่ตัวเลข = '-') */
export function fmtBaht(n: unknown): string {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : NaN;
  if (Number.isNaN(v)) return '-';
  return `${v.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`;
}

/** อัตราภาษี 0.07 → "7%" (เศษเกิน 2 ตำแหน่งปัดตามค่าจริง) */
export function fmtRate(n: unknown): string {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : NaN;
  if (Number.isNaN(v)) return '-';
  return `${Number((v * 100).toFixed(2))}%`;
}
