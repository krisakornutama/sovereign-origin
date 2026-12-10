"use client";
import Link from 'next/link';
import { useIsSuperadmin } from '../../lib/roles';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { openCommandPalette } from '../CommandPalette';
import { useFeatureStore } from '../../stores/useFeatureStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useLanguageStore } from '../../stores/useLanguageStore';
import { useHideInternalNav } from '../../lib/useHideInternalNav';
import Icon from '../ui/Icon';
import { NAV_GROUPS, normalizeNavHref, sectionForPath } from '../../lib/navigation';
import { themeClassForPath } from '../ui/PageHeader';
import { useCircadianAtmo, atmoNavStyle } from '../../lib/useCircadian';
import { applyAppearance, getGraphicsQuality, setGraphicsQuality, type GraphicsQuality } from '../../lib/config';

// เมนูหลักบนมือถือ/แท็บเล็ต — Sidebar จะหายไปบนจอเล็ก เลยต้องมีทางนำทางนี้
// (flex-wrap แสดงครบทุกเมนู ไม่ต้องไปหาเมนู)
// รายการมาจาก NAV_GROUPS ใน lib/navigation.ts โดยตรง — หน้าใหม่ที่เพิ่มที่นั่น
// จะไปโผล่บนมือถืออัตโนมัติ (เดิม hardcode ซ้ำแล้วตกขบวนหน้าใหม่ เช่น /restaurant)
const ITEMS: Array<{ href: string; label: string; labelKey: string; icon: string }> = [
  ...NAV_GROUPS.flatMap((g) => g.items),
  { href: 'palette', label: 'ค้นหา', labelKey: 'common.search', icon: 'search' },
];

