// SEC-AUDIT-001 — ด่านกัน CSP ถอยกลับ
// เหตุผล: token ผู้ใช้อยู่ใน localStorage ⇒ ถ้า script-src เปิด 'unsafe-eval' หรือ
// ไม่มี report-uri การยิง XSS จะทั้งง่ายขึ้นและเงียบ (ไม่มีร่องรอย)
// เทสต์นี้อ่าน next.config.js ตรง ๆ ไม่ต้อง build
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const CONFIG_PATH = fileURLToPath(new URL('../../sovereign-frontend/next.config.js', import.meta.url));
const nextConfig = require(CONFIG_PATH);

// โหลด config ใหม่ตาม env (ล้าง cache แบบเดียวกับ next-dist-dir.test.mjs)
// ค่า CSP ใน securityHeaders ถูกจับตอน require ⇒ ต้องโหลดใหม่ต่อโหมดถึงจะเห็นค่าจริง
const ENV_KEYS = ['SOVEREIGN_STATIC_EXPORT', 'NEXT_PUBLIC_API_URL', 'NEXT_DIST_DIR'];
function loadConfig(env = {}) {
  const saved = {};
  for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  Object.assign(process.env, env);
  try {
    delete require.cache[require.resolve(CONFIG_PATH)];
    return require(CONFIG_PATH);
  } finally {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

async function cspFor(env) {
  const rules = await loadConfig(env).headers();
  const all = rules.find((r) => r.source === '/:path*');
  assert.ok(all, 'ต้องมี headers() ครอบ /:path*');
  const entry = all.headers.find((h) => h.key.toLowerCase() === 'content-security-policy');
  assert.ok(entry, 'ต้องมี Content-Security-Policy');
  return entry.value;
}

function directiveValue(csp, name) {
  const d = csp.split(';').map((s) => s.trim()).find((s) => s.split(/\s+/)[0] === name);
  assert.ok(d, `ต้องมี ${name} ใน CSP`);
  return d;
}

async function headerMap() {
  const rules = await nextConfig.headers();
  const all = rules.find((r) => r.source === '/:path*');
  assert.ok(all, 'ต้องมี headers() ครอบ /:path*');
  return Object.fromEntries(all.headers.map((h) => [h.key.toLowerCase(), h.value]));
}

test('CSP ต้องไม่เปิด unsafe-eval', async () => {
  const h = await headerMap();
  const csp = h['content-security-policy'] || '';
  const scriptSrc = csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src')) || '';
  assert.ok(scriptSrc, 'ต้องมี script-src ใน CSP');
  assert.ok(!scriptSrc.includes("'unsafe-eval'"), `script-src ยังมี unsafe-eval: ${scriptSrc}`);
});

test('CSP ต้องมี report-uri ไป core-api', async () => {
  const h = await headerMap();
  const csp = h['content-security-policy'] || '';
  assert.match(csp, /report-uri\s+\/api\/csp-report\//);
});

test('security header พื้นฐานยังอยู่ครบ', async () => {
  const h = await headerMap();
  for (const key of ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'strict-transport-security']) {
    assert.ok(h[key], `ขาด header ${key}`);
  }
});

// SEC-055: เดิมเทสต์นี้อ่านไฟล์ดิบแล้วเช็คว่ามีคำว่า SOVEREIGN_STATIC_EXPORT อยู่ไหม
// ⇒ ผ่านได้แม้ค่า CSP จะเปลี่ยนไปเลย (คำนั้นมีอยู่เพราะ distDir/public-site ไม่ใช่เพราะ CSP)
// ตอนนี้เทียบค่าจริงจาก headers() แบบตรงตัวทั้งสองโหมด:
// ปัจจุบัน CSP ยังเป็นชุดเดียว (ยังไม่แยกตามโหมด, nonce ยังไม่ทำ) ค่า script-src คือ
// "script-src 'self' 'unsafe-inline'" ทั้งโหมดเว็บและ export — ถ้าเปลี่ยนค่า/แยกชุดเมื่อไร
// เทสต์นี้ต้องแดงและถูกแก้พร้อมกันอย่างตั้งใจใน commit เดียวกัน
test('script-src ค่าจริงโหมดเว็บ (ไม่ตั้ง SOVEREIGN_STATIC_EXPORT)', async () => {
  assert.equal(directiveValue(await cspFor({}), 'script-src'), "script-src 'self' 'unsafe-inline'");
});

test('script-src ค่าจริงโหมด export (SOVEREIGN_STATIC_EXPORT=1)', async () => {
  assert.equal(directiveValue(await cspFor({ SOVEREIGN_STATIC_EXPORT: '1' }), 'script-src'), "script-src 'self' 'unsafe-inline'");
});
