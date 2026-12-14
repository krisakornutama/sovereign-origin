// SEC-AUDIT-001 — ด่านกันการ mount route หลุดเข้าไปใน if ที่ไม่เกี่ยวกัน
//
// เคสจริง: app.use('/api/util', qrRoutes) ถูกวางไว้ในบล็อก
// `if (process.env.CLIENT_ERROR_ENABLED !== 'false') { ... }`
// ⇒ ปิด client error monitoring แล้ว QR endpoint หายไปด้วย โดยไม่มีใครรู้
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROUTES = path.resolve(here, '../../sovereign-os/core-api/src/routes.ts');

/** คืนข้อความภายในบล็อก if ตาม anchor (นับวงเล็บปีกกา) */
function blockBody(source, anchor) {
  const start = source.indexOf(anchor);
  assert.ok(start >= 0, `ไม่พบ anchor: ${anchor}`);
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  throw new Error('วงเล็บปีกกาไม่ปิด');
}

const source = readFileSync(ROUTES, 'utf8');

test('/api/util (QR) ต้องไม่อยู่ในบล็อก CLIENT_ERROR_ENABLED', () => {
  const body = blockBody(source, "if (process.env.CLIENT_ERROR_ENABLED !== 'false')");
  assert.ok(!body.includes("'/api/util'"), 'app.use(\'/api/util\') ยังอยู่ในบล็อก CLIENT_ERROR_ENABLED');
});

test('CSP report endpoint ต้องถูก mount เสมอ (ไม่ขึ้นกับ env)', () => {
  const body = blockBody(source, "if (process.env.CLIENT_ERROR_ENABLED !== 'false')");
  assert.ok(!body.includes('cspReportRoutes'), 'cspReportRoutes ถูก mount ในบล็อกที่ปิดได้');
  assert.match(source, /app\.use\('\/api',\s*cspReportRoutes\)/);
});
