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

test('หน้าจ่ายตรงทั้งสองภาษาติดตั้งตัวเลือกแพ็กเกจ + จุดแสดง QR/ยอด + การ์ดยอดโอน', () => {
  for (const [name, html] of Object.entries(pages)) {
    assert.ok(html.includes('src="pay-tier-qr.js"'), `${name}: ต้องโหลด pay-tier-qr.js`);
    assert.ok(html.includes('data-qr-img'), `${name}: ต้องมีจุดแสดง QR (data-qr-img)`);
    assert.ok(html.includes('data-qr-amount'), `${name}: ต้องมีจุดแสดงยอด (data-qr-amount)`);
    assert.ok(html.includes('data-qr-link'), `${name}: ต้องมีลิงก์ไปหน้าคำสั่งซื้อ (data-qr-link)`);
    for (const hook of ['data-pay-usd', 'data-pay-thb', 'data-pay-tier', 'data-pay-detail']) {
      assert.ok(html.includes(hook), `${name}: การ์ดยอดโอนต้องมีจุดเขียน ${hook}`);
    }
    for (const tier of pricing.tiers) {
      assert.ok(
        html.includes(`value="${tier.id}" data-tier data-thb="${tier.thb}"`),
        `${name}: ปุ่ม ${tier.name} ต้องมี data-thb="${tier.thb}" ตรง pricing.json`
      );
      assert.ok(
        html.includes(`value="${tier.id}" data-tier data-thb="${tier.thb}" data-usd="${tier.usd}" data-machines="${tier.machines}" data-perpetual="${tier.perpetual}"`),
        `${name}: ปุ่ม ${tier.name} ต้องมีราคาสำรอง usd/machines/perpetual ตรง pricing.json`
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
  setAttribute(n, v) { this.attrs[n] = String(v); }
  addEventListener(type, fn) { this.handlers[type] = fn; }
}

function makePage(lang = 'th', search = '') {
  const radios = pricing.tiers.map((t, i) => {
    const el = new El({
      value: t.id,
      'data-thb': String(t.thb),
      'data-usd': String(t.usd),
      'data-machines': String(t.machines),
      'data-perpetual': String(t.perpetual),
    });
    el.value = t.id; // DOM จริงอ่าน radio.value
    el.checked = i === 0;
    return el;
  });
  const img = new El({ src: 'qr/home.svg' });
  const amounts = [new El(), new El()];
  const tierLabels = [new El()];
  const link = new El({ href: 'order.html?tier=home#tiers' });
  const cardUsd = new El();
  const cardThb = new El();
  const cardTier = new El();
  const cardDetail = new El();
  const document = {
    documentElement: { lang },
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
      if (sel === '[data-pay-usd]') return [cardUsd];
      if (sel === '[data-pay-thb]') return [cardThb];
      if (sel === '[data-pay-tier]') return [cardTier];
      if (sel === '[data-pay-detail]') return [cardDetail];
      return [];
    },
  };
  const copyButtons = [
    Object.assign(new El({ 'data-copy': '4440626505' }), { textContent: lang === 'en' ? 'Copy account number' : 'คัดลอกเลขบัญชี' }),
    Object.assign(new El({ 'data-copy-amount': '' }), { textContent: lang === 'en' ? 'Copy amount' : 'คัดลอกยอดโอน' }),
  ];
  const mailAnchors = [new El({ href: 'mailto:oweenhoper@gmail.com' }), new El({ href: 'mailto:oweenhoper@gmail.com' })];
  const clipboardWrites = [];
  const window = { location: { search } };
  const navigator = { clipboard: { writeText: async (v) => { clipboardWrites.push(v); } } };
  const baseQuerySelectorAll = document.querySelectorAll.bind(document);
  document.querySelectorAll = (sel) => {
    if (sel === '[data-copy]') return copyButtons;
    if (sel === '[data-copy-amount]') return [copyButtons[1]];
    if (sel === '[data-slip-mail]') return mailAnchors;
    return baseQuerySelectorAll(sel);
  };
  return { radios, img, amounts, tierLabels, link, cardUsd, cardThb, cardTier, cardDetail, document, window, navigator, copyButtons, mailAnchors, clipboardWrites, search };
}

async function run({ fetchOk = true, lang = 'th', search = '' } = {}) {
  const page = makePage(lang, search);
  const fetchStub = async () => {
    if (!fetchOk) throw new Error('offline');
    return { ok: true, json: async () => pricing };
  };
  new Function('document', 'fetch', 'window', 'navigator', script)(page.document, fetchStub, page.window, page.navigator);
  await new Promise((r) => setImmediate(r));
  return page;
}

/* ข้อความบรรยายใต้ราคาที่สคริปต์ต้องสร้างจาก pricing.json (ไทย = ถ้อยคำใน JSON, อังกฤษ = แปลงจากตัวเลข) */
function detailFor(tier, lang) {
  if (lang === 'en') {
    if (tier.perpetual) return 'Perpetual — no expiry';
    const years = Math.round(tier.days / 365);
    return `${tier.machines} machine${tier.machines === 1 ? '' : 's'} · ${years} year${years === 1 ? '' : 's'} of 1.x updates`;
  }
  if (tier.perpetual) return tier.updates;
  return `ใช้ ${tier.machines} เครื่อง · ${tier.updates}`;
}

function selectTier(page, tier) {
  const radio = page.radios.find((r) => r.attrs.value === tier.id);
  radio.checked = true;
  page.radios.forEach((r) => { if (r !== radio) r.checked = false; });
  radio.handlers.change();
}

test('เลือก Business/Pro → รูป QR, ยอด และลิงก์เปลี่ยนตาม pricing.json', async () => {
  const page = await run();
  assert.equal(page.img.src, 'qr/home.svg', 'ค่าเริ่มต้น = Home');
  assert.equal(page.amounts[0].textContent, `฿${baht(pricing.tiers[0].thb)}`);

  for (const tier of pricing.tiers.slice(1)) {
    selectTier(page, tier);
    assert.equal(page.img.src, `qr/${tier.id}.svg`, `${tier.name}: รูป QR ต้องเปลี่ยน`);
    for (const el of page.amounts) {
      assert.equal(el.textContent, `฿${baht(tier.thb)}`, `${tier.name}: ยอดต้องมาจาก pricing.json`);
    }
    assert.equal(page.tierLabels[0].textContent, tier.name);
    assert.equal(page.link.href, `order.html?tier=${tier.id}#tiers`);
  }
});

test('การ์ด "ยอดที่ต้องโอน" เปลี่ยนตามแพ็กเกจ ทั้งภาษาไทยและอังกฤษ', async () => {
  for (const lang of ['th', 'en']) {
    const page = await run({ lang });
    const assertCard = (tier) => {
      assert.equal(page.cardUsd.textContent, `$${tier.usd}`, `${lang}/${tier.name}: ยอด USD ในการ์ด`);
      assert.equal(page.cardTier.textContent, tier.name, `${lang}/${tier.name}: ชื่อแพ็กเกจในการ์ด`);
      assert.equal(page.cardDetail.textContent, detailFor(tier, lang), `${lang}/${tier.name}: รายละเอียดในการ์ด`);
      assert.equal(page.cardThb.textContent, `฿${baht(tier.thb)}`, `${lang}/${tier.name}: ยอดบาทในการ์ดต้องเท่า QR`);
    };

    assertCard(pricing.tiers[0]);
    for (const tier of pricing.tiers.slice(1)) {
      selectTier(page, tier);
      assertCard(tier);
    }
  }
});

test('โหลด pricing.json ไม่ได้ → ใช้ราคาสำรอง data-thb (ไม่โชว์ยอดผิด)', async () => {
  const page = await run({ fetchOk: false });
  const business = pricing.tiers.find((t) => t.id === 'business');
  selectTier(page, business);
  assert.equal(page.img.src, 'qr/business.svg');
  assert.equal(page.amounts[0].textContent, '฿6,990');
  assert.equal(page.cardUsd.textContent, '$199', 'การ์ดต้องใช้ราคาสำรอง data-usd');
  assert.equal(page.cardThb.textContent, '฿6,990', 'การ์ดต้องใช้ราคาสำรอง data-thb');
  assert.equal(page.cardTier.textContent, 'Business');
  assert.equal(page.cardDetail.textContent, detailFor(business, 'th'), 'การ์ดต้องใช้ราคาสำรอง data-machines');
});
test('หน้าจ่ายตรงบอกของที่ต้องส่งครบ 7 อย่าง และชี้ไปหน้าเลขคำสั่งซื้อ', () => {
  const needed = {
    'pay.html': ['เลขที่คำสั่งซื้อ', 'ใส่ในหมายเหตุ', 'แนบสลิป', 'แพ็กเกจ', 'ยอดที่โอน', 'ชื่อที่จะพิมพ์บนไลเซนส์', 'อีเมลรับไฟล์', 'machine id', 'เวลา', 'order.html'],
    'pay-en.html': ['order reference', 'in the transfer note', 'Attach the slip', 'tier', 'amount sent', 'name to print on the license', 'email for the files', 'machine id', 'time', 'order.html'],
  };
  for (const [name, words] of Object.entries(needed)) {
    const html = pages[name];
    for (const w of words) {
      assert.ok(html.includes(w), `${name}: ต้องบอกให้ส่ง "${w}" เพื่อจับคู่/ออกไลเซนส์`);
    }
    assert.ok(html.includes('oweenhoper@gmail.com'), `${name}: ต้องบอกอีเมลรับสลิป`);
  }
});

test('เปิดหน้าด้วยลิงก์ ?tier=business|pro → เลือกแพ็กเกจนั้นตั้งแต่ต้น (QR/ยอด/การ์ดตรง)', async () => {
  for (const tier of pricing.tiers.slice(1)) {
    const page = await run({ search: `?tier=${tier.id}` });
    assert.equal(page.img.src, `qr/${tier.id}.svg`, `${tier.name}: QR เริ่มต้นต้องเป็นของแพ็กเกจตามลิงก์`);
    assert.equal(page.amounts[0].textContent, `฿${baht(tier.thb)}`, `${tier.name}: ยอด QR เริ่มต้น`);
    assert.equal(page.cardThb.textContent, `฿${baht(tier.thb)}`, `${tier.name}: การ์ดยอดโอนเริ่มต้น`);
    assert.equal(page.cardUsd.textContent, `$${tier.usd}`, `${tier.name}: USD ในการ์ด`);
    assert.equal(page.cardTier.textContent, tier.name, `${tier.name}: ชื่อในการ์ด`);
    const checked = page.radios.find((r) => r.checked);
    assert.equal(checked && checked.value, tier.id, `${tier.name}: ปุ่มที่ติ๊กเริ่มต้น`);
    assert.equal(page.link.href, `order.html?tier=${tier.id}#tiers`, `${tier.name}: ลิงก์คำสั่งซื้อ`);
  }
  const noParam = await run({ search: '' });
  assert.equal(noParam.img.src, 'qr/home.svg', 'ไม่มี ?tier= → Home เหมือนเดิม');
  const junk = await run({ search: '?tier=enterprise' });
  assert.equal(junk.img.src, 'qr/home.svg', '?tier= ไม่รู้จัก → กลับ Home (ไม่โชว์ยอดผิดด้วย tier แปลก)');
});

test('ปุ่มส่งสลิปเขียนอีเมลให้เองครบ 7 อย่างตามแพ็กเกจที่เลือก (ทั้ง th/en)', async () => {
  for (const lang of ['th', 'en']) {
    const page = await run({ lang });
    const words = lang === 'en'
      ? ['order reference', 'Attach the slip', 'Tier:', 'Amount sent:', 'License name:', 'Email:', 'Transfer time:']
      : ['เลขที่คำสั่งซื้อ', 'แนบสลิป', 'แพ็กเกจ:', 'ยอดที่โอน:', 'ชื่อบนไลเซนส์:', 'อีเมลรับไฟล์:', 'เวลาโอน:'];
    for (const tier of pricing.tiers) {
      selectTier(page, tier);
      const href = decodeURIComponent(page.mailAnchors[0].href);
      assert.ok(href.startsWith('mailto:oweenhoper@gmail.com'), `${lang}/${tier.name}: ต้องส่งไปอีเมลผู้ขาย`);
      for (const w of words) assert.ok(href.includes(w), `${lang}/${tier.name}: อีเมลต้องมี "${w}"`);
      assert.ok(href.includes(`฿${baht(tier.thb)}`) || href.includes(String(tier.thb)), `${lang}/${tier.name}: อีเมลต้องมียอด ${tier.thb}`);
      assert.ok(href.includes(tier.name), `${lang}/${tier.name}: อีเมลต้องมีชื่อแพ็กเกจ`);
      assert.ok(href.includes('SO-'), `${lang}/${tier.name}: อีเมลต้องมี SO-XXXX placeholders for ref`);
    }
  }
});

test('ปุ่มคัดลอก: เลขบัญชี + ยอดโอนตามแพ็กเกจ (กันพิมพ์ผิดบนมือถือ)', async () => {
  for (const lang of ['th', 'en']) {
    const page = await run({ lang });
    for (const tier of pricing.tiers) {
      selectTier(page, tier);
      page.copyButtons[1].handlers.click();
      await new Promise((r) => setImmediate(r));
      assert.equal(page.clipboardWrites.at(-1), String(tier.thb), `${lang}/${tier.name}: คัดลอกยอดต้องเป็นตัวเลขเปล่า ${tier.thb}`);
    }
    page.copyButtons[0].handlers.click();
    await new Promise((r) => setImmediate(r));
    assert.equal(page.clipboardWrites.at(-1), '4440626505', `${lang}: คัดลอกเลขบัญชี`);
  }
});

test('มีด่านเบราว์เซอร์จริง commit ไว้ (pay-pages-browser-check) ต้องเช็กทุก tier x 2 หน้า', () => {
  const bc = read('tools/order/pay-pages-browser-check.mjs');
  for (const w of ['pay.html', 'pay-en.html', 'data-qr-img', 'data-pay-thb', 'data-slip-mail', '?tier=', 'data-copy-amount', 'clipboard', 'invalidtier']) {
    assert.ok(bc.includes(w), `browser-check ต้องเช็ก "${w}"`);
  }
});
