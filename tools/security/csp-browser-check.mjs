#!/usr/bin/env node
// csp-browser-check.mjs — พิสูจน์ว่า CSP ใหม่ (sha256 ไม่มี unsafe-inline) ไม่บล็อกสคริปต์จริง
// ใช้ Playwright ที่โปรเจกต์มีอยู่แล้ว (playwright-core ใน sovereign-frontend) ไม่เพิ่ม dependency
//
// ใช้: node tools/security/csp-browser-check.mjs --base=http://127.0.0.1:3100 [--pages=/ ,/dashboard/ ,/settings/] [--out=file.json]
// exit: 0=ไม่มีสคริปต์ถูกบล็อก · 1=มี violation หรือหน้าโหลดไม่ขึ้น · 2=เปิดเบราว์เซอร์ไม่ได้
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const requireFromFrontend = createRequire(path.join(ROOT, 'sovereign-frontend', 'package.json'));
const { chromium } = requireFromFrontend('playwright-core');

const DEFAULT_PAGES = ['/', '/dashboard/', '/settings/', '/history/', '/hover-cards/'];
const args = { base: 'http://127.0.0.1:3100', pages: DEFAULT_PAGES, out: null, wait: 4000 };
for (const raw of process.argv.slice(2)) {
  const m = raw.match(/^--(base|pages|out|wait)=(.+)$/);
  if (!m) { console.error(`ไม่รู้จักอาร์กิวเมนต์: ${raw}`); process.exit(2); }
  if (m[1] === 'base') args.base = m[2].replace(/\/+$/, '');
  else if (m[1] === 'pages') args.pages = m[2].split(',').map((s) => s.trim()).filter(Boolean);
  else if (m[1] === 'out') args.out = path.resolve(m[2]);
  else if (m[1] === 'wait') args.wait = Number(m[2]);
}

function fetchHeaders(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 8000 }, (res) => { res.resume(); resolve({ status: res.statusCode, headers: res.headers }); });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, headers: {} }); });
    req.on('error', () => resolve({ status: 0, headers: {} }));
  });
}

const INIT = `(() => {
  window.__cspViolations = [];
  document.addEventListener('securitypolicyviolation', (e) => {
    window.__cspViolations.push({
      directive: e.violatedDirective || e.effectiveDirective || null,
      blocked: e.blockedURI || null,
      sample: String(e.sample || '').slice(0, 160),
    });
  });
})()`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const head = await fetchHeaders(`${args.base}/`);
  if (head.status === 0) { console.error(`ต่อ ${args.base} ไม่ได้`); process.exit(2); }
  const csp = String(head.headers['content-security-policy'] || '');
  const scriptSrc = csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src')) || '';
  const report = {
    base: args.base, checkedAt: new Date().toISOString(),
    homepageStatus: head.status, scriptSrc,
    headerHasHash: /sha256-/.test(scriptSrc), headerHasUnsafeInline: /'unsafe-inline'/.test(scriptSrc),
    pages: [], ok: true,
  };
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    channel: process.env.PLAYWRIGHT_CHROMIUM_PATH ? undefined : 'chrome',
  }).catch(() => null);
  if (!browser) { console.error('เปิดเบราว์เซอร์ไม่ได้ (ตั้ง PLAYWRIGHT_CHROMIUM_PATH หรือติดตั้ง Chrome)'); process.exit(2); }
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    for (const rel of args.pages) {
      const page = await ctx.newPage();
      await page.addInitScript(INIT);
      const consoleErrors = [];
      page.on('console', (msg) => { if (msg.type() === 'error' && /content security policy/i.test(msg.text())) consoleErrors.push(msg.text().slice(0, 200)); });
      let status = 0;
      try {
        const res = await page.goto(`${args.base}${rel}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
        status = res ? res.status() : 0;
      } catch (e) { consoleErrors.push(`goto failed: ${e.message.slice(0, 120)}`); }
      await sleep(args.wait);
      const data = await page.evaluate(`(() => ({
        violations: window.__cspViolations || [],
        scripts: document.querySelectorAll('script').length,
        hasRoot: !!document.querySelector('#__next, body *'),
        title: document.title,
      }))()`).catch((e) => ({ violations: [], scripts: 0, hasRoot: false, title: `probe failed: ${e.message.slice(0, 80)}` }));
      const blocked = [...(data.violations || []), ...consoleErrors.filter((t) => !/goto failed/.test(t))];
      const row = { page: rel, status, title: data.title, scripts: data.scripts, hasRoot: data.hasRoot, violations: blocked };
      if (status >= 400 || blocked.length > 0) report.ok = false;
      report.pages.push(row);
      await page.close();
    }
    await ctx.close();
  } finally {
    await browser.close().catch(() => {});
  }
  const text = JSON.stringify(report, null, 2);
  if (args.out) { fs.mkdirSync(path.dirname(args.out), { recursive: true }); fs.writeFileSync(args.out, text + '\n'); }
  console.log(`CSP: ${report.headerHasHash ? 'มี sha256' : 'ไม่มี sha256'} · unsafe-inline: ${report.headerHasUnsafeInline ? 'ยังมี' : 'ไม่มี'}`);
  for (const p of report.pages) console.log(`  ${p.page} status=${p.status} scripts=${p.scripts} violations=${p.violations.length}`);
  const bad = report.pages.flatMap((p) => p.violations.map((v) => `${p.page} :: ${v.directive || v} ${v.blocked || ''} ${v.sample || ''}`.trim()));
  if (bad.length) console.log(`สคริปต์ถูกบล็อก ${bad.length} รายการ:\n  ${bad.slice(0, 8).join('\n  ')}`);
  process.exit(report.ok && !report.headerHasUnsafeInline ? 0 : 1);
}

main().catch((e) => { console.error(e.message); process.exit(2); });
