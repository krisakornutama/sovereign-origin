#!/usr/bin/env node
/* sale-page-guard — ด่านกัน "หน้าขายที่ build แล้ว" มีเลขบัญชีผิด / ชื่อบัญชีอื่น / ราคาไม่ตรง pricing.json
 *
 * ที่มา: SEAL-024 ตรวจด้วยมือรอบเดียว (curl + grep + sha256) แล้วผ่าน — แต่การตรวจมือไม่กันอะไรเลย
 *        รอบหน้าที่มีคนแก้ buy.html หรือเพิ่มหน้าจ่ายเงินใหม่ จะมีใครรู้ตัวไหมว่าราคา/บัญชีเพี้ยน
 *
 * ใช้:
 *   node tools/order/sale-page-guard.mjs              ตรวจไฟล์จริงใน portfolio/ (exit 1 = มีจุดที่หลุด)
 *   node tools/order/sale-page-guard.mjs --list       ตรวจแล้วพิมพ์รายการที่ผ่านอย่างเดียว
 *   node tools/order/sale-page-guard.mjs --self-test  พิสูจน์ว่าด่านจับ defect ได้จริง (ไม่แตะไฟล์บนดิสก์)
 *
 * กฎ (ทั้งหมดอ่านจากไฟล์จริงใน portfolio/ ซึ่งคือสิ่งที่ Pages เผยแพร่):
 *  1. เลขบัญชี: เลข 10 หลักทุกตัวที่ "อยู่ใกล้บริบทการเงิน" (บัญชี/โอน/ธนาคาร/account/transfer/PromptPay)
 *     ต้องเป็น 4440626505 เท่านั้น · บนหน้าจ่ายเงิน เลข 10 หลักทุกตัวต้องเป็นเลขนี้ (ไม่มีเลขสำรอง)
 *  2. ชื่อบัญชี: ทุกจุดที่เขียน "ชื่อบัญชี …" / "account … name …" ต้องเป็น กฤษกรณ์ อุตมะ / Krisakorn Utama
 *     · ชื่อไทยในวงเล็บที่ติดกับเลขบัญชีก็ต้องเป็นชื่อเดียวกัน
 *  3. ราคา: บนหน้าขาย/หน้าจ่ายเงิน ราคา USD/THB ต้องมาจาก pricing.json (tiers + renewal + ส่วนลด promo)
 *     — ยกเว้นข้อยกเว้นที่ไม่ใช่ราคาเฉพาะที่ระบุไว้ (ค่าธรรมเนียมขั้นต่ำของ Gumroad $100)
 *  4. หน้าจ่ายเงินต้องมีเลขบัญชี: หน้าที่มีช่องราคา (data-price) ต้องบอกช่องทางโอน (เลขบัญชี) ด้วย
 *     และทั้งเว็บต้องมีหน้าจ่ายเงินที่ถือเลขบัญชีอย่างน้อย 1 หน้า (กันลบบล็อกบัญชีจนเหลือแต่ปุ่มบัตร)
 *
 * “หน้าจ่ายเงิน” ไม่ได้มาจากรายชื่อไฟล์ที่ hardcode — ด่านหาเองจากสัญญาณในเนื้อหน้า:
 *   เลขบัญชี 4440626505 · ช่องราคา data-price · จุดเสียบโปร data-promo-note · ชื่อบัญชี · ลิงก์ชำระเงิน Gumroad
 * ⇒ เพิ่ม pay-ใหม่.html แล้วลืมลงทะเบียน ก็ยังถูกตรวจราคา/บัญชีทันที (มี self-test พิสูจน์ข้อนี้)
 *   ข้อควรรู้: หน้าโฮม (ไม่มีสัญญาณ) และหน้าบล็อกที่เล่าเรื่องราคาแบบไม่ใช่ช่องทางจ่ายเงิน จะไม่ถูกสแกนราคา
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// สูตรราคา/yอดโปรต้องมาจากจุดเดียวกับ pricing-check (SEAL-017) — ห้ามเขียนซ้ำในด่านนี้
import priceFormat from '../../portfolio/price-format.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = path.join(ROOT, 'portfolio');
const pricing = JSON.parse(fs.readFileSync(path.join(SITE, 'pricing.json'), 'utf8'));

const ACCOUNT = '4440626505';
const ACCOUNT_NAMES = ['กฤษกรณ์ อุตมะ', 'Krisakorn Utama'];
const GUMROAD_PAYOUT_FLOOR = 100; // ไม่ใช่ราคา: ข้อความ "Gumroad pays out to Thailand at $100" ใน pay-en.html
/* ลิงก์สินค้าจริงบน Gumroad = หลักฐานว่าหน้านั้นพาไปจ่ายเงิน (กันคำว่า “Gumroad” เฉย ๆ ในเมนู) */
const CHECKOUT_URL = /oweenhoper\.gumroad\.com\/l\/sovereign-os/i;
const SELLER_ACCOUNT = '4440626505';

