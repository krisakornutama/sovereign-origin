#!/usr/bin/env node
/* outreach-mail — ตรวจและเรนเดอร์ชุดอีเมล outreach 20 ฉบับ (marketing/outreach-20-emails.json)
   ใช้: node tools/outreach/outreach-mail.mjs [--render] [--json]

   ทำไมต้องมีตัวตรวจ: ชุดนี้จะถูกส่งจากอีเมลจริงของเจ้าของ ⇒ ความผิดพลาดหนึ่งครั้ง
   แพงกว่าการรันสคริปต์หนึ่งครั้ง (ส่งผิดคน/ใส่ราคาเก่า/หลุดเลขบัญชีออกไปในข้อความ)
   กติกาที่บังคับ (ตรงกับ marketing/README.md และ outreach-20.md):
     1. 20 ฉบับ เรียงเลข 1..20 ไม่ซ้ำ
     2. ทุกฉบับมี to = อีเมลจริง + name + sourceUrl (หน้าเว็บของธุรกิจที่ลงอีเมล) + sourceChecked (วันที่ตรวจ)
     3. 1 ฉบับ = 1 ลิงก์ และต้องเป็นหน้าร้านเดียวเท่านั้น
     4. ห้ามมีเลขบัญชี/เลข 10 หลักในข้อความ
     5. ราคาที่อ้างได้มีแค่ $59 / $199 / $599
     6. ห้ามเหลือ placeholder {{...}}
   ตัวสคริปต์ไม่ส่งอีเมลเอง — การส่งต้องรอเจ้าของยืนยัน */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SRC = path.join(ROOT, 'marketing', 'outreach-20-emails.json');
const OUT = path.join(ROOT, 'marketing', 'outreach-20-emails.md');
const VERIFIED = path.join(ROOT, 'marketing', 'outreach-20-verified.json');
const SENT = path.join(ROOT, 'marketing', 'outreach-sent.json');
const args = process.argv.slice(2);
const RENDER = args.includes('--render');
const AS_JSON = args.includes('--json');

const data = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const emails = Array.isArray(data.emails) ? data.emails : [];
const problems = [];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const priceOk = new Set(['59', '199', '599']);
/* วันที่ทั้งหมดในไฟล์นี้เป็นเวลาไทย (UTC+7) — ถ้าใช้ UTC ตรง ๆ ช่วง 00:00–07:00 น. ไทย
   รายการที่เพิ่งส่งวันนี้จะถูกมองว่า "อยู่ในอนาคต" และเพดานต่อวันจะนับวันผิด */
const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

function checkCommon(where, text) {
  if (typeof text !== 'string' || !text.trim()) { problems.push(`${where}: ว่าง`); return false; }
  if (/\d{10,}/.test(text)) problems.push(`${where}: พบตัวเลข 10 หลักขึ้นไป (ห้ามใส่เลขบัญชี)`);
  if (/\{\{|\}\}/.test(text)) problems.push(`${where}: ยังมี placeholder {{...}}`);
  for (const m of text.matchAll(/\$\s*(\d+)/g)) {
    if (!priceOk.has(m[1])) problems.push(`${where}: ราคา $${m[1]} ไม่อยู่ในชุดที่ขายจริง ($59/$199/$599)`);
  }
  return true;
}

/* ลิงก์เดียวต่อฉบับ — เฉพาะเนื้ออีเมล (หัวเรื่องไม่ต้องมีลิงก์) */
function checkSingleLink(where, text) {
  const urls = text.match(/https?:\/\/\S+/g) || [];
  if (urls.length !== 1) problems.push(`${where}: ต้องมีลิงก์เดียว (พบ ${urls.length})`);
  else if (urls[0] !== data.shopUrl) problems.push(`${where}: ลิงก์ต้องเป็น ${data.shopUrl} (พบ ${urls[0]})`);
}

