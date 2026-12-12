#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// tools/order/pricing-check.mjs — กันราคาบนหน้าเว็บหลุดจาก pricing.json
//
// ที่มา: ราคาอยู่ 3 ที่ (pricing.json, order.html, procurement.html) — ถ้าแก้ที่เดียว
// ลูกค้าจะเห็นยอดโอนไม่ตรงกับที่เครื่องมือ fulfill ตรวจ ราคาผิด = โอนผิด = ต้องคืนเงิน
//
// ตรวจ: ราคาใน pricing.json สมเหตุสมผล (เทียบ USD) + ตัวเลขที่โชว์บนหน้าเว็บตรงกับ JSON
// exit: 0 = ตรงกัน · 1 = มีจุดที่หลุด
// ─────────────────────────────────────────────────────────────────────────────

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// สูตรจัดรูปแบบราคาตัวเดียวกับที่หน้าเว็บใช้ (portfolio/price-format.js) — ห้ามเขียนซ้ำในไฟล์นี้
import priceFormat from '../../portfolio/price-format.js';
// ตัวสร้าง head ของ buy.html จาก pricing.json — ใช้ตัวเดียวกันตรวจว่า head ไม่ได้ถูกแก้มือ
import { renderHead } from './sync-head.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pricing = JSON.parse(readFileSync(path.join(ROOT, 'portfolio', 'pricing.json'), 'utf8'));

const { usdPrice, baht, approxThb, roundTo, priceTexts, promoThb } = priceFormat;
const thb = baht;
const promoPrice = (list) => promoThb(list, pricing.promo.percent);
/* โปรที่ปิดแล้ว (active=false) = หน้าเว็บต้องโชว์ราคาเต็มอย่างเดียว ไม่มีราคาโปร/โค้ดค้าง */
const promoActive = pricing.promo?.active !== false;

const pages = {
  'portfolio/order.html': readFileSync(path.join(ROOT, 'portfolio', 'order.html'), 'utf8'),
  'portfolio/procurement.html': readFileSync(path.join(ROOT, 'portfolio', 'procurement.html'), 'utf8'),
  'portfolio/buy.html': readFileSync(path.join(ROOT, 'portfolio', 'buy.html'), 'utf8'),
};

const failures = [];
function check(ok, message) {
  process.stdout.write(`${ok ? '✓' : '✗'} ${message}\n`);
  if (!ok) failures.push(message);
}

for (const tier of pricing.tiers) {
  const impliedUsd = tier.thb / pricing.usdPerThb;
  const drift = Math.abs(impliedUsd - tier.usd) / tier.usd;
  check(drift < 0.08, `${tier.name}: ฿${thb(tier.thb)} เทียบ $${tier.usd} คลาดเคลื่อน ${(drift * 100).toFixed(1)}% (< 8%)`);
}

for (const tier of pricing.tiers) {
  const promo = promoPrice(tier.thb);
  const orderHtml = pages['portfolio/order.html'];
  check(orderHtml.includes(`data-thb="${tier.thb}"`), `order.html: data-thb ของ ${tier.name} = ${tier.thb}`);
  if (promoActive) {
    check(
      orderHtml.includes(`฿${thb(tier.thb)}`) && orderHtml.includes(`฿${thb(promo)}`),
      `order.html: แสดง ${tier.name} ฿${thb(tier.thb)}→฿${thb(promo)}`
    );
    check(
      pages['portfolio/procurement.html'].includes(thb(tier.thb)) &&
        pages['portfolio/procurement.html'].includes(thb(promo)),
      `procurement.html: แสดง ${tier.name} ${thb(tier.thb)} / ${thb(promo)}`
    );
  } else {
    check(
      orderHtml.includes(`฿${thb(tier.thb)}`) && !orderHtml.includes(`฿${thb(promo)}`),
      `order.html: แสดง ${tier.name} ราคาเต็ม ฿${thb(tier.thb)} ไม่มีราคาโปร ฿${thb(promo)} (โปรปิดแล้ว)`
    );
    check(
      pages['portfolio/procurement.html'].includes(thb(tier.thb)) &&
        !pages['portfolio/procurement.html'].includes(thb(promo)),
      `procurement.html: แสดง ${tier.name} ราคาเต็ม ${thb(tier.thb)} ไม่มีราคาโปร (โปรปิดแล้ว)`
    );
  }
}

