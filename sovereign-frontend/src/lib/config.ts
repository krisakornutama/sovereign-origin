// src/lib/config.ts
// ค่ากำหนดของผู้ใช้ที่เก็บใน localStorage (ตั้งจากหน้า /settings)
// ค่าเหล่านี้ override ค่า env (NEXT_PUBLIC_*) ตอน runtime โดยไม่ต้อง build ใหม่

const API_URL_KEY = 'sovereign-api-url';
const THEME_KEY = 'sovereign-theme';
const FONT_SCALE_KEY = 'sovereign-font-scale';
const GRAPHICS_KEY = 'sovereign-graphics-quality';

const DEFAULT_API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
const DEFAULT_WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3001';

function getStored(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setStored(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // localStorage อาจไม่พร้อมใช้งาน (privacy mode ฯลฯ) – ignore
  }
}

// ---------- API URL (ใช้กับ WebSocket ด้วย) ----------

export function getApiUrl(): string {
  // I4c (29/9/69): เมื่อเปิดผ่านโดเมนสาธารณะ (Cloudflare Tunnel — sovereignoriginshop.dpdns.org)
  // เบราว์เซอร์ผู้มาเยือนไม่มี localhost:3001 ของเครื่องเรา — ใช้ same-origin แล้วให้ tunnel
  // เดินทาง /api/* ต่อไปยัง core-api ฝั่งหลัง firewall (WAF อนุญาตเฉพาะ endpoint สาธารณะ)
  if (typeof window !== 'undefined') {
    const h = window.location.hostname;
    const isLocal = /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h);
    if (!isLocal) return window.location.origin;
  }
  return getStored(API_URL_KEY)?.trim() || DEFAULT_API_URL;
}

export function getWsUrl(): string {
  return getStored(API_URL_KEY)?.trim() || DEFAULT_WS_URL;
}

// ---------- โดเมนเว็บสาธารณะ (ร้าน/catalog) ----------
// 14/10/69: หน้า public (shop/community/trace...) ย้ายออกไป repo เว็บแล้ว
// แอปเดสก์ท็อปจึงต้องลิงก์ออกไปที่โดเมนจริง ไม่ใช่ path ในแอป (ซึ่งตอบ 404)
export const DEFAULT_PUBLIC_SITE_URL = 'https://sovereignoriginshop.dpdns.org';

export function getPublicSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_PUBLIC_SITE_URL || DEFAULT_PUBLIC_SITE_URL).replace(/\/+$/, '');
}

export function setApiUrl(url: string | null): void {
  setStored(API_URL_KEY, url);
}

// ---------- ธีม ----------

export type Theme = 'dark' | 'light';

export function getTheme(): Theme {
  return getStored(THEME_KEY) === 'light' ? 'light' : 'dark';
}

export function setTheme(theme: Theme): void {
  setStored(THEME_KEY, theme);
}

// ---------- ขนาดตัวอักษร ----------

export type FontScale = 'small' | 'normal' | 'large';

const FONT_SCALE_PX: Record<FontScale, string> = {
  small: '14px',
  normal: '16px',
  large: '18px',
};

export function getFontScale(): FontScale {
  const value = getStored(FONT_SCALE_KEY);
  return value === 'small' || value === 'large' ? value : 'normal';
}

export function setFontScale(scale: FontScale): void {
  setStored(FONT_SCALE_KEY, scale);
}

export function getFontScalePx(scale: FontScale): string {
  return FONT_SCALE_PX[scale];
}

// ---------- ระดับกราฟิก (GRAPHICS-V6) ----------

export type GraphicsQuality = 'low' | 'medium' | 'high';

export function getGraphicsQuality(): GraphicsQuality {
  const value = getStored(GRAPHICS_KEY);
  return value === 'low' || value === 'medium' ? value : 'high';
}

export function setGraphicsQuality(quality: GraphicsQuality): void {
  setStored(GRAPHICS_KEY, quality);
}

// ---------- ป้ายจำว่า "ลดเพราะเครื่องช้า" (GRAPHICS-V12) ----------
// ผู้ใช้กดยอมจากคำเสนอเครื่องหน่วง (V9) แล้วจำข้ามการเปิดแอปไว้ที่เดียวกันนี้
// คีย์นี้เก็บเฉพาะ "ที่มา" — ระดับจริงยังอยู่ที่ sovereign-graphics-quality (V6) เสมอ
const PERF_ACCEPTED_KEY = 'sovereign-perf-accepted';

export function setPerfAccepted(level: GraphicsQuality): void {
  setStored(PERF_ACCEPTED_KEY, JSON.stringify({ level, at: new Date().toISOString() }));
}

export function getPerfAccepted(): GraphicsQuality | null {
  const raw = getStored(PERF_ACCEPTED_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { level?: string };
    return parsed.level === 'low' || parsed.level === 'medium' ? parsed.level : null;
  } catch {
    return null;
  }
}

export function clearPerfAccepted(): void {
  setStored(PERF_ACCEPTED_KEY, null);
}

// ---------- ใช้กับ UI ทุกหน้า ----------

export function applyAppearance(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = getTheme();
  document.documentElement.style.fontSize = getFontScalePx(getFontScale());
  const quality = getGraphicsQuality();
  document.documentElement.dataset.graphics = quality;
  // ระดับต่ำ: ปิดการเคลื่อนไหวทันทีโดยไม่ต้องรีโหลด (ลบ data-fx-motion)
  // ระดับกลาง/สูงในแอป desktop: เปิดคืนตามกติกาเดิม (เว้นเมื่อผู้ใช้ตั้ง sovereign-fx-motion=off)
  if (quality === 'low') {
    delete document.documentElement.dataset.fxMotion;
  } else if (typeof window !== 'undefined' && window.location.protocol === 'app:') {
    try {
      if (localStorage.getItem('sovereign-fx-motion') !== 'off') {
        document.documentElement.dataset.fxMotion = 'on';
      }
    } catch {
      /* ปล่อยตามค่า OS */
    }
  }
}

export function resetUserSettings(): void {
  setApiUrl(null);
  setTheme('dark');
  setFontScale('normal');
  setGraphicsQuality('high');
  applyAppearance();
}
