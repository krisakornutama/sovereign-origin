"use client";
// TAXREPO-001 — หน้าภาษีธุรกิจในโปรเจ็กต์หลัก (สร้างใหม่ 2026-12-09 ตามคำสั่งเจ้าของ)
// อ่านอย่างเดียวจาก GET /api/business/:id/tax — ไม่แก้ข้อมูล ไม่คำนวณภาษีซ้ำฝั่งหน้า
// (สูตรและอัตราทั้งหมดอยู่ที่ thai-tax.service ฝั่ง server ที่เดียว)
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { useAuthStore } from '../stores/useAuthStore';
import { useLanguageStore } from '../stores/useLanguageStore';
import { authFetch } from '../lib/apiFetch';
import { asObject } from '../lib/fetchJson';
import Sidebar from '../components/layout/Sidebar';
import PageHeader from '../components/ui/PageHeader';
import Icon from '../components/ui/Icon';
import {
  buildBusinessTaxApiUrl,
  buildMyBusinessesApiUrl,
  currentTaxMonth,
  fmtBaht,
  fmtRate,
  isValidTaxMonth,
  type BusinessTaxListItem,
  type BusinessTaxMonth,
  type BusinessTaxOverview,
} from '../lib/businessTaxPage';

function MonthCard({ title, m }: { title: string; m?: BusinessTaxMonth }) {
  const t = useLanguageStore((s) => s.t);
  return (
    <div className="card p-5 panel-cyan">
      <h2 className="text-sm font-semibold text-gray-200 mb-3">{title}</h2>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-gray-400">{t('businessTax.salesBase', 'ยอดขายก่อน VAT')}</dt>
          <dd>{fmtBaht(m?.salesBase)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-gray-400">{t('businessTax.outputVat', 'ภาษีขาย (ภ.พ.30)')}</dt>
          <dd>{fmtBaht(m?.outputVat)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-gray-400">{t('businessTax.inputVat', 'ภาษีซื้อ')}</dt>
          <dd>{fmtBaht(m?.inputVat)}</dd>
        </div>
        <div className="flex justify-between gap-3 font-semibold">
          <dt className="text-gray-300">{t('businessTax.netVat', 'VAT สุทธิ')}</dt>
          <dd>{fmtBaht(m?.netVat)}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function BusinessTaxPage() {
  const router = useRouter();
  const { user, isAuthenticated, isHydrated } = useAuthStore();
  const t = useLanguageStore((s) => s.t);
  const [businessId, setBusinessId] = useState('');
  const [businesses, setBusinesses] = useState<BusinessTaxListItem[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [month, setMonth] = useState(() => currentTaxMonth());
  const [data, setData] = useState<BusinessTaxOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadFor = useCallback(async (idRaw: string, monthRaw: string) => {
    const id = idRaw.trim();
    if (!id) {
      setError(t('businessTax.needId', 'กรอก Business ID ของธุรกิจก่อน'));
      setData(null);
      return;
    }
    if (monthRaw && !isValidTaxMonth(monthRaw)) {
      setError(t('businessTax.badMonth', 'งวดต้องเป็น YYYY-MM เช่น 2026-12'));
      setData(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(buildBusinessTaxApiUrl(id, monthRaw));
      if (!res.ok) {
        const body = asObject(await res.json().catch(() => null));
        const msg = typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`;
        throw new Error(msg);
      }
      const body = asObject<BusinessTaxOverview>(await res.json());
      if (!body) throw new Error('HTTP 200 (ข้อมูลไม่ใช่ object)');
      setData(body);
    } catch (err) {
      console.error(err);
      setData(null);
      setError(
        err instanceof Error && err.message && !err.message.startsWith('HTTP')
          ? err.message
          : t('businessTax.loadError', 'โหลดภาษีไม่สำเร็จ — ตรวจ Business ID, สิทธิ์ผู้ใช้ และว่า backend เปิดอยู่'),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  const load = useCallback(() => loadFor(businessId, month), [loadFor, businessId, month]);

  // เปิดหน้า: โหลดรายการธุรกิจของผู้ใช้ปัจจุบันก่อน แล้วเลือกธุรกิจแรกอัตโนมัติ
  // (ถ้ามี ?id= ให้ใช้ค่านั้นก่อนตามลิงก์เดิม)
  useEffect(() => {
    if (!isAuthenticated || !user || !router.isReady) return;
    let cancelled = false;
    const qId = typeof router.query.id === 'string' ? router.query.id : '';
    const qMonth = typeof router.query.month === 'string' ? router.query.month : '';
    const startMonth = qMonth || currentTaxMonth();
    if (qMonth) setMonth(qMonth);
    setListLoading(true);
    void (async () => {
      try {
        const res = await authFetch(buildMyBusinessesApiUrl());
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = asObject<{ businesses?: BusinessTaxListItem[] }>(await res.json());
        const list = Array.isArray(body?.businesses) ? body.businesses.filter((b) => b && typeof b.id === 'string') : [];
        if (cancelled) return;
        setBusinesses(list);
        const picked = qId || list[0]?.id || '';
        if (picked) {
          setBusinessId(picked);
          void loadFor(picked, startMonth);
        } else if (!qId) {
          setError(t('businessTax.noBusiness', 'ยังไม่มีธุรกิจที่บัญชีนี้ดูภาษีได้ — เป็นเจ้าของธุรกิจหรือให้ผู้ดูแลเพิ่มเป็น OWNER/MANAGER/ACCOUNTANT ก่อน'));
        }
      } catch (err) {
        if (!cancelled) {
          console.error(err);
          setError(t('businessTax.listError', 'โหลดรายการธุรกิจไม่สำเร็จ — ตรวจว่า backend เปิดอยู่และบัญชีนี้มีสิทธิ์ /business'));
        }
      } finally {
        if (!cancelled) setListLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, user, router.isReady, router.query.id, router.query.month]);

  if (!isHydrated) {
    return <div className="min-h-screen bg-gray-950 flex items-center justify-center text-gray-500">{t('common.loading', 'กำลังโหลด...')}</div>;
  }

  if (!isAuthenticated || !user) return <div className="text-white p-8">{t('businessTax.unauthorized', 'Unauthorized')}</div>;

  const year = data?.year;
  const cit = data?.cit;
  const pit = data?.pit;

  return (
    <div className="atmo-wealth min-h-screen bg-gray-950 text-gray-100 flex">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <main className="flex-1 p-4 lg:p-6 space-y-5 max-w-5xl mx-auto w-full">
          <PageHeader
            eyebrow={t('businessTax.eyebrow', 'ชีวิต & การเงิน')}
            title={t('businessTax.title', 'ภาษีธุรกิจ')}
            subtitle={t('businessTax.subtitle', 'ภ.พ.30 · ภาษีเงินได้นิติบุคคล/บุคคล · ปฏิทินยื่นภาษี — คำนวณจากยอดจ่ายจริงและสมุดบัญชีของธุรกิจ')}
            icon={<Icon name="reports" size={18} />}
          />

          <div className="card p-4 flex flex-wrap gap-3 items-end">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-400">{t('businessTax.business', 'ธุรกิจ')}</span>
              <select
                value={businessId}
                onChange={(e) => { setBusinessId(e.target.value); void loadFor(e.target.value, month); }}
                disabled={listLoading || loading}
                className="bg-gray-900 border border-gray-700 rounded px-3 py-2 w-80 max-w-full"
              >
                {businesses.length === 0 && <option value="">{listLoading ? t('businessTax.listLoading', 'กำลังโหลดรายการธุรกิจ…') : t('businessTax.noBusinessOption', 'ไม่มีธุรกิจให้เลือก')}</option>}
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>{b.name || b.id}{b.myRole ? ` (${b.myRole})` : ''}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-400">{t('businessTax.businessId', 'Business ID')}</span>
              <input
                value={businessId}
                onChange={(e) => setBusinessId(e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className="bg-gray-900 border border-gray-700 rounded px-3 py-2 w-80 max-w-full"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-400">{t('businessTax.month', 'งวด VAT (YYYY-MM)')}</span>
              <input
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                placeholder="2026-12"
                className="bg-gray-900 border border-gray-700 rounded px-3 py-2 w-36"
              />
            </label>
            <button onClick={() => void load()} disabled={loading} className="btn-primary">
              {loading ? t('businessTax.loading', 'กำลังโหลด…') : t('businessTax.load', 'ดูภาษี')}
            </button>
            <span className="text-xs text-gray-500">
              {t('businessTax.vatRateNow', 'อัตรา VAT ปัจจุบัน')}: {fmtRate(data?.currentVatRate)}
            </span>
          </div>

          {error && <div className="card px-4 py-3 text-sm text-rose-400">{error}</div>}

          {!data && !error && (
            <div className="card px-4 py-3 text-sm text-gray-400">
              {t('businessTax.hint', 'เลือกธุรกิจจากรายการ แล้วกด “ดูภาษี” — ต้องเป็นเจ้าของธุรกิจ, สมาชิก OWNER/MANAGER/ACCOUNTANT หรือ SUPERADMIN')}
            </div>
          )}

          {data && (
            <>
              <div className="text-sm text-gray-400">
                {t('businessTax.business', 'ธุรกิจ')}: <span className="text-gray-200">{data.businessName || data.businessId || '-'}</span>
                {data.asOf ? ` · ${t('businessTax.asOf', 'ข้อมูล ณ')} ${new Date(data.asOf).toLocaleString('th-TH')}` : ''}
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <MonthCard title={t('businessTax.thisMonth', 'VAT งวดที่เลือก')} m={data.vat?.thisMonth} />
                <MonthCard title={t('businessTax.lastMonth', 'VAT เดือนก่อนงวดที่เลือก')} m={data.vat?.lastMonth} />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="card p-5 panel-cyan">
                  <h2 className="text-sm font-semibold text-gray-200 mb-3">{t('businessTax.year', 'สรุปปีนี้')}</h2>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-3"><dt className="text-gray-400">{t('businessTax.income', 'รายได้รวม')}</dt><dd>{fmtBaht(year?.income)}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-gray-400">{t('businessTax.expense', 'รายจ่ายรวม')}</dt><dd>{fmtBaht(year?.expense)}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-gray-400">{t('businessTax.whtReceived', 'หัก ณ ที่จ่ายที่ได้รับ')}</dt><dd>{fmtBaht(year?.wht?.received)}</dd></div>
                    <div className="flex justify-between gap-3 font-semibold"><dt className="text-gray-300">{t('businessTax.netProfit', 'กำไรก่อนภาษี')}</dt><dd>{fmtBaht(year?.netProfitBeforeTax)}</dd></div>
                  </dl>
                </div>

                <div className="card p-5 panel-cyan">
                  <h2 className="text-sm font-semibold text-gray-200 mb-3">{t('businessTax.incomeTax', 'ภาษีเงินได้ (ประมาณการ)')}</h2>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-gray-400">ภ.ง.ด.50 ({cit?.isSme ? 'SME' : t('businessTax.standard', 'อัตรากลาง')})</dt>
                      <dd>{fmtBaht(cit?.taxDue)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-gray-400">{t('businessTax.pit', 'ภ.ง.ด.90/91 (บุคคลธรรมดา)')}</dt>
                      <dd>{fmtBaht(pit?.taxDue)}</dd>
                    </div>
                    <div className="flex justify-between gap-3 text-gray-500">
                      <dt>{t('businessTax.vatRateBiz', 'VAT ของธุรกิจ')}</dt>
                      <dd>{fmtRate(data.vatRate)}</dd>
                    </div>
                  </dl>
                </div>
              </div>

              {!!data.calendar?.length && (
                <div className="card p-5">
                  <h2 className="text-sm font-semibold text-gray-200 mb-3">{t('businessTax.calendar', 'ปฏิทินยื่น-จ่าย')}</h2>
                  <ul className="space-y-2 text-sm">
                    {data.calendar.map((c) => (
                      <li key={c.key} className="flex flex-wrap justify-between gap-2 border-b border-gray-800 pb-2 last:border-0">
                        <span>{c.label}</span>
                        <span className="text-gray-400">
                          {c.periodLabel} · {t('businessTax.due', 'ครบกำหนด')} {new Date(`${c.due}T00:00:00`).toLocaleDateString('th-TH')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="text-xs text-gray-500">
                {t('businessTax.disclaimer', 'ตัวเลขเหล่านี้เป็นเครื่องมือวางแผนภายในจากข้อมูลที่บันทึกไว้ในระบบ — ไม่ใช่เอกสารยื่นสรรพากรโดยตรง ก่อนยื่นจริงให้ตรวจกับนักบัญชี')}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
