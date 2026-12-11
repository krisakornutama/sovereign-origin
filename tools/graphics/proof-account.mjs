// tools/graphics/proof-account.mjs — บัญชีทดสอบชั่วคราวของด่านพิสูจน์กราฟิก (GRAPHICS-HELPERS-001)
// สร้างผู้ใช้ proofapp_* + เขียนไฟล์เซสชันให้ tools/graphics/proof.mjs
// ไฟล์นี้ track ใน git (เดิมอยู่ใน .freebuff/ ซึ่ง gitignore อยู่ ทำให้ clone ใหม่รันด่านไม่ได้)
// ห้าม commit ไฟล์เซสชัน (.freebuff/proof-session.json) — มีรหัสผ่านบัญชีทดสอบ อยู่ใน .gitignore แล้ว
// ล้างด้วย tools/graphics/proof-cleanup.mjs (ลบ proofapp_* ทั้งหมด + ไฟล์ token/เซสชัน)
import { PrismaClient } from '../../sovereign-os/core-api/node_modules/@prisma/client/index.js';
import bcrypt from '../../sovereign-os/core-api/node_modules/bcryptjs/index.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const username = 'proofapp_' + crypto.randomBytes(3).toString('hex');
const password = crypto.randomBytes(12).toString('hex') + 'Aa1!';
const prisma = new PrismaClient();
try {
  const hash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: { username, password_hash: hash, role: 'SUPERADMIN', must_change_password: false },
  });
  const sessionFile = path.join(ROOT, '.freebuff', 'proof-session.json');
  fs.mkdirSync(path.dirname(sessionFile), { recursive: true });
  fs.writeFileSync(
    sessionFile,
    JSON.stringify({ username, password, apiUrl: process.env.PROOF_API_URL || 'http://localhost:3001' }, null, 2),
  );
  console.log('created:', username, 'id-ok:', !!user.id);
} finally {
  await prisma.$disconnect();
}
