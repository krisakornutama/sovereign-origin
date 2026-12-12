// tools/order/pay-pages-browser-check.mjs — ด่านพิสูจน์เบราว์เซอร์จริงของหน้าจ่ายตรง (C2-PAY-009)
// ที่มา: เคสการ์ดยอดโอนค้าง $59 (C2-PAY-005) พิสูจน์ว่าเทสต์ DOM ปลอมไม่พอ — หน้านี้ต้องเปิดจริง
//                  คลิกทุกแพ็กเกจ เช็ก QR/ยอดทั้งการ์ดและ QR/ลิงก์คำสั่งซื้อ/?tier=/อีเมล/คัดลอก และคืน JSON
// ไม่เพิ่ม dependency: ใช้ playwright-core ที่มีอยู่แล้ว (sovereign-frontend) + Chromium ที่ติดตั้งในเครื่อง
// ใช้: node tools/order/pay-pages-browser-check.mjs [--keep]   (exit 0 = ผ่าน, 1 = มีเคสแดง)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PORTFOLIO = path.join(ROOT, 'portfolio');
const pricing = JSON.parse(fs.readFileSync(path.join(PORTFOLIO, 'pricing.json'), 'utf8'));
const baht = (n) => '฿' + new Intl.NumberFormat('en-US').format(n);

const requireFromFrontend = createRequire(path.join(ROOT, 'sovereign-frontend', 'package.json'));
const { chromium } = requireFromFrontend('playwright-core');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css' };

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'pay.html';
        const file = path.join(PORTFOLIO, rel);
        if (!file.startsWith(PORTFOLIO)) { res.writeHead(403); return res.end('forbidden'); }
        const data = fs.readFileSync(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      } catch { res.writeHead(404); res.end('not found'); }
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function main() {
  const { server, port } = await serve();
  const base = `http://127.0.0.1:${port}`;
  const failures = [];
  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok: !!ok, detail }); if (!ok) failures.push(`${name}: ${detail}`); };
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    // จับค่าที่ปุ่มคัดลอกเขียนจริง (clipboard ของเบราว์เซอร์หัวขาดอ่านกลับไม่ได้เสถียร) — กดปุ่มจริงแต่ stub ตัวเขียน
    await page.addInitScript(() => {
      window.__copied = [];
      const orig = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText.bind(navigator.clipboard) : null;
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copied.push(String(x)); if (orig) { try { await orig(String(x)); } catch {} } return undefined; } }, configurable: true });
    });
    const consoleErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => consoleErrors.push(String(e)));

    for (const file of ['pay.html', 'pay-en.html']) {
      for (const tier of pricing.tiers) {
        await page.goto(`${base}/${file}?tier=${tier.id}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(150);
        const state = await page.evaluate(() => ({
          qr: document.querySelector('[data-qr-img]')?.getAttribute('src') || '',
          qrAlt: document.querySelector('[data-qr-img]')?.getAttribute('alt') || '',
          amounts: [...document.querySelectorAll('[data-qr-amount]')].map((e) => e.textContent.trim()),
          cardUsd: document.querySelector('[data-pay-usd]')?.textContent.trim() || '',
          cardThb: document.querySelector('[data-pay-thb]')?.textContent.trim() || '',
          cardTier: document.querySelector('[data-pay-tier]')?.textContent.trim() || '',
          checked: document.querySelector('[data-tier]:checked')?.value || '',
          link: document.querySelector('[data-qr-link]')?.getAttribute('href') || '',
          mail: decodeURIComponent(document.querySelector('[data-slip-mail]')?.getAttribute('href') || ''),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        }));
        const label = `${file}?tier=${tier.id}`;
        check(`${label} QR`, state.qr === `qr/${tier.id}.svg`, state.qr);
        check(`${label} ยอด QR`, state.amounts.every((a) => a === baht(tier.thb)) && state.amounts.length >= 2, state.amounts.join(','));
        check(`${label} การ์ดยอดโอน`, state.cardThb === baht(tier.thb) && state.cardUsd === `$${tier.usd}` && state.cardTier === tier.name, `${state.cardUsd} ${state.cardThb} ${state.cardTier}`);
        check(`${label} ปุ่มเริ่มต้น`, state.checked === tier.id, state.checked);
        check(`${label} ลิงก์คำสั่งซื้อ`, state.link === `order.html?tier=${tier.id}#tiers`, state.link);
        check(`${label} อีเมลเขียนให้`, state.mail.includes('SO-') && state.mail.includes(tier.name) && state.mail.includes(String(tier.thb)), state.mail.slice(0, 120));
        check(`${label} ไม่ล้นจอ 390px`, !state.overflow, 'scrollWidth overflow');

        // กดปุ่มคัดลอกจริง: เลขบัญชีคงที่ + ยอดเปล่าตามแพ็กเกจ (กันพิมพ์เลขผิดบนมือถือเครื่องเดียว)
        await page.evaluate(() => { window.__copied = []; });
        await page.click('[data-copy]');
        await page.click('[data-copy-amount]');
        await page.waitForTimeout(80);
        const copied = await page.evaluate(() => window.__copied || []);
        check(`${label} คัดลอกเลขบัญชี`, copied[0] === '4440626505', copied.join(','));
        check(`${label} คัดลอกยอดโอน`, copied[1] === String(tier.thb), copied.join(','));

        // คลิกสลับไปอีกแพ็กเกจ ต้องตามทันที
        const other = pricing.tiers.find((t) => t.id !== tier.id);
        await page.click(`input[name="pay-tier"][value="${other.id}"]`);
        await page.waitForTimeout(80);
        const after = await page.evaluate(() => ({
          qr: document.querySelector('[data-qr-img]')?.getAttribute('src') || '',
          cardThb: document.querySelector('[data-pay-thb]')?.textContent.trim() || '',
        }));
        check(`${label} คลิก→${other.id}`, after.qr === `qr/${other.id}.svg` && after.cardThb === baht(other.thb), `${after.qr} ${after.cardThb}`);
      }
    }
    // ค่า tier แปลก/ไม่มี ต้องตก Home อย่างปลอดภัย (ไม่เดายอดจาก tier แปลก)
    const home = pricing.tiers.find((x) => x.id === 'home');
    for (const q of ['?tier=invalidtier', '']) {
      await page.goto(`${base}/pay.html${q}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(150);
      const st = await page.evaluate(() => ({
        qr: document.querySelector('[data-qr-img]')?.getAttribute('src') || '',
        checked: document.querySelector('[data-tier]:checked')?.value || '',
        cardThb: document.querySelector('[data-pay-thb]')?.textContent.trim() || '',
      }));
      check(`pay.html${q || '(no tier)'} ตก Home`, st.qr === `qr/${home.id}.svg` && st.checked === 'home' && st.cardThb === baht(home.thb), `${st.checked} ${st.qr} ${st.cardThb}`);
    }
    check('console error เป็น 0', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
  const report = { tool: 'pay-pages-browser-check', at: new Date().toISOString(), ok: failures.length === 0, checks, failures };
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { process.stderr.write(String(e && e.stack || e) + '\n'); process.exit(2); });