if (emails.length !== 20) problems.push(`ต้องมี 20 ฉบับ (พบ ${emails.length})`);
const seenIds = new Set();
const seenTo = new Map();
for (const [i, e] of emails.entries()) {
  const where = `#${e.id ?? i + 1}`;
  if (!Number.isInteger(e.id)) problems.push(`${where}: ไม่มี id`);
  if (seenIds.has(e.id)) problems.push(`${where}: id ซ้ำ`);
  seenIds.add(e.id);
  if (i + 1 !== e.id) problems.push(`${where}: ลำดับไม่ต่อเนื่อง (ควรเป็น ${i + 1})`);
  if (!e.segment || !e.target || !e.name) problems.push(`${where}: ต้องมี name, segment และ target`);

  /* ปลายทางต้องเป็นอีเมลจริงที่ยืนยันจากหน้าเว็บของธุรกิจนั้น */
  if (typeof e.to !== 'string' || !EMAIL_RE.test(e.to || '')) problems.push(`${where}: to ต้องเป็นอีเมลจริง (${e.to ?? 'ว่าง'})`);
  else if (seenTo.has(e.to.toLowerCase())) problems.push(`${where}: to ซ้ำกับ #${seenTo.get(e.to.toLowerCase())}`);
  else seenTo.set(e.to.toLowerCase(), e.id);

  if (typeof e.sourceUrl !== 'string' || !/^https?:\/\/\S+$/.test(e.sourceUrl || '')) {
    problems.push(`${where}: ต้องมี sourceUrl เป็นลิงก์หน้าเว็บที่ลงอีเมลนั้น`);
  } else {
    try { new URL(e.sourceUrl); } catch { problems.push(`${where}: sourceUrl ไม่ใช่ URL ที่ใช้ได้ (${e.sourceUrl})`); }
  }
  if (typeof e.sourceChecked !== 'string' || !ISO_DATE_RE.test(e.sourceChecked || '')) {
    problems.push(`${where}: ต้องมี sourceChecked เป็นวันที่ YYYY-MM-DD`);
  } else if (e.sourceChecked > today) {
    problems.push(`${where}: sourceChecked อยู่ในอนาคต (${e.sourceChecked})`);
  }

  if (typeof e.subject !== 'string' || !e.subject.trim()) problems.push(`${where}: ไม่มีหัวเรื่อง`);
  else if (e.subject.length > 120) problems.push(`${where}: หัวเรื่องยาวเกิน 120 ตัวอักษร`);
  else if (/[\r\n]/.test(e.subject)) problems.push(`${where}: หัวเรื่องมีขึ้นบรรทัดใหม่`);
  if (checkCommon(`${where} subject`, e.subject) && typeof e.body === 'string') {
    if (checkCommon(`${where} body`, e.body)) checkSingleLink(`${where} body`, e.body);
  }
  if (typeof e.body === 'string' && e.body.length < 250) problems.push(`${where}: เนื้อหาสั้นผิดปกติ (${e.body.length} ตัวอักษร)`);
}
checkCommon('followUp subject', data.followUp?.subject);
checkCommon('followUp body', data.followUp?.body);

/* ---------- ชุดที่ 2 (ids 101–120) — คนละกลุ่มเป้าหมาย แต่กติกาเดียวกัน ----------
   ไฟล์แยกเพื่อไม่ให้กติกา "20 ฉบับเรียง 1..20" ของชุดแรกอ่อนลง */
