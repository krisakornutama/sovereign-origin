// Self-hosted (Community/Raspberry Pi): API อาจอยู่คนละ host จากหน้าเว็บ
// เติม origin ที่ตั้งผ่าน NEXT_PUBLIC_API_URL (คั่นด้วย comma ได้) เข้า connect-src
// ทั้ง http และ ws — ไม่งั้นเบราว์เซอร์จะบล็อกคำขอแม้ตั้งค่าถูก
const extraApiOrigins = (process.env.NEXT_PUBLIC_API_URL || '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter((s) => /^https?:\/\//.test(s))
  .flatMap((u) => [u, u.replace(/^http/, 'ws')]);

// SEC-055 (13/12/69): โหมดเว็บใช้ hash ของ inline script จาก build จริงแทน 'unsafe-inline'
// เหตุผล: หน้าเว็บเป็น static ⇒ Next ใส่ nonce ต่อ request ไม่ได้ (เอกสาร Next: nonce ต้อง render dynamic)
//   ตัวคำนวณอยู่ที่ scripts/csp-hashes.mjs (รันหลัง next build) เขียน .csp-inline-hashes.json
//   โหมด desktop (SOVEREIGN_STATIC_EXPORT=1) ไม่มี HTTP header จึงคง 'unsafe-inline' ไว้ตามเดิม
// ไม่มีไฟล์ hash (dev หรือ build เก่า) = ถอยไป 'unsafe-inline' + เตือน ไม่ปล่อยหน้าเว็บพัง
// C1 (13/12/69): style-src ทำตามแบบเดียวกัน — อ่าน styleHashes จากไฟล์เดียวกัน
//   ค่าเว็บ = `style-src 'self' 'unsafe-hashes' 'sha256-…' https://fonts.googleapis.com`
//   (hash รวมทั้ง <style> และค่า style="..." ใน build) · ไม่มี hash = ถอย 'unsafe-inline'
//   เหมือน script-src ชั่วคราวจนกว่างาน C2 จะทำ fail-closed แยก
const fs = require('node:fs');
const path = require('node:path');
const isStaticExport = process.env.SOVEREIGN_STATIC_EXPORT === '1';
// ชื่อไฟล์ hash แยกตาม distDir (ต้องตรงกับ scripts/csp-hashes.mjs hashFileFor())
// ถ้าใช้ไฟล์เดียว ชุด hash ของ .next กับ .next-verify จะทับกันแล้วตรวจไม่ตรง
const cspDist = process.env.NEXT_DIST_DIR || '.next';
const cspHashFile = process.env.CSP_HASH_FILE || path.join(__dirname, `.csp-inline-hashes.${String(cspDist).replace(/[^A-Za-z0-9.-]/g, '_')}.json`);
const cspHashFallback = path.join(__dirname, '.csp-inline-hashes.json');
// CSP_HASH_FILE ที่ตั้งเอง = ตัวตัดสินเดียว (ไม่ fallback) — กันเทสต์/เครื่องมือที่ชี้ไฟล์ที่ไม่มี
// แล้วได้ hash ของ build อื่นมาเงียบ ๆ
const cspHashIsExplicit = Boolean(process.env.CSP_HASH_FILE);
const inlineHashes = (() => {
  if (isStaticExport) return [];
  const candidates = cspHashIsExplicit ? [cspHashFile] : [cspHashFile, cspHashFallback];
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(parsed.hashes) || parsed.hashes.length === 0) continue;
      return parsed.hashes.filter((h) => typeof h === 'string' && /^sha256-[A-Za-z0-9+/=]+$/.test(h));
    } catch { /* ลองไฟล์ถัดไป */ }
  }
  return [];
})();
// C1: อ่าน styleHashes จากไฟล์ชุดเดียวกัน (candidates ชุดเดียวกัน ไม่แยกไฟล์)
const styleHashes = (() => {
  if (isStaticExport) return [];
  const candidates = cspHashIsExplicit ? [cspHashFile] : [cspHashFile, cspHashFallback];
  for (const file of candidates) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(parsed.styleHashes) || parsed.styleHashes.length === 0) continue;
      return parsed.styleHashes.filter((h) => typeof h === 'string' && /^sha256-[A-Za-z0-9+/=]+$/.test(h));
    } catch { /* ลองไฟล์ถัดไป */ }
  }
  return [];
})();
const scriptSrcValue = (() => {
  if (isStaticExport || inlineHashes.length === 0) {
    if (!isStaticExport && process.env.NODE_ENV === 'production') {
      console.warn(`[csp] ไม่พบ ${path.basename(cspHashFile)} — ถอยไปใช้ 'unsafe-inline' ชั่วคราว (รัน npm run build ใหม่เพื่อสร้าง hash)`);
    }
    return "script-src 'self' 'unsafe-inline'";
  }
  return `script-src 'self' ${inlineHashes.map((h) => `'${h}'`).join(' ')}`;
})();
// C1: ถอยแบบเดียวกับ script-src เสมอ (งาน C2 จะเปลี่ยนทั้งคู่เป็น fail-closed ทีเดียว)
const styleSrcValue = (() => {
  if (isStaticExport || styleHashes.length === 0) {
    if (!isStaticExport && process.env.NODE_ENV === 'production' && styleHashes.length === 0 && inlineHashes.length > 0) {
      console.warn(`[csp] ไม่พบ styleHashes ใน ${path.basename(cspHashFile)} — style-src ถอยไป 'unsafe-inline' ชั่วคราว (รัน npm run build ใหม่เพื่อสร้าง hash)`);
    }
    return "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com";
  }
  return `style-src 'self' 'unsafe-hashes' ${styleHashes.map((h) => `'${h}'`).join(' ')} https://fonts.googleapis.com`;
})();