check(
  promoActive
    ? pages['portfolio/order.html'].includes(pricing.promo.code)
    : !pages['portfolio/order.html'].includes('ใช้โค้ด'),
  promoActive
    ? `order.html: มีโค้ด ${pricing.promo.code}`
    : `order.html: ไม่มีโค้ด ${pricing.promo.code} (โปรปิดแล้ว)`
);
check(
  pages['portfolio/procurement.html'].includes(String(pricing.renewal.thb).replace(/\B(?=(\d{3})+(?!\d))/g, ',')),
  `procurement.html: ราคาต่ออายุ ฿${thb(pricing.renewal.thb)}`
);
check(pages['portfolio/order.html'].includes('4440626505'), 'order.html: มีเลขบัญชี 4440626505');

/* order.html ต้องมี QR ตรงแพ็กเกจที่เลือก (ยอดใน QR = ราคาเต็ม) — สแกนแล้วโอนยอดเดียวกับหน้าเว็บ */
for (const tier of pricing.tiers) {
  check(
    pages['portfolio/order.html'].includes(`qr/${tier.id}.svg`),
    `order.html: มี QR พร้อมเพย์ของ ${tier.name} (qr/${tier.id}.svg)`
  );
}
check(pages['portfolio/procurement.html'].includes('4440626505'), 'procurement.html: มีเลขบัญชี 4440626505');
check(pages['portfolio/buy.html'].includes('4440626505'), 'buy.html: มีเลขบัญชี 4440626505');

// ไม่มีเลขบัญชีอื่นนอกจาก 4440626505 บนหน้าขาย
for (const [name, html] of Object.entries(pages)) {
  const numbers = html.match(/\b\d{10}\b/g) ?? [];
  const foreign = numbers.filter((n) => n !== '4440626505');
  check(foreign.length === 0, `${name}: ไม่มีเลข 10 หลักอื่น (พบ ${foreign.join(', ') || 'ไม่มี'})`);
}

/* ── โปร EARLY20: หน้าเว็บต้องผูกกับ pricing.json ไม่ใช่แก้มือหลายหน้า ──
   order.html/buy.html มีจุดเสียบ (data-promo-note) + โหลด promo.js ซึ่งอ่าน promo.gumroadUrl
   ถ้า URL ยังเป็น null (ยังไม่สร้างโค้ดในหลังร้าน) หน้าเว็บต้องคงข้อความ "โอนอย่างเดียว" */
const promo = pricing.promo ?? {};
const promoJs = readFileSync(path.join(ROOT, 'portfolio', 'promo.js'), 'utf8');
const GUMROAD_PRODUCT = 'https://oweenhoper.gumroad.com/l/sovereign-os';
const gumroadNull = promo.gumroadUrl === null;

check(gumroadNull || typeof promo.gumroadUrl === 'string', 'promo.gumroadUrl เป็น null (ยังไม่มีโค้ด) หรือ URL เต็ม');

for (const name of ['portfolio/order.html', 'portfolio/buy.html']) {
  check(pages[name].includes('data-promo-note'), `${name}: มีจุดเสียบข้อความโปร (data-promo-note)`);
  check(pages[name].includes('src="promo.js"'), `${name}: โหลด promo.js`);
  check(!pages[name].includes(`${GUMROAD_PRODUCT}/${promo.code}`), `${name}: ไม่ hardcode ลิงก์โค้ด (ต้องมาจาก pricing.json)`);
}
check(promoJs.includes("fetch('pricing.json'"), 'promo.js: อ่าน pricing.json เป็นแหล่งความจริง');
check(promoJs.includes('data-promo-note'), 'promo.js: เขียนโน้ตโปรลงจุดเสียบ');
check(/^\d{4}-\d{2}-\d{2}$/.test(String(promo.expires)) && !Number.isNaN(Date.parse(promo.expires)),
  `promo.expires เป็นวันที่จริงรูปแบบ YYYY-MM-DD (${promo.expires})`);

