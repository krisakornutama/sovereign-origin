#!/usr/bin/env node
/* gmail-urls — สร้างลิงก์ Gmail compose ที่กรอก To/Subject/Body ให้แล้ว (สำหรับส่งมือผ่านเบราว์เซอร์)
   ที่มา: SEAL-021 — ไม่มี SMTP app password แต่มี Gmail session ในเบราว์เซอร์
   สคริปต์นี้ไม่ส่งอีเมลเอง — เขียนไฟล์ outbox/*.url ให้เปิดแล้วกด "ส่ง" เท่านั้น

   โหมดปกติ (ฉบับแรก 20 ฉบับ):
     node tools/outreach/gmail-urls.mjs [--from=1] [--count=5]
     node tools/outreach/gmail-urls.mjs --from=11 --count=1 --to=ccft.thai@gmail.com --name=gmail-11-ccft-thai
       # ส่งซ้ำอีเมลที่ตีกลับไปยังที่อยู่อื่นที่ยืนยันจากหน้าเว็บ (--to ใช้ได้กับ --count=1 เท่านั้น)

   โหมดติดตามครั้งเดียว (§3.3 — ข้อความมาจาก marketing/outreach-followup.json):
     node tools/outreach/gmail-urls.mjs --followup            # ทุกฉบับที่ครบกำหนดในไฟล์
     node tools/outreach/gmail-urls.mjs --followup --ids=10,12,14
     node tools/outreach/gmail-urls.mjs --followup --variant=b # ข้อความสั้น (โทร/LINE) → .txt
     node tools/outreach/gmail-urls.mjs --followup --due=2026-12-04 # เฉพาะชุดที่ครบกำหนดวันนั้น
     node tools/outreach/gmail-urls.mjs --followup --check     # md §3.3 ตรงกับ JSON ไหม

   หมายเหตุ: ลิงก์ยาว ~7-8 KB — วางในเบราว์เซอร์ได้ แต่ถ้าโดนตัดให้ใช้วิธีคัดลอกเนื้อหาจากไฟล์ที่สร้างแทน */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (name, dflt) => {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : dflt;
};
const argNum = (name, dflt) => Number(arg(name, dflt));
const has = (flag) => process.argv.slice(2).includes(`--${flag}`);
const outDir = path.join(ROOT, 'outbox');
fs.mkdirSync(outDir, { recursive: true });

/* ---------- โหมดติดตาม (§3.3) ---------- */
const FOLLOWUP_MD = path.join(ROOT, 'marketing', 'outreach-20.md');
const FOLLOWUP_JSON = path.join(ROOT, 'marketing', 'outreach-followup.json');

/* อ่านบล็อก ``` แรกที่อยู่หลัง marker ที่กำหนด — ใช้เทียบ md กับ JSON */
function blockAfter(md, marker) {
  const at = md.indexOf(marker);
  if (at === -1) return null;
  const open = md.indexOf('```', at);
  if (open === -1) return null;
  const from = md.indexOf('\n', open) + 1;
  const close = md.indexOf('```', from);
  if (close === -1) return null;
  return md.slice(from, close).trim();
}

/* กติกาเดียวกับอีเมลชุดแรก: ไม่มีเลขบัญชี, ลิงก์ไม่เกิน 1 เส้น, ไม่ว่าง */
function audit(text, label) {
  const problems = [];
  if (!text.trim()) problems.push('เนื้อความว่าง');
  if (/\d{10}/.test(text)) problems.push('พบตัวเลข 10 หลัก (ห้ามมีเลขบัญชีในข้อความ)');
  const links = text.match(/https?:\/\/\S+/g) || [];
  if (links.length > 1) problems.push(`มีลิงก์ ${links.length} เส้น (ต้องมีได้ไม่เกิน 1)`);
  if (problems.length) {
    console.error(`✗ ${label}: ${problems.join(' · ')}`);
    return false;
  }
  return true;
}

function renderFollowup(data, target, variant) {
  const template = variant === 'b' ? data.variantB : data.variantA;
  return template.replace('{{greeting}}', target.greeting || 'คุณ');
}

