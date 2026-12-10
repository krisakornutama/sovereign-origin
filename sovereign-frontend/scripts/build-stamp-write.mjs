// build-stamp-write — เขียน out/build-stamp.json บอกว่าแพ็กนี้ build จาก commit ไหน
// เรียกจาก scripts/build-static.mjs หลัง `next build` สำเร็จเท่านั้น (build พัง = ไม่เขียนตรา)
// electron-builder คัดลอกโฟลเดอร์ out/ เป็น extraResources → ตราไปอยู่ resources/out/build-stamp.json
// ในตัวแพ็ก ด่านกราฟิก tools/graphics/run-proof.mjs อ่านตรานี้เทียบกับ HEAD ก่อนวัดจริง
//
// dirty = working tree มีไฟล์ค้างแก้ (ไม่นับ next-env.d.ts ที่ next build เขียนทับเองทุกครั้ง
// และ out/ ซึ่ง gitignore อยู่แล้ว) — dirty=true แปลว่าแพ็กอาจมีของที่ไม่ได้ commit ปนอยู่
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const FRONT = path.resolve(import.meta.dirname, '..');
const ROOT = path.resolve(FRONT, '..');

function git(args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} พัง: ${String(r.stderr || '').trim()}`);
  return String(r.stdout || '').trim();
}

const commit = git(['rev-parse', 'HEAD']);
const porcelain = git(['status', '--porcelain']);
const dirty = porcelain
  .split('\n')
  .filter(Boolean)
  .map((line) => line.slice(3).trim().replace(/\\/g, '/'))
  .filter((p) => !p.endsWith('next-env.d.ts'))
  .length > 0;

const stamp = { commit, dirty, builtAt: new Date().toISOString(), source: 'build-static' };
const outFile = path.join(FRONT, 'out', 'build-stamp.json');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(stamp, null, 2) + '\n');
console.log(`[build-stamp] ${path.relative(ROOT, outFile)} commit=${commit.slice(0, 7)} dirty=${dirty}`);