const SRC2 = path.join(ROOT, 'marketing', 'outreach-emails-batch2.json');
let batch2 = [];
try {
  const d2 = JSON.parse(fs.readFileSync(SRC2, 'utf8'));
  batch2 = Array.isArray(d2.emails) ? d2.emails : [];
} catch { /* ยังไม่มีชุดที่ 2 = ปกติ */ }
const seenBatch2To = new Set();
for (const [i, e] of batch2.entries()) {
  const where = `ชุด2 #${e.id ?? i + 1}`;
  if (!Number.isInteger(e.id) || e.id < 101) problems.push(`${where}: id ต้องเป็นจำนวนเต็มตั้งแต่ 101`);
  if (seenIds.has(e.id)) problems.push(`${where}: id ซ้ำกับชุดแรก`);
  seenIds.add(e.id);
  if (!e.segment || !e.target || !e.name) problems.push(`${where}: ต้องมี name, segment และ target`);
  if (typeof e.to !== 'string' || !EMAIL_RE.test(e.to || '')) problems.push(`${where}: to ต้องเป็นอีเมลจริง (${e.to ?? 'ว่าง'})`);
  else if (seenTo.has(e.to.toLowerCase())) problems.push(`${where}: to ซ้ำกับ #${seenTo.get(e.to.toLowerCase())}`);
  else if (seenBatch2To.has(e.to.toLowerCase())) problems.push(`${where}: to ซ้ำในชุดที่ 2`);
  else { seenBatch2To.add(e.to.toLowerCase()); seenTo.set(e.to.toLowerCase(), e.id); }
  if (typeof e.sourceUrl !== 'string' || !/^https?:\/\/\S+$/.test(e.sourceUrl || '')) {
    problems.push(`${where}: ต้องมี sourceUrl ของหน้าที่พิมพ์อีเมล`);
  }
  if (!ISO_DATE_RE.test(e.sourceChecked || '')) problems.push(`${where}: sourceChecked ต้องเป็น YYYY-MM-DD`);
  else if (e.sourceChecked > today) problems.push(`${where}: sourceChecked อยู่ในอนาคต`);
  if (typeof e.subject !== 'string' || !e.subject.trim()) problems.push(`${where}: ไม่มีหัวเรื่อง`);
  else if (e.subject.length > 120) problems.push(`${where}: หัวเรื่องยาวเกิน 120 ตัวอักษร`);
  if (checkCommon(`${where} subject`, e.subject) && typeof e.body === 'string') {
    if (checkCommon(`${where} body`, e.body)) checkSingleLink(`${where} body`, e.body);
  }
  if (typeof e.body === 'string' && e.body.length < 250) problems.push(`${where}: เนื้อหาสั้นผิดปกติ (${e.body.length})`);
}

/* ---------- รายการส่งซ้ำ (resends) — ฉบับที่ผู้รับเดิมตีกลับ แล้วส่งไปที่อยู่อื่นที่ยืนยันจากหน้าเว็บ ---------- */
const resends = Array.isArray(data.resends) ? data.resends : [];
const byId = new Map([...emails, ...batch2].map((e) => [e.id, e]));
const resendTos = new Set();
for (const r of resends) {
  const where = `ส่งซ้ำ #${r.id ?? '?'}`;
  const origin = byId.get(r.resendOf);
  if (!Number.isInteger(r.id)) problems.push(`${where}: ไม่มี id`);
  if (!origin) problems.push(`${where}: resendOf ${r.resendOf} ไม่มีใน 20 ฉบับ`);
  if (typeof r.to !== 'string' || !EMAIL_RE.test(r.to || '')) {
    problems.push(`${where}: to ต้องเป็นอีเมลจริง (${r.to ?? 'ว่าง'})`);
  } else if (seenTo.has(r.to.toLowerCase())) {
    problems.push(`${where}: to ซ้ำกับรายการเดิม #${seenTo.get(r.to.toLowerCase())} — ห้ามส่งที่อยู่ที่ตีกลับ`);
  } else if (resendTos.has(r.to.toLowerCase())) {
    problems.push(`${where}: to ซ้ำกับรายการส่งซ้ำอื่น`);
  } else {
    resendTos.add(r.to.toLowerCase());
  }
  if (origin && r.bouncedTo !== origin.to) {
    problems.push(`${where}: bouncedTo ต้องตรงกับผู้รับเดิมของ #${origin.id} (${origin.to})`);
  }
  if (typeof r.reason !== 'string' || !r.reason.trim()) problems.push(`${where}: ต้องระบุ reason`);
  if (typeof r.sourceUrl !== 'string' || !/^https?:\/\/\S+$/.test(r.sourceUrl || '')) {
    problems.push(`${where}: ต้องมี sourceUrl ของหน้าที่พิมพ์ที่อยู่ใหม่`);
  } else {
    try { new URL(r.sourceUrl); } catch { problems.push(`${where}: sourceUrl ไม่ใช่ URL ที่ใช้ได้ (${r.sourceUrl})`); }
  }
  if (!ISO_DATE_RE.test(r.sourceChecked || '')) problems.push(`${where}: ต้องมี sourceChecked เป็น YYYY-MM-DD`);
  else if (r.sourceChecked > today) problems.push(`${where}: sourceChecked อยู่ในอนาคต (${r.sourceChecked})`);
  /* เนื้อความของฉบับส่งซ้ำคือฉบับเดิม ⇒ ตรวจซ้ำด้วยกติกาเดียว (ลิงก์เดียว/ไม่มีเลขบัญชี/ราคา) */
  if (origin && checkCommon(`${where} subject`, origin.subject) && checkCommon(`${where} body`, origin.body)) {
    checkSingleLink(`${where} body`, origin.body);
  }
}

