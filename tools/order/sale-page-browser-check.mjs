#!/usr/bin/env node
/* ── sale-page-browser-check — ตรวจหน้าเว็บขายด้วยการ render จริง (C2-PAY-001) ─────
 *
 * ที่มา: รอบ C2 แก้ portfolio/*.html ด้วยข้อความ/regex แล้ว "เดา" ว่าหน้าตายังดี
 * รอบนี้ต้องพิสูจน์ด้วยเบราว์เซอร์: (ก) ลำดับ CTA ถูก (ข) ไม่มีลิงก์ภายในเสีย
 * (ค) ไม่มี console error และปุ่มหลักไม่หลุดจอ
 *
 * ใช้ Playwright ที่มีอยู่แล้วใน sovereign-frontend (ห้ามเพิ่ม dependency)
 * เสิร์ฟ portfolio/ ด้วย http server ในสคริปต์เอง — ไม่พึ่ง network ภายนอก
 * คำขอออกนอก (Google Fonts/Gumroad) ถูกตอบด้วย body ว่าง เพื่อให้ผลไม่ขึ้นกับเน็ต
 *
 * ใช้:
 *   node tools/order/sale-page-browser-check.mjs            # ตรวจ 6 หน้า + พิมพ์สรุป
 *   node tools/order/sale-page-browser-check.mjs --json     # พิมพ์ JSON อย่างเดียว
 * exit: 0 = ผ่าน · 1 = มีจุดที่หลุด · 2 = เครื่องนี้ไม่มี Playwright
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const SITE = path.join(ROOT, 'portfolio');
const requireFromFrontend = createRequire(path.join(ROOT, 'sovereign-frontend', 'package.json'));

const PAGES = ['buy.html', 'order.html', 'pay.html', 'support.html', 'launch.html', 'procurement.html'];
const JSON_ONLY = process.argv.includes('--json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

let chromium;
try {
  ({ chromium } = requireFromFrontend('playwright'));
} catch (e) {
  process.stderr.write('✗ ไม่พบ Playwright ใน sovereign-frontend/node_modules — ' + e.message + '\n');
  process.exit(2);
}

/** เสิร์ฟเฉพาะไฟล์ใต้ portfolio/ — path ที่ออกนอกโฟลเดอร์ = 404 */
function startServer() {
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const full = path.resolve(SITE, rel);
    if (!full.startsWith(SITE)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/** ไฟล์ที่ path ภายในชี้ถึง — คืน true/false ตามการมีอยู่จริงบนดิสก์ */
function localTargetExists(relFromSite) {
  const clean = relFromSite.split('?')[0].split('#')[0];
  if (!clean) return true;
  const candidates = [
    path.join(SITE, clean),
    path.join(SITE, clean, 'index.html'),
    path.join(SITE, clean + '.html'),
  ];
  return candidates.some((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
}

const server = await startServer();
const port = server.address().port;
const base = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({ headless: true });
const problems = [];
const pagesReport = [];

try {
  for (const pageName of PAGES) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

    // คำขอออกนอกเครื่อง (font/gumroad ฯลฯ) ตอบว่าง — ผลต้องไม่ขึ้นกับเน็ต
    await page.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.startsWith(base)) { await route.continue(); return; }
      const type = route.request().resourceType();
      if (type === 'stylesheet') await route.fulfill({ status: 200, contentType: 'text/css', body: '' });
      else if (type === 'script') await route.fulfill({ status: 200, contentType: 'text/javascript', body: '' });
      else await route.fulfill({ status: 204, body: '' });
    });

    const res = await page.goto(base + pageName, { waitUntil: 'load', timeout: 30000 });
    const status = res ? res.status() : 0;
    if (status !== 200) problems.push(`${pageName}: HTTP ${status}`);
    await page.waitForTimeout(150);

    const report = await page.evaluate(() => {
      const anchors = [...document.querySelectorAll('a[href]')].map((a) => ({
        href: a.getAttribute('href') || '',
        text: (a.textContent || '').trim().slice(0, 80),
        optin: a.hasAttribute('data-optin'),
        cls: a.className || '',
      }));
      const assets = [
        ...[...document.querySelectorAll('link[href]')].map((n) => ({ tag: 'link', ref: n.getAttribute('href') || '' })),
        ...[...document.querySelectorAll('script[src]')].map((n) => ({ tag: 'script', ref: n.getAttribute('src') || '' })),
        ...[...document.querySelectorAll('img[src]')].map((n) => ({ tag: 'img', ref: n.getAttribute('src') || '' })),
      ];
      const missingIds = [];
      for (const a of anchors) {
        const href = a.href;
        if (!href.startsWith('#')) continue;
        const id = href.slice(1);
        if (id && !document.getElementById(id)) missingIds.push(href);
      }
      const primary = document.querySelector('a.cta-primary');
      let primaryBox = null;
      if (primary) {
        const box = primary.getBoundingClientRect();
        primaryBox = {
          href: primary.getAttribute('href') || '',
          optin: primary.hasAttribute('data-optin'),
          x: box.x, width: box.width, height: box.height,
          viewport: window.innerWidth,
          scrollWidth: document.scrollingElement ? document.scrollingElement.scrollWidth : 0,
        };
      }
      return {
        title: document.title,
        anchors,
        assets,
        missingIds,
        primaryBox,
        overflowX: document.scrollingElement ? document.scrollingElement.scrollWidth - window.innerWidth : 0,
      };
    });

    const localLinks = [];
    const missingLinks = [];
    for (const a of report.anchors) {
      const href = a.href;
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) continue;
      if (/^https?:\/\//i.test(href)) continue; // ลิงก์นอก — ไม่ตรวจไฟล์ (ตั้งใจขายผ่าน Gumroad)
      localLinks.push(href);
      if (!localTargetExists(href)) missingLinks.push(href);
    }
    for (const asset of report.assets) {
      const ref = asset.ref;
      if (!ref || ref.startsWith('data:') || ref.startsWith('http:') || ref.startsWith('https:') || ref.startsWith('//') || ref.startsWith('#')) continue;
      if (!localTargetExists(ref)) missingLinks.push(`${asset.tag}:${ref}`);
    }
    const gumroadAnchors = report.anchors.filter((a) => /gumroad\.com\/l\/sovereign-os/i.test(a.href));
    const gumroadNoOptin = gumroadAnchors.filter((a) => !a.optin);

    if (missingLinks.length) problems.push(`${pageName}: ลิงก์/ไฟล์ภายในหาย ${missingLinks.join(', ')}`);
    if (report.missingIds.length) problems.push(`${pageName}: anchor #id ไม่มีจริง ${report.missingIds.join(', ')}`);
    const realErrors = consoleErrors.filter((t) => !/favicon/i.test(t));
    if (realErrors.length) problems.push(`${pageName}: console error → ${realErrors.slice(0, 3).join(' | ')}`);
    if (report.overflowX > 2) problems.push(`${pageName}: ล้นแนวนอน ${report.overflowX}px`);
    if (gumroadNoOptin.length) problems.push(`${pageName}: ลิงก์ Gumroad ไม่มี data-optin ${gumroadNoOptin.map((a) => a.href).join(', ')}`);

    if (pageName === 'buy.html') {
      const box = report.primaryBox;
      if (!box) problems.push('buy.html: ไม่พบปุ่มหลัก a.cta-primary');
      else {
        if (!/order\.html|pay\.html/.test(box.href)) problems.push(`buy.html: ปุ่มหลักชี้ "${box.href}" (ต้องเป็น order.html หรือ pay.html)`);
        if (box.optin) problems.push('buy.html: ปุ่มหลักห้ามเป็นลิงก์บัตร (data-optin)');
        if (box.width <= 0 || box.height <= 0) problems.push('buy.html: ปุ่มหลักมีขนาด 0');
        if (box.x < -1 || box.x + box.width > box.viewport + 1) {
          problems.push(`buy.html: ปุ่มหลักหลุดจอ (x=${Math.round(box.x)}, w=${Math.round(box.width)}, viewport=${box.viewport})`);
        }
      }
      if (gumroadAnchors.length === 0) problems.push('buy.html: ไม่พบลิงก์บัตรเลย (ควรมีเป็นทางเลือกพร้อม data-optin)');
    }

    pagesReport.push({
      page: pageName,
      status,
      title: report.title,
      localLinks: localLinks.length,
      gumroadLinks: gumroadAnchors.length,
      consoleErrors: realErrors.length,
      primary: report.primaryBox ? { href: report.primaryBox.href, optin: report.primaryBox.optin } : null,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}

const summary = { ok: problems.length === 0, pages: pagesReport, problems };
if (JSON_ONLY) {
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
} else {
  for (const p of pagesReport) {
    process.stdout.write(`✓ ${p.page}: HTTP ${p.status} · ลิงก์ภายใน ${p.localLinks} · Gumroad ${p.gumroadLinks} · console error ${p.consoleErrors}` +
      (p.primary ? ` · ปุ่มหลัก ${p.primary.href}` : '') + '\n');
  }
  for (const p of problems) process.stdout.write(`✗ ${p}\n`);
  process.stdout.write(summary.ok
    ? `\n✓ sale-page-browser-check ผ่าน — ${pagesReport.length} หน้า (render จริง 390px)\n`
    : `\n✗ sale-page-browser-check: ${problems.length} จุดที่หลุด\n`);
}
process.exit(summary.ok ? 0 : 1);