if (gumroadNull) {
  check(promo.channel === 'bank-transfer', 'promo.channel = bank-transfer ขณะที่ยังไม่มีโค้ด Gumroad');
} else {
  check(promo.gumroadUrl === `${GUMROAD_PRODUCT}/${promo.code}`, `promo.gumroadUrl ชี้สินค้า+โค้ดเดียวกัน (${GUMROAD_PRODUCT}/${promo.code})`);
  check(/gumroad/.test(String(promo.channel)), 'promo.channel ระบุ gumroad แล้วเมื่อมีโค้ด');
  check(Number.isInteger(promo.percent) && promo.percent > 0 && promo.percent < 100, `promo.percent = ${promo.percent}% (ต้องเป็นจำนวนเต็ม 1–99)`);
}

/* ── ราคาบน buy.html: ตัวเลขที่ลูกค้าเห็นต้องมาจาก pricing.json ──
   buy.html เก็บค่า fallback ไว้ในช่อง [data-price] เพื่อให้ crawler/no-JS อ่านได้
   promo.js เขียนทับจาก JSON ตอนโหลด ⇒ ค่า fallback ที่ไม่ตรง JSON = ราคาที่คนไม่เปิด JS เห็นผิด
   ขั้นปัดราคาบาทมาจาก display.approxThbRoundTo ที่เดียว (ห้าม hardcode ใน HTML/promo.js) */
const buyHtml = pages['portfolio/buy.html'];
const approxStep = roundTo(pricing);
const bahtFmt = baht;

check(Number.isInteger(approxStep) && approxStep > 0,
  `pricing.json: display.approxThbRoundTo = ${pricing.display?.approxThbRoundTo} (ขั้นปัดราคาบาทโดยประมาณ)`);

/* ── สูตรราคาต้องอยู่ที่ price-format.js ที่เดียว ──
   promo.js (หน้าเว็บ) และไฟล์นี้ (ด่านตรวจ) เรียกทั้งคู่ ⇒ แก้สูตรที่เดียวไม่มีทางเพี้ยนจากกัน
   กันการถอยกลับ: ถ้าใครเผลอประกาศ usdPrice/approxThb/baht ซ้ำในไฟล์ใดไฟล์หนึ่ง ให้ pricing:check ล้มทันที */
const priceFormatJs = readFileSync(path.join(ROOT, 'portfolio', 'price-format.js'), 'utf8');
const selfSrc = readFileSync(fileURLToPath(import.meta.url), 'utf8');
for (const fn of ['usdPrice', 'baht', 'approxThb', 'promoThb', 'priceTexts']) {
  check(new RegExp(`function ${fn}\\b`).test(priceFormatJs), `price-format.js: มีสูตร ${fn}()`);
}
/* สูตรยอดโอนหลังหัก promo ต้องไม่ถูกเขียนซ้ำในเครื่องมือใด — ต้องเรียก promoThb() จาก price-format.js */
for (const rel of ['tools/order/pricing-check.mjs', 'tools/order/fulfill.mjs', 'tools/order/sale-page-guard.mjs']) {
  const src = readFileSync(path.join(ROOT, rel), 'utf8');
  check(!/100\s*-\s*(?:pricing\.promo|promoPct|percent|promoPercent)/.test(src) && !/\/\s*10\s*\)\s*\*\s*10/.test(src),
    `${rel}: ไม่คำนวณยอด promo เอง (เรียก promoThb() จาก price-format.js)`);
}
check(promoJs.includes('SovereignPriceFormat'), 'promo.js: ใช้ price-format.js (ไม่ประกาศสูตรราคาเอง)');
check(selfSrc.includes('portfolio/price-format.js'), 'pricing-check.mjs: import price-format.js (สูตรราคาจุดเดียว)');
for (const fn of ['usdPrice', 'approxThb', 'baht']) {
  check(!new RegExp(`function ${fn}\\b`).test(promoJs), `promo.js: ไม่ประกาศ ${fn}() ซ้ำ (ต้องใช้ price-format.js)`);
  check(!new RegExp(`function ${fn}\\b`).test(selfSrc), `pricing-check.mjs: ไม่ประกาศ ${fn}() ซ้ำ (ต้อง import price-format.js)`);
}
for (const name of ['portfolio/buy.html', 'portfolio/order.html']) {
  const html = pages[name];
  const iShared = html.indexOf('src="price-format.js"');
  const iPromo = html.indexOf('src="promo.js"');
  check(iShared !== -1 && iPromo !== -1 && iShared < iPromo,
    `${name}: โหลด price-format.js ก่อน promo.js (defer รันตามลำดับ)`);
}
/* ค่า fallback ใน HTML ต้องตรงกับ priceTexts() ตัวเดียวกับที่ promo.js ใช้เขียนทับ */
for (const [key, text] of Object.entries(priceTexts(pricing))) {
  check(buyHtml.includes(`data-price="${key}">${text}<`), `buy.html: ช่อง ${key} = ${text}`);
}