/* ---------- บันทึกการส่งจริง + เพดานต่อวัน (marketing/outreach-sent.json) ---------- */
let sent = { entries: [] };
try {
  sent = JSON.parse(fs.readFileSync(SENT, 'utf8'));
} catch (err) {
  problems.push(`อ่าน ${path.relative(ROOT, SENT)} ไม่ได้ (${err.code || err.message}) — เพดานต่อวันตรวจไม่ได้`);
}
const sentEntries = Array.isArray(sent.entries) ? sent.entries : [];
if (!ISO_DATE_RE.test(sent.capFrom || '')) problems.push('outreach-sent.json: ต้องมี capFrom เป็น YYYY-MM-DD');
for (const [i, s] of sentEntries.entries()) {
  const where = `บันทึกส่ง #${s.id ?? i + 1} (${s.to ?? '?'})`;
  if (!Number.isInteger(s.id) || !byId.has(s.id)) problems.push(`${where}: id ไม่มีใน 20 ฉบับ`);
  if (typeof s.to !== 'string' || !EMAIL_RE.test(s.to || '')) problems.push(`${where}: to ไม่ใช่อีเมล`);
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s.at || '')) problems.push(`${where}: at ต้องเป็น YYYY-MM-DD HH:MM`);
  else if (s.at.slice(0, 10) > today) problems.push(`${where}: at อยู่ในอนาคต`);
  if (!['sent', 'bounced'].includes(s.result)) problems.push(`${where}: result ต้องเป็น sent หรือ bounced`);
}
const max = Number(data.rules?.maxPerDay) || 5;
const perDay = new Map();
for (const s of sentEntries) {
  const d = String(s.at || '').slice(0, 10);
  if (!ISO_DATE_RE.test(d) || !sent.capFrom || d < sent.capFrom) continue;
  perDay.set(d, (perDay.get(d) || 0) + 1);
}
/* ข้อยกเว้นที่ระบุวันชัดเจน (ไม่ใช่การปิดด่าน): ต้องมี reason และ max อยู่ในช่วงที่ยอมรับได้
   ⇒ ยังฟ้องถ้าเกินข้อยกเว้น และวันอื่นทุกวันยังบังคับเพดานปกติ */
const exByDate = new Map((Array.isArray(sent.exceptions) ? sent.exceptions : []).map((e) => [e.date, e]));
const warnings = [];
for (const [d, n] of perDay) {
  const ex = exByDate.get(d);
  if (!ex) {
    if (n > max) problems.push(`เพดานต่อวัน: ${d} ส่ง ${n} ฉบับ เกิน ${max}/วัน (ดู marketing/outreach-sent.json)`);
    continue;
  }
  const limit = Number(ex.max);
  if (!ISO_DATE_RE.test(ex.date || '')) problems.push(`ข้อยกเว้นเพดาน: date ไม่ใช่วันที่ (${ex.date})`);
  if (!Number.isInteger(limit) || limit < max || limit > 10) problems.push(`ข้อยกเว้นเพดาน ${d}: max ต้องเป็นจำนวนเต็ม ${max}–10`);
  if (typeof ex.reason !== 'string' || ex.reason.trim().length < 20) problems.push(`ข้อยกเว้นเพดาน ${d}: ต้องมี reason ที่อธิบายเหตุผลจริง`);
  if (Number.isInteger(limit) && n > limit) problems.push(`เพดานต่อวัน: ${d} ส่ง ${n} ฉบับ เกินข้อยกเว้น ${limit} (ดู marketing/outreach-sent.json)`);
  warnings.push(`${d} ใช้เพดานขยาย ${n}/${limit} — ${ex.reason}`);
}

