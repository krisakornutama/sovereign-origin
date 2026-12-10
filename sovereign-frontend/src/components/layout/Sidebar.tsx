"use client";
import { useEffect, useRef, useState } from 'react';
import { useIsSuperadmin } from '../../lib/roles';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRouter } from 'next/router';
import { authFetch } from '../../lib/apiFetch';
import { NAV_GROUPS, normalizeNavHref, sectionForPath, type NavItem } from '../../lib/navigation';
import { useFeatureStore } from '../../stores/useFeatureStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { useHideInternalNav } from '../../lib/useHideInternalNav';
import { openCommandPalette } from '../CommandPalette';
import Icon from '../ui/Icon';
import { useLanguageStore } from '../../stores/useLanguageStore';
import { useOfflineCachePurge } from '../../hooks/useOfflineCachePurge';
import {
  getGraphicsQuality,
  setGraphicsQuality,
  applyAppearance,
  type GraphicsQuality,
} from '../../lib/config';

// sidebar เป็น scroll container ของตัวเอง และหน้า (Pages Router) remount ใหม่ทุกครั้งที่สลับ
// → scrollTop หายเป็น 0 ทุกครั้ง จำไว้ระดับ module (module อยู่ข้ามการสลับหน้า) แล้วคืนให้ตอน mount
let savedSidebarScrollTop: number | null = null;

// สถานะพับ/กางเมนูลูก (ร้านอาหาร · การลงทุน) — จำข้ามหน้า/รีเฟรช
const NAV_OPEN_KEY = 'sovereign:nav-open';

/**
 * 14/10/69 — กู้ "เปลี่ยนหน้าแล้วต้องขึ้นบนสุด"
 *
 * ทั้งแอปตั้ง `scroll={false}` ไว้ทุกลิงก์ (Sidebar/MobileNav/CommandPalette
 * และลิงก์ในหน้า) = ตั้งใจไม่ให้ Next เลื่อนหน้าเอง
 * ผลคือ: อยู่หน้าที่ยาว เลื่อนลงมาแล้วกดเมนู → เปลี่ยนหน้าแล้วยังค้างที่ตำแหน่งเดิม
 * ต้องเลื่อนขึ้นมาเองทีละหน้า (เจอบ่อยที่สุดที่ /restaurant และ /business)
 *
 * ทำที่ Sidebar เพราะ mount อยู่ทุกหน้าในระบบ (53/56 — ที่เหลือคือหน้า login,
 * redirect และหน้าที่ไม่ต้องเลื่อน) และไม่ต้องไปแตะ `_app.tsx` (อยู่ในรายการห้ามแตะ)
 *
 * ข้อยกเว้น: ถ้ามี hash (เช่น /treasury#runway) ให้ Next จัดการ scroll ไปที่ anchor
 * ถ้าไม่มี hash ค่อยพากลับไปบนสุด
 */
function useScrollToTopOnRouteChange() {
  const pathname = usePathname();
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.location.hash) return;
    // รอ 1 เฟรม ให้หน้าใหม่ layout เสร็จก่อน กันเลื่อนแล้วหน้ายังไม่สูงพอ
    const id = requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => cancelAnimationFrame(id);
  }, [pathname]);
}

