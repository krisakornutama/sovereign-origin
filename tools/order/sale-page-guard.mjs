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
 *  4. หัวใจของช่องทางรับเงิน: buy/order/pay/pay-en ต้องมีเลขบัญชีอย่างน้อยหน้าละ 1 จุด
 *     (กันกรณีมีคนลบบล็อกบัญชีออกแล้วหน้าเว็บเหลือแต่ปุ่มบัตร)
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
const MONEY_PAGES = ['buy.html', 'order.html', 'pay.html', 'pay-en.html', 'buy-intl.html', 'procurement.html'];
const REQUIRED_ACCOUNT_PAGES = ['buy.html', 'order.html', 'pay.html', 'pay-en.html'];

const promoPct = Number(pricing.promo?.percent) || 0;
const promo = (n) => priceFormat.promoThb(n, promoPct);
const allowedUsd = new Set([
  ...pricing.tiers.map((t) => t.usd),
  pricing.renewal.usd,
  ...pricing.tiers.map((t) => promo(t.usd)),
  GUMROAD_PAYOUT_FLOOR,
]);
const allowedThb = new Set([
  ...pricing.tiers.map((t) => t.thb),
  pricing.renewal.thb,
  ...pricing.tiers.map((t) => promo(t.thb)),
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
      const strictPage = MONEY_PAGES.includes(f);
      if (digits !== ACCOUNT && (nearMoney || strictPage)) {
        fail(f, `พบเลขที่อาจเป็นเลขบัญชี "${m[0]}" (ต้องเป็น ${ACCOUNT} เท่านั้น)`);
      }
      if (digits === ACCOUNT) accountHits += 1;
    }
    if (REQUIRED_ACCOUNT_PAGES.includes(f)) {
      if (!t.includes(ACCOUNT)) fail(f, `หน้าเก็บเงินไม่มีเลขบัญชี ${ACCOUNT} เลย`);
      else checked.push(`${f}: มีเลขบัญชี ${ACCOUNT}`);
    }
  }
  checked.push(`ทั้งเว็บมีเลข ${ACCOUNT} ${accountHits} จุด (ทุกจุดที่อยู่บริบทการเงินเป็นเลขนี้)`);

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

  /* 3) ราคา */
  for (const f of MONEY_PAGES) {
    const t = text.get(f);
    if (!t) {
      fail(f, 'ไม่พบไฟล์หน้าจ่ายเงิน (ถูกเปลี่ยนชื่อ/ลบ?)');
      continue;
    }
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

  const buy = text.get('buy.html') || '';
  for (const tier of pricing.tiers) {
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
  const cases = [
    ['เลขบัญชีอื่น', 'pay.html', ACCOUNT, '1234567890'],
    ['ชื่อบัญชีอื่น', 'buy.html', ACCOUNT_NAMES[0], 'สมชาย ใจดี'],
    ['ราคาเก่า', 'buy.html', `$${pricing.tiers[0].usd}`, '$49'],
    ['ลบเลขบัญชี', 'order.html', ACCOUNT, ''],
    ['เลขบัญชีที่สอง', 'order.html', '</main>', '<p>โอนได้ที่ 9876543210</p></main>'],
  ];
  let bad = 0;
  const clean = scan(base);
  if (clean.failures.length !== 0) {
    console.log(`✗ self-test: ไฟล์จริงไม่ผ่านด่านอยู่แล้ว ${clean.failures.length} จุด`);
    bad += 1;
  }
  for (const [label, file, from, to] of cases) {
    const res = scan(mutate(file, from, to));
    const ok = res.failures.length > 0;
    console.log(`${ok ? '✓' : '✗'} self-test: ${label} → ${ok ? `จับได้ ${res.failures.length} จุด` : 'จับไม่ได้!'}`);
    if (!ok) bad += 1;
  }
  if (bad) {
    console.log(`\n✗ sale-page-guard --self-test: ${bad} เคสที่ด่านพลาด`);
    process.exit(1);
  }
  console.log('\n✓ sale-page-guard --self-test ผ่าน — จับ defect ได้ทุกแบบ และไฟล์จริงสะอาด');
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
