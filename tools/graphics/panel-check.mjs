#!/usr/bin/env node
// panel-check.mjs — ด่านพิสูจน์สดของแผง "ทำไมแสงไม่ขยับ" (GRAPHICS-MOTION-002)
//
// ทำไมต้องมี: เทสต์ใน tools/test เป็นการตรวจสัญญาไฟล์ (static) ไม่ได้พิสูจน์ว่าเบราว์เซอร์
// อ่านค่าสดจริง รอบก่อนต้องเขียนสคริปต์ CDP ชั่วคราวใน .freebuff/ ทุกครั้งแล้วเถียงผลด้วยตา
// ตัวนี้คือสคริปต์กลางที่รันซ้ำได้: เปิด /settings/ สองรอบ (ปกติ / บังคับ prefers-reduced-motion: reduce)
// แล้วเทียบคำตอบของแผงกับค่าที่เบราว์เซอร์อ่านเอง — ต่างกันถูกต้อง = ค่าไม่ได้ hardcode
//
// ใช้ Playwright ที่โปรเจกต์มีอยู่แล้ว (playwright-core ใน sovereign-frontend) ไม่เพิ่ม dependency
// ใช้: node tools/graphics/panel-check.mjs --base=http://127.0.0.1:3111 [--out=docs/evidence/motion-panel.json]
//      [--force-reduced=1]  ← ทางพิสูจน์ว่า "ด่านแดงจริง": บังคับรอบปกติให้เป็น reduce
//                             แล้วค่าที่วัดได้จะขัดกับกติกา (normal media ต้อง false) → exit 1
// exit: 0=แผงอ่านค่าสดตรงทั้งสองรอบ · 1=ค่าไม่ตรง/หน้าไม่ขึ้น/แผงหาย · 2=เปิดเบราว์เซอร์ไม่ได้
//
// กติกาตัดสินอยู่ใน panel-rules.mjs (ไฟล์เดียวกับที่เทสต์ใช้) — ไม่มีทางผ่านเงียบ:
// ทุกข้อที่ผิดจะพิมพ์ `FAIL row=<ชื่อ> observed=<ค่าจริง> expected=<ค่าที่ควรเป็น>`
//
// หมายเหตุ: หน้า Settings มีด่านล็อกอินฝั่ง client (อ่าน JWT ใน localStorage)
// ตัวนี้จึงใส่ session ปลอมที่เซ็นเองได้ (alg none, ไม่มีความลับ) เพื่อให้หน้าถูกเรนเดอร์
// ค่าที่แผงแสดงทั้งหมดยังอ่านจาก runtime จริง (matchMedia / Battery API / IntersectionObserver /
// document.visibilityState / document.hasFocus / sovereign-graphics-quality) ไม่ได้มาจาก fixture นี้
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { evaluateRuns } from './panel-rules.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const requireFromFrontend = createRequire(path.join(ROOT, 'sovereign-frontend', 'package.json'));
const { chromium } = requireFromFrontend('playwright-core');