for (const tier of pricing.tiers) {
  check(buyHtml.includes(`data-price="thb:${tier.id}">${bahtFmt(approxThb(tier.thb, approxStep))}<`),
    `buy.html: ช่องราคาบาทโดยประมาณ ${tier.name} = ${bahtFmt(approxThb(tier.thb, approxStep))} (ปัดขั้น ${approxStep})`);
}

/* head (meta/JSON-LD) ต้องอยู่ใน HTML ดิบเพราะ scraper ไม่รัน JS → ใช้ pricing:check บังคับให้ตรง JSON */
const head = buyHtml.split('</head>')[0];
const tierDots = pricing.tiers.map((t) => `${t.name} ${usdPrice(t.usd)}`).join(' · ');
const tierCommas = pricing.tiers.map((t) => `${t.name} ${usdPrice(t.usd)}`).join(', ');
check(head.includes(`content="ซื้อ Sovereign OS — ${tierDots}"`), `buy.html head: og/twitter title มีราคา ${tierDots}`);
check(head.includes(tierCommas), `buy.html head: meta description มีราคา ${tierCommas}`);

/* head ทั้งก้อนต้องเป็น “ผลลัพธ์” ของ npm run pricing:head ตัวเดียวกัน (ไม่ใช่แค่มีตัวเลขถูก)
   ⇒ ใครแก้ meta/JSON-LD มือ หรือเปลี่ยนราคาแล้วลืมรันตัวสร้าง ให้ pricing:check ล้มทันที */
check(renderHead(buyHtml, pricing) === buyHtml,
  'buy.html head: ตรงกับผลของ `npm run pricing:head` ทั้งก้อน (ถ้าไม่ตรง รันคำสั่งนี้แล้ว commit)');

const ldJson = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(buyHtml);
let ld = null;
try { ld = ldJson ? JSON.parse(ldJson[1]) : null; } catch { ld = null; }
const offers = Array.isArray(ld?.offers) ? ld.offers : [];
check(offers.length === pricing.tiers.length,
  `buy.html JSON-LD: มี offers ครบ ${pricing.tiers.length} แพ็กเกจ (พบ ${offers.length})`);
for (const tier of pricing.tiers) {
  const offer = offers.find((o) => o?.name === tier.name);
  check(Boolean(offer) && Number(offer.price) === Number(tier.usd) && offer.priceCurrency === 'USD',
    `buy.html JSON-LD: ${tier.name} = $${tier.usd} USD`);
}

/* กันการเพิ่มตัวเลขใหม่แบบฝังมือ: หลังลบราคาในช่องออกแล้ว body ต้องไม่เหลือราคา */
const body = buyHtml.split('</head>')[1] ?? '';
const bodyNoSlots = body.replace(/data-price="[^"]*">[^<]*</g, 'data-price=""><');
const pricePattern = (usd) => new RegExp(`\\$${String(usd).replace('.', '\\.')}(?!\\d)`);
for (const tier of pricing.tiers) {
  check(!pricePattern(tier.usd).test(bodyNoSlots),
    `buy.html: ไม่มีราคา ${usdPrice(tier.usd)} ฝังนอกช่อง data-price`);
}
check(!pricePattern(pricing.renewal.usd).test(bodyNoSlots),
  `buy.html: ไม่มีราคาต่ออายุ ${usdPrice(pricing.renewal.usd)} ฝังนอกช่อง data-price`);
check(!/≈\s*[\d,]+\s*บาท/.test(bodyNoSlots),
  'buy.html: ราคาบาทโดยประมาณทุกจุดอยู่ในช่อง data-price="thb:…" (ไม่พิมพ์มือ)');