function runFollowup() {
  const data = JSON.parse(fs.readFileSync(FOLLOWUP_JSON, 'utf8'));

  if (has('check')) {
    const md = fs.readFileSync(FOLLOWUP_MD, 'utf8');
    const a = blockAfter(md, '**ก. อีเมล');
    const b = blockAfter(md, '**ข. ข้อความสั้น');
    const same = (x, y) => (x || '').replace(/\r/g, '').trim() === (y || '').replace(/\r/g, '').trim();
    const okA = same(a, data.variantA);
    const okB = same(b, data.variantB);
    if (okA && okB) {
      console.log(`✓ §3.3 ตรงกับ ${path.relative(ROOT, FOLLOWUP_JSON)} (ก. และ ข.)`);
      return 0;
    }
    if (!okA) console.error('✗ เนื้อความ ก. ใน §3.3 ไม่ตรงกับ variantA ใน outreach-followup.json');
    if (!okB) console.error('✗ เนื้อความ ข. ใน §3.3 ไม่ตรงกับ variantB ใน outreach-followup.json');
    return 1;
  }

  const variant = arg('variant', 'a');
  if (!['a', 'b'].includes(variant)) {
    console.error('✗ --variant รับได้แค่ a หรือ b');
    return 1;
  }
  const dueArg = arg('due', '');
  if (dueArg && !/^\d{4}-\d{2}-\d{2}$/.test(dueArg)) {
    console.error(`✗ --due ต้องเป็น YYYY-MM-DD: ${dueArg}`);
    return 1;
  }
  const idsArg = arg('ids', '');
  /* ไม่ระบุ --ids/--due = ชุดที่ครบกำหนดก่อน (data.dueDate) เท่านั้น ไม่เทรวมชุดที่ยังไม่ถึงกำหนด */
  const wanted = idsArg
    ? idsArg.split(',').map((s) => Number(s.trim())).filter(Boolean)
    : data.targets.filter((t) => t.due === (dueArg || data.dueDate)).map((t) => t.id);
  const picked = data.targets.filter((t) => wanted.includes(t.id) && (!dueArg || t.due === dueArg));
  const missing = wanted.filter((id) => !picked.some((t) => t.id === id));
  if (missing.length) {
    console.error(`✗ ไม่พบเป้าหมายใน outreach-followup.json: ${missing.join(', ')}`);
    return 1;
  }

  let bad = 0;
  for (const t of picked) {
    const n = String(t.id).padStart(2, '0');
    /* variant ในไฟล์ชนะ CLI: รายที่ไม่มีอีเมลที่ใช้ได้ (เช่น #13) ต้องเป็นข้อความสั้นเสมอ
       ไม่ให้เผลอสร้างลิงก์อีเมลไปหาที่อยู่ที่ตีกลับ */
    const v = t.variant === 'b' ? 'b' : variant;
    const body = renderFollowup(data, t, v);
    const label = `ติดตาม #${n} (${t.to || t.phone || 'ไม่มีช่องทางอีเมล'})`;
    if (!audit(data.subject, `${label} หัวเรื่อง`)) bad += 1;
    if (!audit(body, label)) bad += 1;

    const base = v === 'b' ? `gmail-followup-${n}-b` : `gmail-followup-${n}`;
    if (!t.to) {
      /* ไม่มีที่อยู่ ⇒ เก็บเฉพาะข้อความให้คัดลอกไปวางใน LINE/Messenger · ห้ามสร้างลิงก์อีเมล */
      fs.writeFileSync(path.join(outDir, `${base}.txt`), `${body}\n`, 'utf8');
      console.log(`${n}\tโทร/LINE ${t.phone || ''}\tครบกำหนด ${t.due}\tแบบ ข.\t${body.length} ตัวอักษร\toutbox/${base}.txt (ไม่มีลิงก์อีเมล)`);
      continue;
    }

    const url =
      'https://mail.google.com/mail/?view=cm&fs=1&tf=1' +
      `&to=${encodeURIComponent(t.to)}` +
      `&su=${encodeURIComponent(data.subject)}` +
      `&body=${encodeURIComponent(body)}`;
    if (v === 'b') {
      /* ข้อความสั้นใช้ทางโทร/LINE ไม่มีช่องหัวเรื่อง — เก็บเป็น .txt ให้คัดลอก และเก็บลิงก์ไว้เผื่อส่งอีเมล */
      fs.writeFileSync(path.join(outDir, `${base}.txt`), `${body}\n`, 'utf8');
    }
    fs.writeFileSync(path.join(outDir, `${base}.url`), url, 'utf8');
    console.log(`${n}\t${t.to}\tครบกำหนด ${t.due}\t${v === 'b' ? 'แบบ ข.' : 'แบบ ก.'}\t${url.length} bytes\toutbox/${base}.url`);
  }
  const dues = [...new Set(picked.map((t) => t.due))].sort().join(', ') || '—';
  console.log(`\nสร้างแล้ว ${picked.length} รายการติดตาม · ครบกำหนด ${dues} · ไม่ได้ส่งเอง`);
  return bad === 0 ? 0 : 1;
}