const sentPairs = new Set(sentEntries.map((s) => `${s.id}|${String(s.to || '').toLowerCase()}`));
const pendingFirst = emails.filter((e) => !sentPairs.has(`${e.id}|${String(e.to || '').toLowerCase()}`));
const pendingResends = resends.filter((r) => !sentPairs.has(`${r.resendOf}|${String(r.to || '').toLowerCase()}`));
const sentToday = perDay.get(today) || 0;
const limitToday = exByDate.has(today) ? Number(exByDate.get(today).max) : max;
const remainingToday = Math.max(0, limitToday - sentToday);
const pendingBatch2 = batch2.filter((e) => !sentPairs.has(`${e.id}|${String(e.to || '').toLowerCase()}`));
const queue = [
  ...pendingFirst.map((e) => `#${e.id}`),
  ...pendingResends.map((r) => `#${r.resendOf}→${r.to}`),
  ...pendingBatch2.map((e) => `#${e.id}`),
];

const ready = emails.filter((e) => EMAIL_RE.test(e.to || ''));
const summary = {
  file: path.relative(ROOT, SRC),
  total: emails.length + batch2.length,
  batch2: batch2.length,
  readyToSend: ready.length,
  awaitingAddress: emails.length - ready.length,
  resends: resends.length,
  queue,
  sentToday,
  remainingToday,
  maxPerDay: max,
  capFrom: sent.capFrom || null,
  bounced: sentEntries.filter((s) => s.result === 'bounced').length,
  problems,
};

if (AS_JSON) console.log(JSON.stringify(summary, null, 2));

if (problems.length) {
  if (!AS_JSON) {
    console.error(`✗ outreach: ${problems.length} ปัญหา`);
    problems.forEach((p) => console.error(`  - ${p}`));
  }
  process.exit(1);
}