/* ── หน้าจ่ายตรง (pay.html / pay-en.html): ตัวเลือกแพ็กเกจ + QR ต้องตรง pricing.json ──
   หน้าคู่นี้ใช้สคริปต์กลาง pay-tier-qr.js เปลี่ยนรูป/ยอดตามแพ็กเกจ — ราคาสำรองบนปุ่ม (data-thb)
   ต้องตรง JSON เพราะเป็นค่าที่ผู้ใช้เห็นเมื่อโหลด pricing.json ไม่ได้ */
const payQrScript = readFileSync(path.join(ROOT, 'portfolio', 'pay-tier-qr.js'), 'utf8');
for (const name of ['portfolio/pay.html', 'portfolio/pay-en.html']) {
  const page = readFileSync(path.join(ROOT, name), 'utf8');
  check(page.includes('src="pay-tier-qr.js"'), `${name}: โหลด pay-tier-qr.js`);
  for (const hook of ['data-pay-usd', 'data-pay-thb', 'data-pay-tier', 'data-pay-detail']) {
    check(page.includes(hook), `${name}: การ์ดยอดโอนมีจุดเขียน ${hook}`);
  }
  for (const tier of pricing.tiers) {
    check(
      page.includes(`value="${tier.id}" data-tier data-thb="${tier.thb}"`),
      `${name}: ปุ่ม ${tier.name} ราคาสำรอง ${tier.thb} บาท ตรง pricing.json`
    );
    check(
      page.includes(`value="${tier.id}" data-tier data-thb="${tier.thb}" data-usd="${tier.usd}" data-machines="${tier.machines}" data-perpetual="${tier.perpetual}"`),
      `${name}: ปุ่ม ${tier.name} ราคาสำรอง usd/machines/perpetual ตรง pricing.json`
    );
    check(payQrScript.includes(`qr/${tier.id}.svg`), `pay-tier-qr.js: มี QR ของ ${tier.name} (qr/${tier.id}.svg)`);
  }
  /* ค่าเริ่มต้นบนการ์ดยอดโอน (ก่อน fetch pricing.json เสร็จ) ต้องเป็นแพ็กเกจแรก = Home */
  const first = pricing.tiers[0];
  check(page.includes(`data-pay-usd>${usdPrice(first.usd)}<`), `${name}: การ์ดยอดโอนค่าเริ่มต้น = ${usdPrice(first.usd)}`);
  check(page.includes(`data-pay-thb>฿${thb(first.thb)}<`), `${name}: การ์ดยอดโอนค่าเริ่มต้น = ฿${thb(first.thb)}`);
  check(page.includes(`data-pay-tier>${first.name}<`), `${name}: การ์ดยอดโอนค่าเริ่มต้นระบุแพ็กเกจ ${first.name}`);
  /* รายการที่ลูกค้าต้องส่งหลังโอน — เครื่องมือ (order/fulfill.mjs) ใช้: ref/tier/amount/name/email/slip (+เวลาโอน)
     ขาดอย่างใดอย่างหนึ่ง = จับคู่สลิป/ออกใบช้าหรือผิดคน (::C2-PAY-006) */
  const needAfterTransfer = name.endsWith('pay-en.html')
    ? ['order reference', 'in the transfer note', 'Attach the slip', 'tier', 'amount sent', 'name to print on the license', 'email for the files', 'transfer time', 'machine id']
    : ['เลขที่คำสั่งซื้อ', 'ใส่ในหมายเหตุ', 'แนบสลิป', 'แพ็กเกจ', 'ยอดที่โอน', 'ชื่อที่จะพิมพ์บนไลเซนส์', 'อีเมลรับไฟล์', 'เวลาโอน', 'machine id'];
  for (const w of needAfterTransfer) {
    check(page.includes(w), `${name}: บอกของที่ต้องส่งหลังโอน "${w}"` );
  }
  check(page.includes('oweenhoper@gmail.com'), `${name}: บอกอีเมลรับสลิป`);
  check(page.includes('order.html'), `${name}: ชี้ไปหน้า order.html เพื่อรับเลขที่คำสั่งซื้อ`);
  /* C2-PAY-007/008: ลิงก์ ?tier=, อีเมลส่งสลิปเขียนเอง, ปุ่มคัดลอก — ต้องครบและตามแพ็กเกจ */
  check(payQrScript.includes('tierFromUrl'), 'pay-tier-qr.js: อ่าน ?tier= จากลิงก์');
  check(payQrScript.includes('data-slip-mail'), 'pay-tier-qr.js: เขียนอีเมลส่งสลิปให้ลูกค้า');
  check(page.includes('data-copy="4440626505"'), `${name}: ปุ่มคัดลอกเลขบัญชี`);
  check(page.includes('data-copy-amount'), `${name}: ปุ่มคัดลอกยอดโอน`);
  check(page.includes('data-slip-mail'), `${name}: ลิงก์ส่งสลิปแบบเขียนให้`);
  check(!page.includes('subject='), `${name}: ไม่มี mailto แบบเก่าที่ต้องพิมพ์เอง`);
}