if (has('followup')) {
  process.exit(runFollowup());
}

/* ---------- โหมดปกติ: ชุดอีเมล (ค่าเริ่มต้น = 20 ฉบับแรก) ----------
   --file=marketing/outreach-emails-batch2.json ใช้กับชุดที่ 2 (id 101–120) */
const srcFile = arg('file', 'marketing/outreach-20-emails.json');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, srcFile), 'utf8'));
const from = argNum('from', 1);
const count = argNum('count', 5);
const tag = data.batch ? `b${data.batch}-` : '';
const toOverride = arg('to', '');
const nameOverride = arg('name', '');

if ((toOverride || nameOverride) && count !== 1) {
  console.error('✗ --to / --name ใช้ได้เฉพาะ --count=1 (หนึ่งที่อยู่ต่อหนึ่งไฟล์)');
  process.exit(1);
}
if (toOverride && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toOverride)) {
  console.error(`✗ --to ไม่ใช่อีเมลที่ถูกต้อง: ${toOverride}`);
  process.exit(1);
}
if (nameOverride && !/^[a-z0-9][a-z0-9._-]*$/i.test(nameOverride)) {
  console.error(`✗ --name ใช้ได้เฉพาะตัวอักษร/ตัวเลข/.-_ : ${nameOverride}`);
  process.exit(1);
}

const picked = data.emails.slice(from - 1, from - 1 + count);
let bad = 0;
picked.forEach((e, i) => {
  const n = String(data.batch ? e.id : from + i).padStart(2, '0');
  /* ถ้ามีรายการส่งซ้ำของฉบับนี้ใน outreach-20-emails.json ให้ใช้ที่อยู่ใหม่เป็นค่าเริ่มต้น
     (ที่อยู่เดิมตีกลับ ⇒ ไม่ควรกลับไปส่งซ้ำ) — --to= ยังใช้เขียนทับได้ */
  const resend = (data.resends || []).find((r) => r.resendOf === e.id);
  const to = toOverride || (resend && resend.to) || e.to;
  const label = `#${n} (${to})`;
  if (!audit(e.subject, `${label} หัวเรื่อง`)) bad += 1;
  if (!audit(e.body, label)) bad += 1;
  const url =
    'https://mail.google.com/mail/?view=cm&fs=1&tf=1' +
    `&to=${encodeURIComponent(to)}` +
    `&su=${encodeURIComponent(e.subject)}` +
    `&body=${encodeURIComponent(e.body)}`;
  const file = path.join(outDir, `${nameOverride || `gmail-${tag}${n}`}.url`);
  fs.writeFileSync(file, url, 'utf8');
  const links = (e.body.match(/https?:\/\/\S+/g) || []).length;
  const kind = toOverride ? ' (แทนที่)' : resend ? ' (ส่งซ้ำ)' : '';
  console.log(`${n}\t${to}${kind}\t${e.subject}\t${url.length} bytes\t${e.body.length} ตัวอักษร\t${links} ลิงก์\t${path.relative(ROOT, file)}`);
});
if (bad) {
  console.error(`\n✗ ตรวจไม่ผ่าน ${bad} จุด — อย่าเพิ่งส่ง`);
  process.exit(1);
}
console.log(`\nสร้างแล้ว ${picked.length}/${data.emails.length} · ตรวจผ่าน (ไม่มีเลข 10 หลัก, ลิงก์ ≤1 เส้น)`);