// Security headers ทุกเส้นทาง (ปิดรอยรั่วจากการทดสอบระบบ 19 ก.ย. 2569: หน้าเว็บไม่มี headers เลย
// ขณะที่ backend มีครบผ่าน helmet) · HSTS ไร้ผลบน http แต่คุ้มไว้สำหรับตอนขึ้น https/ reverse proxy
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  // CSP (เติมตามผล security-audit): ปลดล็อกเฉพาะที่แอปใช้จริง —
  //   style ผ่าน Google Fonts + inline (Next hydration) · font จาก gstatic ·
  //   img: data/blob (QR/ภาพในเว็บ) + QR generator + สแนปชอตกล้องใน LAN ·
  //   connect: API/WS ที่ตั้งได้ในหน้า settings (localhost + IP เครื่องนี้ใน LAN) ·
  //   frame: YouTube/Vimeo embed ที่มีในหน้าต่าง ๆ
  { key: 'Content-Security-Policy', value: [
    "default-src 'self'",
    // SEC-AUDIT-001 (11/12/69): ตัด 'unsafe-eval' ออก — ไม่มีโค้ดใน src ใช้ eval/new Function
    // SEC-055 (13/12/69): โหมดเว็บเปลี่ยน 'unsafe-inline' → sha256 ของ inline script จริงใน build
    scriptSrcValue,
    // C1: style-src ใช้ hash (ไม่มี 'unsafe-inline') ในโหมดเว็บที่มีไฟล์ hash — ดู styleSrcValue
    styleSrcValue,
    "font-src 'self' https://fonts.gstatic.com data:",
    // I0c (1/10/69): Leaflet ใช้ bare host `tile.openstreetmap.org` (ไม่มีซับโดเมน) — wildcard `*.` ไม่ครอบ = CSP บล็อกแผนที่ /partners (จับได้จาก nightly 30/9) → เติม bare host ตรง ๆ
    "img-src 'self' data: blob: https://api.qrserver.com http://192.168.1.50 https://*.tile.openstreetmap.org https://tile.openstreetmap.org",
    "media-src 'self' blob:",
    "connect-src 'self' http://localhost:3001 http://127.0.0.1:3001 http://192.168.1.102:3001 ws://localhost:3001 ws://127.0.0.1:3001 ws://192.168.1.102:3001 http://localhost:3101 http://127.0.0.1:3101 ws://localhost:3101 ws://127.0.0.1:3101"
      + (extraApiOrigins.length ? ` ${extraApiOrigins.join(' ')}` : ''),
    "frame-src 'self' https://www.youtube.com https://player.vimeo.com",
    // SEC-AUDIT-001: ส่งรายงานการถูกละเมิด CSP ไป core-api (log อย่างเดียว ไม่ลง DB)
    // ไม่ตั้ง = เหตุการณ์ XSS ที่ถูกบล็อกจะเงียบสนิท ไม่มีร่องรอยให้ตรวจย้อน
    "report-uri /api/csp-report/",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ') },
];

const nextConfig = {
  reactStrictMode: true,
  // หยุดรั่วเทคโนโลยีที่ header ตอบกลับ (Next.js ตั้งค่าเริ่มต้นเป็นจริง)
  poweredByHeader: false,
  // Static export สำหรับ desktop shell (electron โหลด out/index.html ตรง) — เปิดเฉพาะตอน
  // SOVEREIGN_STATIC_EXPORT=1 (build:static / electron:build) เพื่อไม่บังคับ npm start
  // (`next start` ต้องการ server build ปกติ — ถ้า force export จะ error "output: export")
  ...(process.env.SOVEREIGN_STATIC_EXPORT === '1'
    ? { output: 'export', distDir: 'out' }
    : { distDir: process.env.NEXT_DIST_DIR || '.next' }),
  images: { unoptimized: true },
  trailingSlash: true,
  // P24 (3/10/69): โหมดสาธารณะสำหรับ HTML ที่ server ส่ง (SSR/static)
  // ปัญหาที่แก้: isPublicHostname() คืน false ตอน SSR (ไม่มี window) + หน้าแรกรอ isHydrated
  //  → Googlebot ดึงหน้าแรกได้แค่ title/description ไม่มี h1 ไม่มีเนื้อหา
  // เปิดเฉพาะ build ของเว็บ production — ไม่ใช่ dev (dev คงฟอร์มล็อกอินไว้เหมือนเดิม)
  // และไม่ใช่ desktop export (แอปเปิด file:// → hostname ว่าง → จะไปโชว์หน้าสาธารณะแทนฟอร์ม)
  env: {
    NEXT_PUBLIC_PUBLIC_SITE:
      process.env.NODE_ENV === 'production' && process.env.SOVEREIGN_STATIC_EXPORT !== '1'
        ? '1'
        : '0',
  },
  // จำกัด worker ขั้น "Collecting page data" — เดิม spawn ตามจำนวน CPU (เครื่องนี้ 15 ตัว) ซึ่งพังแบบ
  // exit 134 (Zone Allocation / native OOM) เมื่อแรมว่างน้อย (prod server + docker รันคู่กัน) · CI บน
  // GitHub แรมโล่งจึงไม่เคยเจอ — cap ที่ 3 ทำให้ build ผ่านทั้งเครื่องพร้อมงานและไม่ช้ากว่าเดิมมาก
  experimental: { cpus: 3 },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // I4 (29/9/69): ผ่าน Cloudflare Tunnel จุดเข้าเดียวคือ :3000 (wildcard) — ยิง /api/* ต่อให้ core-api
  // ฝั่งในเอง จบปัญหาลำดับ ingress + เบราว์เซอร์ผู้มาเยือนใช้ same-origin ทั้งหน้าเว็บและ API
  // (หมายเหตุ: dev `next dev` ทำ proxy ให้อยู่แล้ว — กฎนี้ครอบคลุม `next start` จริง)
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/api/:path*',
          destination: `${process.env.PRIVATE_API_ORIGIN || 'http://127.0.0.1:3001'}/api/:path*`,
        },
      ],
      afterFiles: [],
      fallback: [],
    }; 
  },
};

module.exports = nextConfig;