/* ── QR ที่ commit ไว้ (ถ้ามี): ยอดใน payload ต้องตรง pricing.json ──
   ที่มา: C2-PAY-001 — QR ที่ยอดไม่ตรงราคา = ลูกค้าโอนผิดยอด แล้ว order:fulfill ตรวจไม่ผ่าน
   ไม่มีไฟล์ = ไม่แดง แต่ต้องรายงานชัด (ห้ามด่านเงียบหาย) · ทดสอบด้วย --qr-dir <dir> ได้ */
const qrDirArg = process.argv.indexOf('--qr-dir');
const qrDir = qrDirArg !== -1 && process.argv[qrDirArg + 1] && !process.argv[qrDirArg + 1].startsWith('--')
  ? path.resolve(ROOT, process.argv[qrDirArg + 1])
  : path.join(ROOT, 'portfolio', 'qr');

/** อ่าน tag ของ EMVCo: id(2) + len(2) + value — คืน null เมื่อโครงสร้างเพี้ยน */
function readTag(payload, id) {
  let i = 0;
  while (i + 4 <= payload.length) {
    const tagId = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    if (!Number.isFinite(len) || len < 0) return null;
    if (tagId === id) return payload.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return null;
}

let qrFiles = [];
try {
  qrFiles = readdirSync(qrDir).filter((f) => f.endsWith('.json')).sort();
} catch { qrFiles = []; }

if (qrFiles.length === 0) {
  // ไม่มีไฟล์ = ไม่แดง แต่ต้องรายงานชัด (ห้ามด่านเงียบหาย)
  console.log('ℹ ยังไม่มี QR ที่ commit (' + path.relative(ROOT, qrDir).split(path.sep).join('/') + '/*.json) — ข้ามด่านราคา QR (ให้เบอร์พร้อมเพย์กับเจ้าของก่อน)');
} else {
  for (const file of qrFiles) {
    const label = 'QR ' + file;
    let data;
    try {
      data = JSON.parse(readFileSync(path.join(qrDir, file), 'utf8'));
    } catch (e) {
      check(false, label + ': อ่าน JSON ไม่ได้ (' + e.message + ')');
      continue;
    }
    const tier = pricing.tiers.find((t) => t.id === data.tier);
    if (!tier) {
      check(false, label + ': ไม่ระบุ tier ที่มีใน pricing.json (tier=' + JSON.stringify(data.tier) + ') — เทียบราคาไม่ได้');
      continue;
    }
    const amount = readTag(String(data.payload || ''), '54');
    if (amount === null || !Number.isFinite(Number(amount))) {
      check(false, label + ': decode ยอด (tag 54) ไม่ได้ — สร้างใหม่ด้วย tools/payments/promptpay-qr.mjs');
      continue;
    }
    check(Number(amount) === Number(tier.thb), label + ': ยอดใน QR ' + amount + ' บาท ต้องเท่าราคา ' + tier.name + ' ' + tier.thb + ' บาท (เจอ ' + amount + ' / ควรเป็น ' + tier.thb + ')');
  }
}

if (failures.length > 0) {
  process.stderr.write(`\n✗ pricing:check ไม่ผ่าน ${failures.length} ข้อ\n`);
  process.exit(1);
}
process.stdout.write('\n✓ pricing:check ผ่าน — ราคาบนเว็บตรงกับ pricing.json\n');