/* ด่านหา “หน้าจ่ายเงิน” เองจากสัญญาณในหน้า — ไม่มีรายชื่อไฟล์ให้ลืมอัปเดต */
const MONEY_SIGNALS = [
  { why: 'มีเลขบัญชี', hit: (html) => html.includes(SELLER_ACCOUNT) },
  { why: 'มีช่องราคา data-price', hit: (html) => html.includes('data-price') },
  { why: 'มีจุดเสียบโปร data-promo-note', hit: (html) => html.includes('data-promo-note') },
  { why: 'มีชื่อบัญชี', hit: (html) => html.includes('ชื่อบัญชี') },
  { why: 'มีลิงก์ชำระเงิน Gumroad', hit: (html) => CHECKOUT_URL.test(html) },
];

function discoverMoneyPages(rawByFile) {
  const found = new Map(); // ไฟล์ → สาเหตุที่ถูกนับเป็นหน้าจ่ายเงิน
  for (const [file, html] of rawByFile) {
    const reasons = MONEY_SIGNALS.filter((s) => s.hit(html)).map((s) => s.why);
    if (reasons.length > 0) found.set(file, reasons);
  }
  return found;
}

const promoPct = Number(pricing.promo?.percent) || 0;
const promo = (n) => priceFormat.promoThb(n, promoPct);
/* โปรที่ปิดแล้ว (pricing.promo.active=false) — ราคาหลังลดต้องไม่ปรากฏบนหน้าจ่ายเงินอีก */
const promoActive = pricing.promo?.active !== false;
const allowedUsd = new Set([
  ...pricing.tiers.map((t) => t.usd),
  pricing.renewal.usd,
  ...(promoActive ? pricing.tiers.map((t) => promo(t.usd)) : []),
  GUMROAD_PAYOUT_FLOOR,
]);
const allowedThb = new Set([
  ...pricing.tiers.map((t) => t.thb),
  pricing.renewal.thb,
  ...(promoActive ? pricing.tiers.map((t) => promo(t.thb)) : []),
]);

/* อ่าน "ข้อความที่ลูกค้าเห็น" — ตัด script/style/svg ออก ตัวเลขในโค้ดไม่ใช่ราคา/บัญชี */
function renderText(raw) {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
}