const argv = process.argv.slice(2);
const pick = (name, fallback) => {
  const hit = argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const base = pick('base', 'http://127.0.0.1:3111').replace(/\/+$/, '');
const outFile = path.resolve(ROOT, pick('out', 'docs/evidence/motion-panel.json'));
const waitMs = Number(pick('wait', '60000'));
// ใช้เฉพาะตอนพิสูจน์ red path: บังคับรอบ "ปกติ" ให้ใช้ reduce (ไม่ใช้ในงานปกติ)
const forceReduced = ['1', 'true', 'yes'].includes(String(pick('force-reduced', '0')).toLowerCase());

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
  userId: 'motion-panel-check',
  role: 'SUPERADMIN',
  assigned_node_id: null,
  mfa_verified: true,
  must_change_password: false,
  exp: Math.floor(Date.now() / 1000) + 1800,
})}.`;
const AUTH = JSON.stringify({ state: { token: TOKEN }, version: 0 });

async function capture(browser, reducedMotion) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
  await ctx.addInitScript((auth) => {
    localStorage.setItem('sovereign-auth', auth);
    localStorage.removeItem('sovereign-fx-motion');
    localStorage.removeItem('sovereign-perf-accepted');
    localStorage.removeItem('sovereign-graphics-quality');
    sessionStorage.removeItem('sovereign-perf-hint-dismissed');
  }, AUTH);
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e.message).slice(0, 200)));
  let status = 0;
  try {
    const res = await page.goto(`${base}/settings/`, { waitUntil: 'domcontentloaded', timeout: waitMs });
    status = res ? res.status() : 0;
    await page.waitForSelector('[data-shader-motion-summary]', { timeout: waitMs });
    await page.evaluate(() => {
      const summary = document.querySelector('[data-shader-motion-summary]');
      summary?.closest('[data-shader-motion]')?.scrollIntoView({ block: 'center' });
    });
    await page.waitForTimeout(2500);
    const data = await page.evaluate(() => {
      const summary = document.querySelector('[data-shader-motion-summary]');
      const root = summary?.closest('[data-shader-motion]');
      const rows = [...(root?.querySelectorAll('[data-motion-gate]') || [])].map((li) => ({
        id: li.getAttribute('data-motion-gate'),
        value: li.getAttribute('data-gate-value'),
        source: li.getAttribute('data-gate-source'),
        threshold: li.getAttribute('data-gate-threshold'),
        text: (li.textContent || '').replace(/\s+/g, ' ').trim(),
      }));
      return {
        verdict: root?.getAttribute('data-motion-verdict') || null,
        summary: (summary?.textContent || '').trim(),
        reasons: root?.getAttribute('data-shader-motion-reasons') || null,
        speed: root?.getAttribute('data-shader-motion-speed') || null,
        mediaMatches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        visibilityState: document.visibilityState,
        hasFocus: document.hasFocus(),
        rows,
      };
    });
    return { status, pageErrors, ...data };
  } catch (e) {
    return { status, pageErrors, error: String(e.message || e).slice(0, 200), rows: [] };
  } finally {
    await ctx.close();
  }
}

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  channel: process.env.PLAYWRIGHT_CHROMIUM_PATH ? undefined : 'chrome',
}).catch(() => null);
if (!browser) {
  console.error('เปิดเบราว์เซอร์ไม่ได้ (ตั้ง PLAYWRIGHT_CHROMIUM_PATH หรือติดตั้ง Chrome)');
  process.exit(2);
}

const report = { base, checkedAt: new Date().toISOString(), runs: {} };
report.forceReduced = forceReduced;
try {
  report.runs.normal = await capture(browser, forceReduced ? 'reduce' : 'no-preference');
  report.runs.reduced = await capture(browser, 'reduce');
} finally {
  await browser.close();
}

const verdict = evaluateRuns(report.runs);
report.checks = verdict.checks;
report.failures = verdict.failures;
report.ok = verdict.ok;

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n');
for (const [name, run] of Object.entries(report.runs)) {
  console.log(`\n[${name}] status=${run.status} verdict=${run.verdict} speed=${run.speed} reasons=${run.reasons}`);
  console.log(`  summary: ${run.summary}`);
  for (const row of run.rows) console.log(`  ${row.id}: ${row.value} source=${row.source} | ${row.text}`);
  if (run.error) console.log(`  error: ${run.error}`);
}
for (const f of report.failures) console.log(f.message);
console.log(`\nchecks=${verdict.checks.filter((c) => c.pass).length}/${verdict.checks.length} passed`);
console.log(`report=${path.relative(ROOT, outFile)}`);
if (!report.ok) console.log(`FAILED ${report.failures.length} check(s) — แผงกับค่าจริงไม่ตรง`);
process.exit(report.ok ? 0 : 1);
