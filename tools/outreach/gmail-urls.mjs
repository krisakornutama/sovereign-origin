#!/usr/bin/env node
/* gmail-urls — สร้างลิงก์ Gmail compose ที่กรอก To/Subject/Body ให้แล้ว (สำหรับส่งมือผ่านเบราว์เซอร์)
   ที่มา: SEAL-021 — ไม่มี SMTP app password แต่มี Gmail session ในเบราว์เซอร์
   ใช้: node tools/outreach/gmail-urls.mjs [--from=1] [--count=5]
   เขียนไฟล์ outbox/gmail-NN.url (ที่อยู่ไฟล์ถูก gitignore อยู่แล้ว) แล้วพิมพ์รายชื่อออกมา
   หมายเหตุ: ลิงก์ยาว ~7-8 KB — วางในเบราว์เซอร์ได้ แต่ถ้าโดนตัดให้ใช้วิธีคัดลอกเนื้อหาจาก outbox/NN-*.eml แทน */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'marketing/outreach-20-emails.json'), 'utf8'));
const arg = (name, dflt) => {
  const hit = process.argv.slice(2).find((a) => a.startsWith(`--${name}=`));
  return hit ? Number(hit.split('=')[1]) : dflt;
};
const from = arg('from', 1);
const count = arg('count', 5);
const outDir = path.join(ROOT, 'outbox');
fs.mkdirSync(outDir, { recursive: true });

const picked = data.emails.slice(from - 1, from - 1 + count);
picked.forEach((e, i) => {
  const n = String(from + i).padStart(2, '0');
  const url =
    'https://mail.google.com/mail/?view=cm&fs=1&tf=1' +
    `&to=${encodeURIComponent(e.to)}` +
    `&su=${encodeURIComponent(e.subject)}` +
    `&body=${encodeURIComponent(e.body)}`;
  const file = path.join(outDir, `gmail-${n}.url`);
  fs.writeFileSync(file, url, 'utf8');
  console.log(`${n}\t${e.to}\t${e.subject}\t${url.length} bytes\t${path.relative(ROOT, file)}`);
});
console.log(`\nสร้างแล้ว ${picked.length}/${data.emails.length}`);
