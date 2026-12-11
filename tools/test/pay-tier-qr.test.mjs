// tools/test/pay-tier-qr.test.mjs — หน้าจ่ายตรงต้องเลือกแพ็กเกจได้ และ QR/ยอดต้องตาม pricing.json
//
// ที่มา: pay.html / pay-en.html เดิมมี QR พร้อมเพย์แค่ Home — ลูกค้าที่อยากซื้อ Business/Pro
// ต้องเดายอดเอง = โอนผิดยอด เทสต์นี้ผูกหน้าเว็บกับ pricing.json ผ่านสคริปต์กลาง pay-tier-qr.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const pricing = JSON.parse(read('portfolio/pricing.json'));
const script = read('portfolio/pay-tier-qr.js');
const pages = {
  'pay.html': read('portfolio/pay.html'),
  'pay-en.html': read('portfolio/pay-en.html'),
};
const baht = (n) => new Intl.NumberFormat('en-US').format(n);

test('pay-tier-qr.js: มีไฟล์ QR ครบทุกแพ็กเกจใน pricing.json', () => {
  for (const tier of pricing.tiers) {
    assert.ok(script.includes(`qr/${tier.id}.svg`), `สคริปต์ต้องอ้าง qr/${tier.id}.svg`);
  }
});

test('หน้าจ่ายตรงทั้งสองภาษาติดตั้งตัวเลือกแพ็กเกจ + จุดแสดง QR/ยอด', () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.ok(html.includes('src="pay-tier-qr.js"'), `${name}: ต้องโหลด pay-tier-qr.js`);
    assert.ok(html.includes('data-qr-img'), `${name}: ต้องมีจุดแสดง QR (data-qr-img)`);
    assert.ok(html.includes('data-qr-amount'), `${name}: ต้องมีจุดแสดงยอด (data-qr-amount)`);
    assert.ok(html.includes('data-qr-link'), `${name}: ต้องมีลิงก์ไปหน้าคำสั่งซื้อ (data-qr-link)`);
    for (const tier of pricing.tiers) {
      assert.ok(
        html.includes(`value="${tier.id}" data-tier data-thb="${tier.thb}"`),
        `${name}: ปุ่ม ${tier.name} ต้องมี data-thb="${tier.thb}" ตรง pricing.json`
      );
    }
  }
});

/* ── รันสคริปต์จริงใน DOM ปลอม: ต้องเปลี่ยนรูป/ยอด/ลิงก์ตามแพ็กเกจ ── */
class El {
  constructor(attrs = {}) {
    this.attrs = { ...attrs };
    this.textContent = '';
    this.src = attrs.src || '';
    this.alt = '';
    this.href = attrs.href || '';
    this.handlers = {};
  }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  addEventListener(type, fn) { this.handlers[type] = fn; }
}

function makePage() {
  const radios = pricing.tiers.map((t, i) => {
    const el = new El({ value: t.id, 'data-thb': String(t.thb) });
    el.value = t.id; // DOM จริงอ่าน radio.value
    el.checked = i === 0;
    return el;
  });
  const img = new El({ src: 'qr/home.svg' });
  const amounts = [new El(), new El()];
  const tierLabels = [new El()];
  const link = new El({ href: 'order.html?tier=home#tiers' });
  const document = {
    querySelector(sel) {
      if (sel === '[data-tier]:checked') return radios.find((r) => r.checked) || null;
      const m = /^\[data-tier\]\[value="([^"]+)"\]$/.exec(sel);
      if (m) return radios.find((r) => r.attrs.value === m[1]) || null;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '[data-tier]') return radios;
      if (sel === '[data-qr-img]') return [img];
      if (sel === '[data-qr-amount]') return amounts;
      if (sel === '[data-qr-tier]') return tierLabels;
      if (sel === '[data-qr-link]') return [link];
      return [];
    },
  };
  return { radios, img, amounts, tierLabels, link, document };
}

async function run({ fetchOk = true } = {}) {
  const page = makePage();
  const fetchStub = async () => {
    if (!fetchOk) throw new Error('offline');
    return { ok: true, json: async () => pricing };
  };
  new Function('document', 'fetch', script)(page.document, fetchStub);
  await new Promise((r) => setImmediate(r));
  return page;
}

test('เลือก Business/Pro → รูป QR, ยอด และลิงก์เปลี่ยนตาม pricing.json', async () => {
  const page = await run();
  assert.equal(page.img.src, 'qr/home.svg', 'ค่าเริ่มต้น = Home');
  assert.equal(page.amounts[0].textContent, `฿${baht(pricing.tiers[0].thb)}`);

  for (const tier of pricing.tiers.slice(1)) {
    const radio = page.radios.find((r) => r.attrs.value === tier.id);
    radio.checked = true;
    page.radios.forEach((r) => { if (r !== radio) r.checked = false; });
    radio.handlers.change();
    assert.equal(page.img.src, `qr/${tier.id}.svg`, `${tier.name}: รูป QR ต้องเปลี่ยน`);
    for (const el of page.amounts) {
      assert.equal(el.textContent, `฿${baht(tier.thb)}`, `${tier.name}: ยอดต้องมาจาก pricing.json`);
    }
    assert.equal(page.tierLabels[0].textContent, tier.name);
    assert.equal(page.link.href, `order.html?tier=${tier.id}#tiers`);
  }
});

test('โหลด pricing.json ไม่ได้ → ใช้ราคาสำรอง data-thb (ไม่โชว์ยอดผิด)', async () => {
  const page = await run({ fetchOk: false });
  const business = page.radios.find((r) => r.attrs.value === 'business');
  business.checked = true;
  page.radios.forEach((r) => { if (r !== business) r.checked = false; });
  business.handlers.change();
  assert.equal(page.img.src, 'qr/business.svg');
  assert.equal(page.amounts[0].textContent, '฿6,990');
});