export default function Sidebar() {
  useScrollToTopOnRouteChange();
  // Attach logout cache purge (Sprint 2 ระยะ 3)
  useOfflineCachePurge();
  const pathname = usePathname();
  const router = useRouter();
  const asideRef = useRef<HTMLElement>(null);
  const user = useAuthStore((s) => s.user);
  const granted = useFeatureStore((s) => s.granted);
  const hasFeature = useFeatureStore((s) => s.has);
  const loadFeatures = useFeatureStore((s) => s.load);
  const t = useLanguageStore((s) => s.t);
  const isSuperadmin = useIsSuperadmin();
  // หน้าสาธารณะ + ยังไม่ล็อกอิน = ไม่ให้เห็นเมนูภายใน (บอท/ผู้เยี่ยมชมไม่ควรเห็นโครงสร้างระบบ)
  // hook ต้องเรียกทุก render (ไม่เรียกแบบมีเงื่อนไข) — คืน null ทีหลังจาก hooks ครบแล้ว
  const hideInternalNav = useHideInternalNav();
  // โมดูลที่เปิดใช้งาน (จาก GET /api/modules) — fetch ไม่สำเร็จ = แสดงทุกเมนู
  const [enabledModules, setEnabledModules] = useState<string[] | null>(null);
  // เมนูที่ผู้ใช้พับไว้ (คีย์ = href ของเมนูแม่)
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({});
  // GRAPHICS-V6: ปุ่มลัดวงรอบระดับกราฟิก (ต่ำ→ปานกลาง→สูง) — ลดทันทีตอนรู้สึกแลค ไม่ต้องเข้าหน้า Settings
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

  // ถาม /api/modules เฉพาะเมื่อรู้สิทธิ์ feature แล้ว (granted !== null) — เดิมถามตอน mount
  // ทันทีแม้ยังไม่ login: คำขอไม่มี token โดน authenticate ตี 401 บนทุกหน้า
  // (แบบเดียวกับ AgentBackgroundBadge) — SUPERADMIN ไม่ต้องโหลดสิทธิ์: ถามได้เลยเมื่อ login
  useEffect(() => {
    if (!user) return;
    if (!isSuperadmin && granted === null) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch(`${process.env.NEXT_PUBLIC_API_URL}/api/modules`);
        if (!res.ok) return;
        const body = await res.json();
        if (!cancelled) setEnabledModules(body.enabled ?? []);
      } catch {
        // offline — แสดงทุกเมนูตามค่าเริ่มต้น
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, isSuperadmin, granted]);

  // สิทธิ์ฟังก์ชั่นต่อคน: โหลด feature ที่เห็นได้ (ซ้ำได้ ไม่พัง)
  useEffect(() => {
    if (user && !isSuperadmin) loadFeatures();
  }, [user, isSuperadmin, loadFeatures]);

  // อ่านสถานะพับที่จำไว้ (หลัง hydration เท่านั้น — กัน markup ฝั่ง server ไม่ตรง client)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(NAV_OPEN_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') setOpenItems(parsed);
    } catch {
      // ข้อมูลเสีย — ใช้ค่าเริ่มต้น (กางเมื่ออยู่ใต้เมนูนั้น)
    }
  }, []);

  // อยู่ใต้เมนูไหน = กางเมนูนั้นให้เห็นตำแหน่งปัจจุบันเสมอ
  useEffect(() => {
    setOpenItems((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const item of NAV_GROUPS.flatMap((g) => g.items)) {
        if (!item.collapsible || !item.children?.length) continue;
        const base = normalizeNavHref(item.href);
        if ((pathname === base || pathname.startsWith(base + '/')) && next[item.href] !== true) {
          next[item.href] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname]);

  // บันทึกตำแหน่ง scroll ของ sidebar ก่อนเปลี่ยนหน้า (คลิกเมนู / Command Palette / Back)
  useEffect(() => {
    const save = () => {
      if (asideRef.current) savedSidebarScrollTop = asideRef.current.scrollTop;
    };
    router.events?.on('routeChangeStart', save);
    return () => {
      router.events?.off('routeChangeStart', save);
    };
  }, [router]);

  // คืนตำแหน่ง scroll ให้ sidebar ใหม่ (mount ใหม่ทุกครั้งที่สลับหน้า — หลัง layout เสร็จ)
  useEffect(() => {
    const y = savedSidebarScrollTop;
    if (y === null || !asideRef.current) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (asideRef.current) {
          asideRef.current.scrollTop = y;
          savedSidebarScrollTop = null;
        }
      });
    });
  }, []);

  const hidden = new Set<string>();
  if (enabledModules) {
    if (!enabledModules.includes('inventory')) hidden.add('/inventory');
    if (!enabledModules.includes('farm')) hidden.add('/farm');
  }
  // ซ่อนหน้าที่ไม่มีสิทธิ์ — SUPERADMIN เห็นหมด (has() คืน true เมื่อยังไม่รู้สิทธิ์)
  // sub-view (href มี #hash) ใช้สิทธิ์เดียวกันกับหน้าแม่ — เช็คจาก href ฐาน
  if (!isSuperadmin) {
    for (const item of NAV_GROUPS.flatMap((g) => g.items)) {
      if (!hasFeature(item.href.split('#')[0])) hidden.add(item.href);
    }
  }
  const navGroups = NAV_GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => !hidden.has(item.href)) }))
    .filter((group) => group.items.length > 0);

  // หน้าปัจจุบัน (มี hash ด้วย) — ใช้เป็น active state สำหรับ sub-view
  const asPath = router.asPath || pathname;
  const section = sectionForPath(pathname);
  // อยู่แท็บลูกของศูนย์ไหน = ไฮไลต์เมนูแม่ของศูนย์นั้น (เช่น /predictive → /ai)
  const sectionHas = (href: string) =>
    Boolean(section && section.tabs.some((tab) => normalizeNavHref(tab.href) === normalizeNavHref(href)));
  const itemActive = (href: string) => {
    const base = normalizeNavHref(href);
    return base === normalizeNavHref(pathname) || (base !== '/dashboard' && pathname.startsWith(base + '/')) || sectionHas(base);
  };
  const childActive = (href: string) => {
    const [base, hash] = href.split('#');
    return pathname === base && (hash ? asPath.includes('#' + hash) : true);
  };
  const itemOpen = (item: NavItem) => {
    if (!item.collapsible) return true;
    const persisted = openItems[item.href];
    if (typeof persisted === 'boolean') return persisted;
    const base = normalizeNavHref(item.href);
    return pathname === base || pathname.startsWith(base + '/');
  };
  const toggleItem = (item: NavItem) => {
    const nextOpen = !itemOpen(item);
    setOpenItems((prev) => {
      const next = { ...prev, [item.href]: nextOpen };
      try {
        localStorage.setItem(NAV_OPEN_KEY, JSON.stringify(next));
      } catch {
        // โหมดส่วนตัว/พื้นที่เต็ม — ยังพับได้ในรอบนี้
      }
      return next;
    });
  };

  if (hideInternalNav) return null;

  const linkClass = (active: boolean, extra = '') =>
    `flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] transition-all duration-150 ${extra} ${
      active
        ? 'nav-rail bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 shadow-[0_0_14px_rgba(52,211,153,0.15)]'
        : 'text-gray-400 hover:bg-gray-800/70 hover:text-gray-200 border border-transparent'
    }`;

  const primaryLink = (item: NavItem, active: boolean, extra = '') => (
    <Link href={item.href} scroll={false} className={linkClass(active, extra)}>
      <Icon name={item.icon} size={15} className={active ? 'glow-text' : 'opacity-70'} />
      <span className="truncate">{t(item.labelKey, item.label)}</span>
      <span className="ml-auto flex items-center gap-1.5">
        {item.href === '/governance-sim' && (
          <span
            title={t('common.simNoCard', 'Governance SIM — ไม่พบซิมการ์ด')}
            className="text-[9px] font-bold px-1 py-px rounded bg-red-950/60 border border-red-800/70 text-red-400 glow-text-red"
          >
            X
          </span>
        )}
        <span className={`w-1.5 h-1.5 rounded-full pulse-soft ${active ? 'bg-emerald-400 glow-dot' : 'bg-emerald-400/40'}`} />
        {active && <span className="w-1 h-3.5 rounded-full bg-emerald-400/80" />}
      </span>
    </Link>
  );

  return (
    <aside ref={asideRef} className="hud-corners w-60 shrink-0 bg-gray-900/60 border-r border-gray-800 p-3 space-y-5 hidden md:flex flex-col overflow-y-auto h-screen sticky top-0">
      {/* โลโก้ */}
      <div className="px-2 pt-1">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-md bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shadow-[0_0_12px_rgba(52,211,153,0.25)]">
            <Icon name="shield" size={13} className="text-emerald-400 glow-text" />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-gray-100 glow-text">
            SOVEREIGN
          </span>
        </div>
        <div className="eyebrow mt-1.5 pl-0.5">Command Center</div>
      </div>

      {/* ค้นหาหน้า — เปิด Command Palette (Ctrl/Cmd+K ด้วยก็ได้) */}
      <button
        onClick={openCommandPalette}
        className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-gray-800 bg-gray-800/40 text-[13px] text-gray-400 hover:text-cyan-300 hover:border-cyan-800/60 transition-colors cursor-pointer w-full"
      >
        <Icon name="search" size={14} className="text-cyan-400/80" />
        <span className="flex-1 text-left">{t('common.searchPage')}</span>
        <kbd className="text-[10px] text-gray-500 border border-gray-700 rounded px-1 py-0.5">⌘K</kbd>
      </button>

      {navGroups.map((group) => (
        <nav key={group.title} className="space-y-0.5">
          <div className="eyebrow px-2 mb-1.5">{t(group.titleKey, group.title)}</div>
          {group.items.map((item) => {
            const active = itemActive(item.href);
            const open = itemOpen(item);
            const hasChildren = Boolean(item.collapsible && item.children && item.children.length > 0);
            return (
              <div key={item.href} className="space-y-0.5">
                {hasChildren ? (
                  <div className="flex items-center gap-0.5">
                    {primaryLink(item, active, 'flex-1 min-w-0')}
                    <button
                      type="button"
                      onClick={() => toggleItem(item)}
                      aria-expanded={open}
                      aria-label={t('common.navToggle', open ? 'พับเมนู' : 'กางเมนู')}
                      className="shrink-0 p-1 rounded-md text-gray-500 hover:text-gray-200 hover:bg-gray-800/70 transition-colors"
                    >
                      <Icon name={open ? 'chevron-down' : 'chevron-right'} size={13} />
                    </button>
                  </div>
                ) : (
                  primaryLink(item, active)
                )}
                {item.children && item.children.length > 0 && (!item.collapsible || open) && (
                  <div className="ml-4 pl-2.5 border-l border-gray-800/80 space-y-0.5">
                    {item.children.map((child) => {
                      const isChildActive = childActive(child.href);
                      return (
                        <Link
                          key={child.href}
                          href={child.href} scroll={false}
                          className={`flex items-center gap-2.5 px-3 py-1 rounded-lg text-[12px] transition-all duration-150 ${
                            isChildActive
                              ? 'text-emerald-300 bg-emerald-500/5 border border-emerald-500/20'
                              : 'text-gray-500 hover:text-gray-300 hover:bg-gray-800/50 border border-transparent'
                          }`}
                        >
                          <Icon name={child.icon} size={13} className={isChildActive ? 'glow-text' : 'opacity-60'} />
                          <span className="truncate">{t(child.labelKey, child.label)}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      ))}

      {/* GRAPHICS-V6: ปุ่มลัดระดับกราฟิก — กดครั้งเดียวลด/เพิ่มระดับ ใช้ทันทีทุกหน้า */}
      <div className="mt-auto pt-4 border-t border-gray-800">
        <button
          type="button"
          onClick={cycleGraphicsQuality}
          className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-gray-800 bg-gray-800/40 text-[13px] text-gray-400 hover:text-cyan-300 hover:border-cyan-800/60 transition-colors cursor-pointer w-full"
          title={t('settings.graphics.cycleHint', 'กดเพื่อเปลี่ยนระดับกราฟิก (ต่ำ/ปานกลาง/สูง)')}
        >
          <span className="text-cyan-400/80">✦</span>
          <span className="flex-1 text-left">
            {t('settings.graphics.title', 'ระดับกราฟิก')}:{' '}
            {graphicsQuality === 'low'
              ? t('settings.graphics.low', 'ต่ำ')
              : graphicsQuality === 'medium'
                ? t('settings.graphics.medium', 'ปานกลาง')
                : t('settings.graphics.high', 'สูง')}
          </span>
        </button>
      </div>
    </aside>
  );
}
