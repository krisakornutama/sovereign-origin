// SEC-AUDIT-001 — ด่านกัน CSP ถอยกลับ
// เหตุผล: token ผู้ใช้อยู่ใน localStorage ⇒ ถ้า script-src เปิด 'unsafe-eval' หรือ
// ไม่มี report-uri การยิง XSS จะทั้งง่ายขึ้นและเงียบ (ไม่มีร่องรอย)
// เทสต์นี้อ่าน next.config.js ตรง ๆ ไม่ต้อง build
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const nextConfig = require('../../sovereign-frontend/next.config.js');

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