export default function MobileNav() {
  const pathname = usePathname();
  // สีเน้นของเมนูตามธีมหน้าปัจจุบัน (atmo-*) — ไม่มีธีม = ตามเวลาของวัน (circadian)
  // (เรียก hook ตรง ๆ เสมอ — hook ห้ามเรียกแบบมีเงื่อนไข)
  const routeAtmo = themeClassForPath(pathname || '/');
  const circadianAtmo = useCircadianAtmo();
  const atmo = routeAtmo || circadianAtmo;
  const user = useAuthStore((s) => s.user);
  const hasFeature = useFeatureStore((s) => s.has);
  const loadFeatures = useFeatureStore((s) => s.load);
  const t = useLanguageStore((s) => s.t);
  const isSuperadmin = useIsSuperadmin();
  // GRAPHICS-V7 (ข้อ 1): ปุ่มลัดวงรอบระดับกราฟิกบนมือถือ/แท็บเล็ต — Sidebar ซ่อนบนจอเล็ก
  // จึงย้ายปุ่มชุดเดียวกับ Sidebar มาไว้แถบล่างนี้ ใช้ค่า GraphicsQuality ชุดเดิมทั้งระบบ
  const [graphicsQuality, setGraphicsQualityState] = useState<GraphicsQuality>('high');
  useEffect(() => {
    setGraphicsQualityState(getGraphicsQuality());
  }, []);
  const cycleGraphicsQuality = () => {
    const next: GraphicsQuality =
      graphicsQuality === 'high' ? 'medium' : graphicsQuality === 'medium' ? 'low' : 'high';
    setGraphicsQuality(next);
    setGraphicsQualityState(next);
    applyAppearance();
  };
  const graphicsLabel =
    graphicsQuality === 'low'
      ? t('settings.graphics.low', 'ต่ำ')
      : graphicsQuality === 'medium'
        ? t('settings.graphics.medium', 'ปานกลาง')
        : t('settings.graphics.high', 'สูง');
  // หน้าสาธารณะ + ยังไม่ล็อกอิน = ไม่ให้เห็นแถบเมนูภายใน (เหตุผล/กติกา: lib/useHideInternalNav.ts)
  const hideInternalNav = useHideInternalNav();

  useEffect(() => {
    if (user && !isSuperadmin) loadFeatures();
  }, [user, isSuperadmin, loadFeatures]);

  // ซ่อนหน้าที่ไม่มีสิทธิ์ — SUPERADMIN เห็นหมด (has() คืน true เมื่อยังไม่รู้สิทธิ์)
  const visibleItems = ITEMS.filter(
    (item) => item.href === 'palette' || isSuperadmin || hasFeature(item.href)
  );
  // อยู่แท็บลูกของศูนย์ไหน = ไฮไลต์เมนูแม่ (เช่น /predictive → /ai, /backup → /settings)
  const section = sectionForPath(pathname || '/');
  const active = (href: string) =>
    pathname === href ||
    (href !== '/dashboard' && pathname.startsWith(href + '/')) ||
    Boolean(section && section.tabs.some((tab) => normalizeNavHref(tab.href) === normalizeNavHref(href)));

  // C4: แถบ fixed ทับเนื้อหาท้ายหน้า → ปุ่มโดนบังแล้วคลิกเจาะไปเมนูล่าง.
  // วัดความสูงตัวเองด้วย ResizeObserver (ครอบ wrap 2 แถว + safe-area) แล้ววาง spacer ใน flow —
  // เนื้อหาจะไม่มีวันไปอยู่ใต้แถบนำทางอีก บนจอใหญ่ (md+) spacer = 0 จึงไม่กระทบเดิม
  const navRef = useRef<HTMLElement>(null);
  const [spacerH, setSpacerH] = useState(0);
  useEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      // จอใหญ่: nav ถูกซ่อนด้วย md:hidden → rect กว้าง/สูง 0 → ไม่ต้องมี spacer
      // (ห้ามใช้ offsetParent — เป็น null เสมอสำหรับ position: fixed)
      const r = el.getBoundingClientRect();
      setSpacerH(r.height > 0 && r.width > 0 ? el.offsetHeight : 0);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  if (hideInternalNav) return null;

  return (
    <>
      <div aria-hidden className="md:hidden" style={{ height: spacerH }} />
      <nav
        ref={navRef}
        aria-label={t('common.mobileMenu', 'เมนูหลัก (มือถือ)')}
        className={`${atmo} fixed bottom-0 inset-x-0 z-40 md:hidden bg-gray-900/95 border-t border-gray-800 backdrop-blur-md`}
        style={{ ...atmoNavStyle(atmo), borderColor: 'color-mix(in srgb, var(--atmo-nav) 26%, transparent)' }}
      >
      {/* flex-wrap: แสดงครบทุกเมนู (เดิมเลื่อนแนวนอนแล้วคนไม่รู้ว่ามีเมนูต่อ) */}
      <div className="flex flex-wrap justify-center">
        {visibleItems.map((item) =>
          item.href === 'palette' ? (
            <button
              key="palette"
              onClick={openCommandPalette}
              className="flex flex-col items-center justify-center gap-1 px-3 py-2 border-t-2 border-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-800/60"
            >
              <Icon name={item.icon} size={17} />
              <span className="text-[10px] font-medium">{t(item.labelKey, item.label)}</span>
            </button>
          ) : (
          <Link
            key={item.href}
            href={item.href} scroll={false}
            className={`flex flex-col items-center justify-center gap-1 px-3 py-2 border-t-2 transition ${
              active(item.href)
                ? ''
                : 'border-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-800/60'
            }`}
            style={active(item.href) ? {
              borderColor: 'var(--atmo-nav)',
              color: 'var(--atmo-nav-text)',
              backgroundColor: 'color-mix(in srgb, var(--atmo-nav) 10%, transparent)',
              boxShadow: '0 -2px 12px color-mix(in srgb, var(--atmo-nav) 22%, transparent)',
            } : undefined}
          >
            <Icon name={item.icon} size={17} />
            <span className="text-[10px] font-medium">{t(item.labelKey, item.label)}</span>
          </Link>
          )
        )}
        {/* GRAPHICS-V7: ปุ่มลัดระดับกราฟิก — กดวงรอบ ต่ำ→ปานกลาง→สูง ใช้ทันทีทุกหน้า */}
        <button
          key="graphics"
          type="button"
          onClick={cycleGraphicsQuality}
          title={t('settings.graphics.cycleHint', 'กดเพื่อเปลี่ยนระดับกราฟิก (ต่ำ/ปานกลาง/สูง)')}
          className="flex flex-col items-center justify-center gap-1 px-3 py-2 border-t-2 border-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-800/60"
        >
          <Icon name="sparkles" size={17} />
          <span className="text-[10px] font-medium">{graphicsLabel}</span>
        </button>
      </div>
      {/* พื้นที่กันเนื้อหาถูกบังโดยแถบนำทาง */}
      <div className="h-[env(safe-area-inset-bottom)]" />
      </nav>
    </>
  );
}