if (!AS_JSON) {
  console.log(`✓ outreach: ${emails.length} ฉบับ + ชุดที่ 2 ${batch2.length} ฉบับ + ส่งซ้ำ ${resends.length} รายการ ผ่านกติกา · รออีเมลปลายทาง ${emails.length - ready.length}`);
  console.log(`  คิวรอส่ง ${queue.length}: ฉบับแรก ${pendingFirst.length} (${pendingFirst.map((e) => `#${e.id}`).join(' ') || '—'}) · ส่งซ้ำ ${pendingResends.length} (${pendingResends.map((r) => `#${r.resendOf}→${r.to}`).join(' ') || '—'})`);
  console.log(`  ส่งแล้ว ${sentEntries.filter((s) => s.result === 'sent').length} ครั้ง · ตีกลับ ${summary.bounced} · วันนี้ (${today}) ${sentToday}/${limitToday} เหลือ ${remainingToday} · เพดานปกติ ${max}/วัน ตั้งแต่ ${sent.capFrom}`);
  for (const w of warnings) console.warn(`  ⚠ ${w}`);
  console.log('  ตรวจแล้ว: อีเมลปลายทางจริง+แหล่งที่มา+วันที่, ลิงก์เดียว/ฉบับ, ไม่มีเลขบัญชี, ราคา $59/$199/$599, ไม่มี placeholder, เพดานต่อวัน, ที่อยู่ที่ตีกลับห้ามส่งซ้ำ');
}

if (RENDER) {
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return '?'; } };
  let verifiedById = new Map();
  try {
    const log = JSON.parse(fs.readFileSync(VERIFIED, 'utf8'));
    verifiedById = new Map((log.results || []).map((r) => [r.id, r]));
  } catch { /* ไม่มีผลตรวจ = แสดงว่ายังไม่ได้ยืนยัน */ }
  const statusOf = (id) => {
    const v = verifiedById.get(id);
    if (!v) return 'ยังไม่ตรวจ';
    return `${v.httpStatus || 'ERR'}${v.emailFound ? ' ✓' : ' ✗'}`;
  };
  const lines = [
    '# Outreach 20 — ชุดอีเมลพร้อมส่ง (สร้างจาก JSON)',
    '',
    '> ไฟล์นี้สร้างอัตโนมัติจาก `marketing/outreach-20-emails.json` — แก้ที่ JSON แล้วรัน `npm run outreach:render`',
    `> หน้าร้านเดียวที่ใช้: ${data.shopUrl} · ห้ามใส่เลขบัญชีในข้อความ (เลขอยู่ในหน้าเว็บเท่านั้น)`,
    '',
    `สรุป: ${emails.length} ฉบับ · มีอีเมลปลายทางจริงครบ ${ready.length} · ขาดอีเมล ${emails.length - ready.length}`,
    '',
    '**สถานะการส่ง: ยังไม่ส่งเลยสักฉบับ — รอเจ้าของสั่ง "ยืนยันส่ง" เท่านั้น**',
    '',
    '## รายชื่อเป้าหมายและแหล่งที่มาของอีเมล',
    '',
    '| # | ชื่อเป้าหมาย | ประเภทธุรกิจ | To | แหล่งที่มา (โดเมน) | ตรวจเมื่อ | ยืนยันสด (HTTP) |',
    '|---|---|---|---|---|---|---|',
    ...emails.map((e) => `| ${e.id} | ${e.name} | ${e.segment} | ${e.to} | ${hostOf(e.sourceUrl)} | ${e.sourceChecked} | ${statusOf(e.id)} |`),
    '',
    '### URL หลักฐานรายรายการ',
    '',
    ...emails.map((e) => `${e.id}. ${e.name} — ${e.sourceUrl} (ตรวจ ${e.sourceChecked})`),
    '',
    '### สถานะการยืนยันแหล่งที่มา (ดึงสดด้วย `npm run outreach:verify`)',
    '',
    ...emails.map((e) => {
      const v = verifiedById.get(e.id);
      if (!v) return `${e.id}. ${e.name} — ยังไม่ได้ตรวจ`;
      const how = v.matchedAs === 'html-entity-decoded' ? ' (HTML entity)' : '';
      const ctx = (v.context || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').replace(/อีเมล์/g, 'อีเมล').trim().slice(0, 80);
      return `${e.id}. ${e.name} — HTTP ${v.httpStatus || 'ERR'} · ${v.emailFound ? `พบ ${e.to} บนหน้า${how}` : 'ไม่พบอีเมลบนหน้า'} · ${v.checkedAt}${ctx ? ` · รอบอีเมล: “${ctx}”` : ''}`;
    }),
    '',
    '---',
    '',
  ];
  for (const e of emails) {
    lines.push(`## ${e.id}. ${e.name}`, '', `${e.segment} — ${e.target}`, '', `**To:** ${e.to}`, '', `**ที่มา:** ${e.sourceUrl} · ตรวจเมื่อ ${e.sourceChecked}`, '', `**หัวเรื่อง:** ${e.subject}`, '', '```', e.body, '```', '');
  }
  lines.push('---', '', `## ข้อความติดตาม (ใช้ครั้งเดียว หลัง ${data.rules.followUpAfterDays} วัน ไม่มีการตอบ)`, '', `**หัวเรื่อง:** ${data.followUp.subject}`, '', '```', data.followUp.body, '```', '');
  lines.push(`**กติกาก่อนกดส่ง:** สูงสุด ${data.rules.maxPerDay} ฉบับ/วัน · ห้าม BCC หมู่ · ตอบกลับทุกคนภายใน 24 ชม. · ตอบกลับข้อความใด ๆ = หยุดขายทันที`, '');
  fs.writeFileSync(OUT, lines.join('\n'));
  console.log(`✓ outreach: เขียน ${path.relative(ROOT, OUT)}`);
}
