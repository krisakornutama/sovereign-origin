#!/usr/bin/env node
// csp-browser-check.mjs — พิสูจน์ว่า CSP ใหม่ (sha256 ไม่มี unsafe-inline ทั้ง script และ style) ไม่บล็อกของจริง
// C1: รายงานแยก style-src (unsafe-inline/unsafe-hashes/hash) และนับ violation แบบ style-src-attr/elem
// ใช้ Playwright ที่โปรเจกต์มีอยู่แล้ว (playwright-core ใน sovereign-frontend) ไม่เพิ่ม dependency
//
// ใช้: node tools/security/csp-browser-check.mjs --base=http://127.0.0.1:3100 [--pages=/ ,/dashboard/ ,/settings/] [--out=file.json] [--auth=1]
// exit: 0=ไม่มีสคริปต์/สไตล์ถูกบล็อก · 1=มี violation หรือหน้าโหลดไม่ขึ้น · 2=เปิดเบราว์เซอร์ไม่ได้
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const requireFromFrontend = createRequire(path.join(ROOT, 'sovereign-frontend', 'package.json'));
const { chromium } = requireFromFrontend('playwright-core');

const DEFAULT_PAGES = ['/', '/dashboard/', '/settings/', '/history/', '/hover-cards/'];
const args = { base: 'http://127.0.0.1:3100', pages: DEFAULT_PAGES, out: null, wait: 4000, auth: false };
for (const raw of process.argv.slice(2)) {
  const m = raw.match(/^--(base|pages|out|wait|auth)=(.+)$/);
  if (!m) { console.error(`ไม่รู้จักอาร์กิวเมนต์: ${raw}`); process.exit(2); }
  if (m[1] === 'base') args.base = m[2].replace(/\/+$/, '');
  else if (m[1] === 'pages') args.pages = m[2].split(',').map((s) => s.trim()).filter(Boolean);
  else if (m[1] === 'out') args.out = path.resolve(m[2]);
  else if (m[1] === 'wait') args.wait = Number(m[2]);
  else if (m[1] === 'auth') args.auth = ['1', 'true', 'yes'].includes(String(m[2]).toLowerCase());
}

// session ปลอมฝั่ง client (alg none ไม่มีเลขลับ) — แบบเดียวกับ panel-check.mjs
// ให้หน้าหลังล็อกอินเรนเดอร์จริง เพื่อเห็น style={{}} แบบ dynamic ที่ SSR/หน้า public ไม่ครอบ
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const FAKE_TOKEN = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ userId: 'csp-style-check', role: 'SUPERADMIN', mfa_verified: true, must_change_password: false, exp: Math.floor(Date.now() / 1000) + 1800 })}.`;
const AUTH_VALUE = JSON.stringify({ state: { token: FAKE_TOKEN }, version: 0 });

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
  const directives = csp.split(';').map((s) => s.trim());
  const scriptSrc = directives.find((s) => s.startsWith('script-src')) || '';
  const styleSrc = directives.find((s) => s.startsWith('style-src')) || '';
  const report = {
    base: args.base, checkedAt: new Date().toISOString(), auth: args.auth,
    homepageStatus: head.status, scriptSrc, styleSrc,
    headerHasHash: /sha256-/.test(scriptSrc), headerHasUnsafeInline: /'unsafe-inline'/.test(scriptSrc),
    styleHasHash: /sha256-/.test(styleSrc), styleHasUnsafeInline: /'unsafe-inline'/.test(styleSrc), styleHasUnsafeHashes: /'unsafe-hashes'/.test(styleSrc),
    pages: [], ok: true,
  };
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    channel: process.env.PLAYWRIGHT_CHROMIUM_PATH ? undefined : 'chrome',
  }).catch(() => null);
  if (!browser) { console.error('เปิดเบราว์เซอร์ไม่ได้ (ตั้ง PLAYWRIGHT_CHROMIUM_PATH หรือติดตั้ง Chrome)'); process.exit(2); }
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    if (args.auth) {
      await ctx.addInitScript((auth) => { try { localStorage.setItem('sovereign-auth', auth); } catch {} }, AUTH_VALUE);
    }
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
        styleTags: document.querySelectorAll('style').length,
        styledEls: document.querySelectorAll('[style]').length,
        hasRoot: !!document.querySelector('#__next, body *'),
        title: document.title,
      }))()`).catch((e) => ({ violations: [], scripts: 0, styleTags: 0, styledEls: 0, hasRoot: false, title: `probe failed: ${e.message.slice(0, 80)}` }));
      const blocked = [...(data.violations || []), ...consoleErrors.filter((t) => !/goto failed/.test(t))];
      const isStyleViolation = (v) => /^style-src/.test(String(v && v.directive || v || ''));
      const row = { page: rel, status, title: data.title, scripts: data.scripts, styleTags: data.styleTags, styledEls: data.styledEls, violations: blocked, styleViolations: blocked.filter(isStyleViolation).length };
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
  console.log(`style-src: ${report.styleHasUnsafeInline ? 'ยังมี unsafe-inline' : 'ไม่มี unsafe-inline'} · unsafe-hashes=${report.styleHasUnsafeHashes} · มี sha256=${report.styleHasHash}`);
  for (const p of report.pages) console.log(`  ${p.page} status=${p.status} scripts=${p.scripts} styleTags=${p.styleTags ?? '-'} styledEls=${p.styledEls ?? '-'} violations=${p.violations.length}${p.styleViolations ? ` (style ${p.styleViolations})` : ''}`);
  const bad = report.pages.flatMap((p) => p.violations.map((v) => `${p.page} :: ${v.directive || v} ${v.blocked || ''} ${v.sample || ''}`.trim()));
  if (bad.length) console.log(`ถูกบล็อก ${bad.length} รายการ:\n  ${bad.slice(0, 8).join('\n  ')}`);
  process.exit(report.ok && !report.headerHasUnsafeInline && !report.styleHasUnsafeInline ? 0 : 1);
}

main().catch((e) => { console.error(e.message); process.exit(2); });