/* ตรวจชุดหน้า (Map: ชื่อไฟล์ → HTML) แล้วคืนผล — ไม่มี side effect ต่อดิสก์ */
function scan(rawByFile) {
  const failures = [];
  const checked = [];
  const fail = (where, msg) => failures.push(`${where}: ${msg}`);
  const files = [...rawByFile.keys()].sort();
  const text = new Map(files.map((f) => [f, renderText(rawByFile.get(f))]));

  const moneyPages = discoverMoneyPages(rawByFile);
  if (moneyPages.size === 0) fail('ทั้งเว็บ', 'ไม่พบหน้าจ่ายเงินเลย (ไม่มีเลขบัญชี/ช่องราคา/ลิงก์ชำระเงิน) — ด่านตรวจไม่ได้อะไรเลย');
  else checked.push(`พบหน้าจ่ายเงิน ${moneyPages.size} หน้าโดยอัตโนมัติ: ${[...moneyPages.keys()].map((f) => `${f} (${moneyPages.get(f).join(', ')})`).join(' · ')}`);

  /* 1) เลขบัญชี */
  const accountLike = /\d{10}|\d{3}[- ]\d[- ]\d{5}[- ]\d[- ]\d/g;
  const moneyContext = /บัญชี|โอน|ธนาคาร|พร้อมเพย์|account|transfer|bank|PromptPay|Krungthai/i;
  let accountHits = 0;
  for (const f of files) {
    const t = text.get(f);
    for (const m of t.matchAll(accountLike)) {
      const digits = m[0].replace(/\D/g, '');
      const around = t.slice(Math.max(0, m.index - 90), m.index + m[0].length + 90);
      const nearMoney = moneyContext.test(around);
      const strictPage = moneyPages.has(f);
      if (digits !== ACCOUNT && (nearMoney || strictPage)) {
        fail(f, `พบเลขที่อาจเป็นเลขบัญชี "${m[0]}" (ต้องเป็น ${ACCOUNT} เท่านั้น)`);
      }
      if (digits === ACCOUNT) accountHits += 1;
    }
    if (moneyPages.has(f) && !t.includes(ACCOUNT) && moneyPages.get(f).includes('มีช่องราคา data-price')) {
      fail(f, `หน้าราคาไม่มีเลขบัญชี ${ACCOUNT} เลย (ลูกค้าโอนไม่ได้)`);
    }
  }
  checked.push(`ทั้งเว็บมีเลข ${ACCOUNT} ${accountHits} จุด (ทุกจุดที่อยู่บริบทการเงินเป็นเลขนี้)`);
  if (![...moneyPages.keys()].some((f) => text.get(f).includes(ACCOUNT))) {
    fail('ทั้งเว็บ', `ไม่มีหน้าจ่ายเงินที่ถือเลขบัญชี ${ACCOUNT} เลย — ช่องทางรับเงินหายไปทั้งเว็บ`);
  }

  /* 2) ชื่อบัญชี */
  const namePatterns = [
    /ชื่อบัญชี\s*[:：]?\s*([^\n<·|]{2,40})/g,
    /บัญชี[^<>\n]{0,25}?ชื่อ\s+([^\n<·|]{2,40})/g,
    /account[^<\n]{0,40}?name\s+([A-Za-z][A-Za-z.\s]{3,40})/gi,
  ];
  let nameHits = 0;
  for (const f of files) {
    const t = text.get(f);
    for (const re of namePatterns) {
      for (const m of t.matchAll(re)) {
        const value = m[1].replace(/\s+/g, ' ').trim().replace(/[.,;:)]+$/, '');
        nameHits += 1;
        if (!ACCOUNT_NAMES.some((n) => value.startsWith(n))) {
          fail(f, `ชื่อบัญชี "${value}" ไม่ใช่ ${ACCOUNT_NAMES.join(' / ')}`);
        }
      }
    }
    for (const m of t.matchAll(new RegExp(`${ACCOUNT}\\s*\\(([^)]{2,40})\\)`, 'g'))) {
      const value = m[1].replace(/\s+/g, ' ').trim();
      nameHits += 1;
      if (!ACCOUNT_NAMES.some((n) => value.startsWith(n))) {
        fail(f, `ชื่อในวงเล็บหลังเลขบัญชี "${value}" ไม่ใช่ชื่อเจ้าของบัญชี`);
      }
    }
  }
  if (nameHits === 0) fail('ทั้งเว็บ', 'ไม่พบชื่อบัญชีที่ผูกกับช่องทางรับเงินเลย — ตรวจว่าไม่ได้ลบชื่อออก');
  else checked.push(`ชื่อบัญชีที่ตรวจ ${nameHits} จุด เป็น ${ACCOUNT_NAMES[0]} / ${ACCOUNT_NAMES[1]} ทั้งหมด`);

  /* 3) ราคา — ไล่ทุกหน้าที่ด่านค้นพบเอง ไม่ใช่รายชื่อที่ hardcode */
  for (const f of moneyPages.keys()) {
    const t = text.get(f);
    const usd = new Set();
    for (const m of t.matchAll(/\$\s?([0-9][0-9,]*)/g)) usd.add(Number(m[1].replace(/,/g, '')));
    for (const v of usd) {
      if (!allowedUsd.has(v)) fail(f, `ราคา $${v} ไม่ตรงกับ pricing.json (อนุญาต ${[...allowedUsd].sort((a, b) => a - b).join('/')})`);
    }
    const thb = new Set();
    for (const m of t.matchAll(/([0-9][0-9,]{2,})\s*(?:฿|บาท)/g)) thb.add(Number(m[1].replace(/,/g, '')));
    for (const m of t.matchAll(/฿\s?([0-9][0-9,]{2,})/g)) thb.add(Number(m[1].replace(/,/g, '')));
    for (const v of thb) {
      if (!allowedThb.has(v)) fail(f, `ราคา ${v.toLocaleString('en-US')} บาท ไม่ตรงกับ pricing.json`);
    }
    checked.push(`${f}: USD {${[...usd].sort((a, b) => a - b).join(', ')}} · THB {${[...thb].sort((a, b) => a - b).join(', ')}}`);
  }

  /* 5) ช่องทางบัตร/Gumroad = ทางเลือก (opt-in) — ช่องทางหลักคือโอน/PromptPay + ไลเซนส์ที่เซ็นเอง */
  // ที่มา: C2-PAY-001 — ลิงก์บัตรต้องติด marker data-optin เสมอ เพื่อไม่ให้หน้าเว็บผลักลูกค้าไปจ่ายผ่านตัวกลาง
  // เป็นทางหลักโดยไม่ตั้งใจ (ด่านนี้ไม่สนใจว่า Gumroad ยังอยู่ไหม — สนว่า "ถูกทำเครื่องหมายว่าเป็นทางเลือก" ไหม)
  let checkoutLinks = 0;
  let optinLinks = 0;
  for (const f of files) {
    const raw = rawByFile.get(f);
    let i = raw.indexOf('<a ');
    while (i !== -1) {
      const close = raw.indexOf('</a>', i);
      const tag = close === -1 ? raw.slice(i) : raw.slice(i, close + 4);
      if (CHECKOUT_URL.test(tag)) {
        checkoutLinks += 1;
        if (tag.includes('data-optin')) { optinLinks += 1; }
        else fail(f, 'ลิงก์จ่ายด้วยบัตร/Gumroad ต้องมี marker data-optin (ช่องทางหลักของร้านคือโอน/PromptPay → ไลเซนส์)');
      }
      i = close === -1 ? -1 : raw.indexOf('<a ', close);
    }
  }
  if (checkoutLinks === 0) checked.push('ไม่พบลิงก์บัตร/Gumroad เลย (ทั้งร้านขายผ่านโอน/PromptPay)');
  else checked.push(`ลิงก์บัตร/Gumroad ${optinLinks}/${checkoutLinks} จุดติด marker data-optin (เป็นทางเลือก)`);

  /* หน้าขายหลักต้องมีราคาครบทุกแพ็กเกจ (หน้าอื่นอาจแสดงแค่บางแพ็กเกจ) */
  const buy = text.get('buy.html');
  if (buy === undefined) fail('buy.html', 'ไม่พบหน้าขายหลัก buy.html (ถูกเปลี่ยนชื่อ/ลบ?)');
  else for (const tier of pricing.tiers) {
    if (!buy.includes(`$${tier.usd}`)) fail('buy.html', `ไม่พบราคา $${tier.usd} ของแพ็กเกจ ${tier.name}`);
  }

  return { failures, checked };
}

