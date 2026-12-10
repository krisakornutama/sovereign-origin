// sovereign-frontend/src/lib/apiUrlResolve.ts
// ตัวแปลง URL กลางของชั้น API — ที่เดียวที่ตัดสินว่า path ไหนวิ่งไป backend ตัวจริง
//
// ทำไมต้องมี: แอป desktop โหลดหน้าเว็บผ่าน custom protocol `app://localhost`
// path สั้นอย่าง '/api/business/mine' จึงถูก browser แปลงเป็น app://localhost/api/...
// แล้ว 404 (ไม่มี rewrite เหมือนเว็บ :3000) — หน้าภาษีธุรกิจและ invites พังเงียบ ๆ
//
// กติกา:
//   - URL เต็ม http(s) → แทน origin เดิมด้วย base ของ backend (พฤติกรรมเดิม)
//   - path สั้น '/api/...' บน origin ที่ไม่ใช่ http(s) → เติม base ของ backend
//   - path สั้นบน http(s) → คงไว้เหมือนเดิม ให้ rewrite ของเว็บ/dev ทำงาน
//   - path อื่นที่ไม่ใช่ /api/ → ไม่แตะ
export interface ApiUrlContext {
  /** base ของ backend เช่น http://localhost:3001 (จาก getApiUrl) */
  apiUrl: string;
  /** origin ของหน้าเว็บปัจจุบัน เช่น app://localhost หรือ http://localhost:3000 */
  origin: string;
}

export function resolveApiUrl(url: string, ctx: ApiUrlContext): string {
  const base = (ctx.apiUrl || '').trim().replace(/\/+$/, '');

  if (/^https?:\/\//i.test(url)) {
    return url.replace(/^https?:\/\/[^/]+/i, base);
  }

  if (!url.startsWith('/api/')) return url;

  const origin = ctx.origin || '';
  if (/^https?:\/\//i.test(origin)) return url;
  if (!base) return url;

  return base + url;
}
