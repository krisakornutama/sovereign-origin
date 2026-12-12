// tools/test/promo-retired.test.mjs — โปร EARLY20 ต้องปิดครบทุกที่หลังวันหมดอายุ
//
// ที่มา: pricing.promo.expires = 2026-12-05 แต่ order.html ยังลด 20% เป็นค่าเริ่มต้น
// ⇒ ลูกค้าเห็น ฿1,590 แต่ QR พร้อมเพย์ที่ commit ไว้เป็นยอดเต็ม ฿1,990 = โอนผิดยอด
// เทสต์นี้กันการถอยกลับ: วันหมดอายุผ่านแล้วต้องได้ราคาเต็มทุกหน้า และ QR ต้องตรงราคาเต็ม
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const pricing = JSON.parse(read('portfolio/pricing.json'));
const orderHtml = read('portfolio/order.html');
const procurementHtml = read('portfolio/procurement.html');
const promoJs = read('portfolio/promo.js');
const promo = pricing.promo;
const promoActive = promo.active !== false;
const priceFormat = (await import('../../portfolio/price-format.js')).default;
const baht = (n) => priceFormat.baht(n);
const promoThb = (t) => baht(priceFormat.promoThb(t.thb, promo.percent));

test('pricing.json: โปรที่เลยวันหมดอายุแล้วต้องถูกปิด (active=false, ไม่มีลิงก์โค้ด)', () => {
  const today = new Date().toISOString().slice(0, 10);
  assert.ok(
    String(promo.expires) < today,
    `โปรยังไม่หมดอายุ (expires=${promo.expires}, today=${today}) — เทสต์นี้คุมกรณีปิดโปร`
  );
  assert.equal(promoActive, false, 'promo.expires เลยมาแล้ว ⇒ ต้องตั้ง promo.active=false');
  assert.equal(promo.gumroadUrl, null, 'โปรปิดแล้ว ⇒ gumroadUrl ต้องเป็น null (ไม่มีโค้ดให้ใช้)');
});

test('order.html: โชว์ราคาเต็ม ไม่มีราคาโปร/เช็คบ็อกซ์/โค้ดที่หมดอายุ', () => {
  for (const tier of pricing.tiers) {
    assert.ok(orderHtml.includes(`฿${baht(tier.thb)}`), `order.html ต้องมีราคาเต็ม ${tier.name} ฿${baht(tier.thb)}`);
    assert.ok(
      !orderHtml.includes(`฿${promoThb(tier)}`),
      `order.html ยังมีราคาโปร ${tier.name} ฿${promoThb(tier)} (โปรปิดแล้ว)`
    );
  }
  assert.doesNotMatch(orderHtml, /<s>/, 'ห้ามมีราคาถูกขีดฆ่า (ส่วนลดที่ปิดแล้ว)');
  assert.doesNotMatch(orderHtml, /id="promo"/, 'ห้ามมีเช็คบ็อกซ์เปิด/ปิดโปร (ปิดถาวรแล้ว)');
  assert.doesNotMatch(orderHtml, /ใช้โค้ด|ลด\s*20\s*%/, 'ห้ามเสนอส่วนลด EARLY20 ที่หมดอายุ');
});

test('order.html: มี QR พร้อมเพย์ครบทุกแพ็กเกจ และเปลี่ยนตามแพ็กเกจที่เลือก', () => {
  for (const tier of pricing.tiers) {
    assert.ok(orderHtml.includes(`qr/${tier.id}.svg`), `order.html ต้องอ้าง qr/${tier.id}.svg`);
    const sidecar = JSON.parse(read(`portfolio/qr/${tier.id}.svg.json`));
    assert.equal(sidecar.amountThb, tier.thb, `QR ${tier.id} ต้องเป็นยอดเต็ม ${tier.thb} บาท`);
  }
  assert.match(
    orderHtml,
    /qrEl\.src = QR_FILES\[tier\]/,
    'order.html ต้องเปลี่ยนรูป QR ตามแพ็กเกจที่เลือก (ไม่ใช่ QR ผิดยอด)'
  );
});

test('procurement.html: เอกสารจัดซื้อต้องไม่มีราคาโปรที่ปิดแล้ว', () => {
  for (const tier of pricing.tiers) {
    assert.ok(procurementHtml.includes(baht(tier.thb)), `procurement.html ต้องมีราคาเต็ม ${tier.name}`);
    assert.ok(
      !procurementHtml.includes(baht(priceFormat.promoThb(tier.thb, promo.percent))),
      `procurement.html ยังมีราคาโปร ${tier.name}`
    );
  }
  assert.doesNotMatch(procurementHtml, /ใช้โค้ด|ลด\s*20\s*%/, 'ห้ามเสนอส่วนลดที่หมดอายุในเอกสารจัดซื้อ');
});

test('promo.js: pricing.promo.active=false → ไม่แตะหน้าเว็บ แม้ gumroadUrl มีค่า', async () => {
  const touched = [];
  const label = {
    get textContent() { return 'static'; },
    set textContent(v) { touched.push(v); },
    appendChild() {},
  };
  const document = {
    querySelector: () => label,
    querySelectorAll: () => [],
    createElement: () => ({ setAttribute() {} }),
    createTextNode: (text) => ({ textContent: String(text) }),
  };
  const pricingWithUrl = {
    ...pricing,
    promo: { ...promo, active: false, gumroadUrl: 'https://oweenhoper.gumroad.com/l/sovereign-os/EARLY20' },
  };
  new Function('document', 'fetch', 'SovereignPriceFormat', promoJs)(
    document,
    async () => ({ ok: true, json: async () => pricingWithUrl }),
    priceFormat
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(touched, [], 'promo.js ต้องไม่เขียนอะไรลงหน้าเว็บเมื่อโปรปิด');
});

test('ด่านจริงผ่าน: pricing:check กับ sale:guard บนไฟล์ปัจจุบัน', () => {
  const run = (script) => spawnSync(process.execPath, [script], { cwd: ROOT, encoding: 'utf8' });
  for (const script of ['tools/order/pricing-check.mjs', 'tools/order/sale-page-guard.mjs']) {
    const r = run(script);
    assert.equal(r.status, 0, `${script} ต้องผ่าน:\n${r.stdout}\n${r.stderr}`);
    assert.doesNotMatch(r.stdout, /✗/, `${script} ต้องไม่มีข้อที่ไม่ผ่าน`);
  }
  const pc = run('tools/order/pricing-check.mjs');
  assert.match(pc.stdout, /order\.html: มี QR พร้อมเพย์ของ Home/, 'pricing:check ต้องตรวจ QR ของ order.html');
});