function readSite() {
  const files = fs.readdirSync(SITE).filter((f) => f.endsWith('.html')).sort();
  return new Map(files.map((f) => [f, fs.readFileSync(path.join(SITE, f), 'utf8')]));
}

/* พิสูจน์ว่าด่านจับ defect ได้จริง — สร้าง defect ในหน่วยความจำ ไม่แตะไฟล์บนดิสก์ */
function selfTest() {
  const base = readSite();
  const mutate = (file, from, to) => {
    const copy = new Map(base);
    const src = copy.get(file);
    if (!src.includes(from)) throw new Error(`self-test: ไม่พบ "${from}" ใน ${file}`);
    copy.set(file, src.split(from).join(to));
    return copy;
  };
  /* คัดลอกหน้าจริงเป็นไฟล์ชื่อใหม่ = จำลอง “หน้าจ่ายเงินที่ยังไม่ลงทะเบียน” (ด่านไม่รู้จักชื่อนี้มาก่อน) */
  const addPage = (from, to, edits) => {
    const copy = new Map(base);
    let html = copy.get(from);
    if (html === undefined) throw new Error(`self-test: ไม่พบ ${from}`);
    for (const [a, b] of edits) {
      if (!html.includes(a)) throw new Error(`self-test: ไม่พบ "${a}" ใน ${from}`);
      html = html.split(a).join(b);
    }
    copy.set(to, html);
    return copy;
  };
  const cases = [
    { label: 'เลขบัญชีอื่น', pages: () => mutate('pay.html', ACCOUNT, '1234567890'), expect: 'pay.html' },
    { label: 'ชื่อบัญชีอื่น', pages: () => mutate('buy.html', ACCOUNT_NAMES[0], 'สมชาย ใจดี'), expect: 'buy.html' },
    { label: 'ราคาเก่า', pages: () => mutate('buy.html', `$${pricing.tiers[0].usd}`, '$49'), expect: 'buy.html' },
    { label: 'ลบเลขบัญชี', pages: () => mutate('order.html', ACCOUNT, ''), expect: 'order.html' },
    { label: 'เลขบัญชีที่สอง', pages: () => mutate('order.html', '</main>', '<p>โอนได้ที่ 9876543210</p></main>'), expect: 'order.html' },
    { label: 'ลิงก์บัตรไม่มี marker opt-in', pages: () => mutate('buy.html', 'data-optin', ''), expect: 'buy.html' },
    /* ── หน้าจ่ายเงินใหม่ที่ยังไม่ลงทะเบียน: ต้องถูกตรวจเพราะด่านหาเองจากสัญญาณในหน้า ── */
    {
      label: 'หน้าใหม่ (มีช่องราคา data-price) ราคาเก่า',
      pages: () => addPage('buy.html', 'checkout-2027.html', [[`$${pricing.tiers[0].usd}`, '$49']]),
      expect: 'checkout-2027.html',
    },
    {
      label: 'หน้าใหม่ (มีแต่เลขบัญชี) ราคาเพี้ยน',
      pages: () => addPage('pay.html', 'bank-transfer-2027.html', [['</main>', '<p>ยอดโอน ฿12,345</p></main>']]),
      expect: 'bank-transfer-2027.html',
    },
    {
      label: 'หน้าใหม่ (ลิงก์ Gumroad) ราคาเก่า',
      pages: () => addPage('buy-intl.html', 'intl-2027.html', [['$199', '$250']]),
      expect: 'intl-2027.html',
    },
    {
      label: 'หน้าใหม่ (มีช่องราคา) ไม่มีเลขบัญชี',
      pages: () => addPage('buy.html', 'checkout-no-bank.html', [[ACCOUNT, '']]),
      expect: 'checkout-no-bank.html',
    },
  ];
  /* ราคาโปรที่ปิดแล้วต้องไม่หลุดมาบนหน้าจ่ายเงิน (ยอดเก่า 1,590 ไม่ใช่ราคาที่รับแล้ว) */
  if (!promoActive) {
    cases.push({
      label: 'ราคาโปรที่ปิดแล้ว',
      pages: () => mutate('order.html', '</main>', '<p>ยอดโอน ฿1,590</p></main>'),
      expect: 'order.html',
    });
  }
  let bad = 0;
  const clean = scan(base);
  if (clean.failures.length !== 0) {
    console.log(`✗ self-test: ไฟล์จริงไม่ผ่านด่านอยู่แล้ว ${clean.failures.length} จุด`);
    for (const f of clean.failures) console.log(`  ✗ ${f}`);
    bad += 1;
  }
  for (const { label, pages, expect } of cases) {
    const res = scan(pages());
    /* ต้องล้มและต้องชี้ไปที่ไฟล์ที่ผิดจริง (ไม่ใช่ล้มเพราะไฟล์อื่น) */
    const hit = res.failures.filter((f) => f.startsWith(`${expect}:`));
    const ok = hit.length > 0;
    console.log(`${ok ? '✓' : '✗'} self-test: ${label} → ${ok ? `จับได้ ${hit.length} จุดที่ ${expect}` : 'จับไม่ได้!'}`);
    if (!ok) bad += 1;
  }
  if (bad) {
    console.log(`\n✗ sale-page-guard --self-test: ${bad} เคสที่ด่านพลาด`);
    process.exit(1);
  }
  console.log(`\n✓ sale-page-guard --self-test ผ่าน — ${cases.length} เคส (รวมหน้าใหม่ที่ยังไม่ลงทะเบียน) และไฟล์จริงสะอาด`);
}

if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const { failures, checked } = scan(readSite());
  if (!process.argv.includes('--list')) {
    if (failures.length === 0) for (const line of checked) console.log(`✓ ${line}`);
  }
  if (failures.length) {
    for (const f of failures) console.log(`✗ ${f}`);
    console.log(`\n✗ sale-page-guard: ${failures.length} จุดที่หลุด — แก้ให้ตรง pricing.json/บัญชี ${ACCOUNT} ก่อน merge`);
    process.exit(1);
  }
  console.log(`\n✓ sale-page-guard ผ่าน — บัญชีเดียว ${ACCOUNT} · ชื่อ ${ACCOUNT_NAMES[0]} · ราคาตรง pricing.json`);
}
