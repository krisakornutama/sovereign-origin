// tools/graphics/proof-cleanup.mjs — ล้างบัญชีทดสอบ proofapp_* ของด่านพิสูจน์กราฟิก (GRAPHICS-HELPERS-001)
// ไฟล์นี้ track ใน git (เดิมชื่อ .freebuff/v6-cleanup.mjs ในโฟลเดอร์ gitignore)
// ลบผู้ใช้ proofapp_* ทั้งหมดใน DB + ไฟล์เซสชัน/ไฟล์ token ที่รันจริงสร้างไว้ (.gitignore กัน commit อยู่แล้ว)
import { PrismaClient } from '../../sovereign-os/core-api/node_modules/@prisma/client/index.js';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const prisma = new PrismaClient();
try {
  const targets = await prisma.user.findMany({ where: { username: { startsWith: 'proofapp_' } }, select: { id: true, username: true } });
  for (const t of targets) { await prisma.user.delete({ where: { id: t.id } }); console.log('deleted:', t.username); }
  console.log('proofapp left:', await prisma.user.count({ where: { username: { startsWith: 'proofapp_' } } }));
} finally { await prisma.$disconnect(); }
for (const rel of [
  path.join(ROOT, '.freebuff', 'proof-session.json'),
  path.join(ROOT, 'sovereign-os', 'core-api', 'proof-app-origin.json'),
]) {
  try { fs.rmSync(rel, { force: true }); console.log('removed:', path.basename(rel)); } catch { /* ไม่มีไฟล์ก็ไม่เป็นไร */ }
}
