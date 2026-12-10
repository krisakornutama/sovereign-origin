// build:static — Static export สำหรับ desktop shell (electron โหลด out/index.html ตรง)
// เดิม: next.config.js บังคับ output:'export' ตลอด → `next start` (production server) ใช้ไม่ได้เลย
// ตอนนี้: export เป็น opt-in ผ่าน SOVEREIGN_STATIC_EXPORT=1 (ดู next.config.js)
//   npm run build        → server build (ใช้กับ `next start`) → .next
//   npm run build:static → static export (ใช้กับ electron-builder) → out/
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const env = { ...process.env, SOVEREIGN_STATIC_EXPORT: '1' };
const r = spawnSync('npx', ['next', 'build'], { stdio: 'inherit', shell: true, env });
if ((r.status ?? 1) !== 0) process.exit(r.status ?? 1);

// GRAPHICS-PROOF-003: ประทับต้นทางหลัง build สำเร็จ — electron-builder คัด out/ เข้าแพ็กตาม
// (ทำงานเฉพาะเมื่ออยู่ใน git repo · นอก repo ข้ามเงียบ ๆ ไม่ทำให้ build พัง)
const stamp = spawnSync(process.execPath, [fileURLToPath(new URL('./build-stamp-write.mjs', import.meta.url))], {
  cwd: import.meta.dirname,
  stdio: 'inherit',
});
if (stamp.status !== 0) {
  console.error('[build-stamp] เขียนตราประทับไม่สำเร็จ — แพ็กนี้จะใช้ด่าน run-proof ไม่ได้');
  process.exit(stamp.status ?? 1);
}
process.exit(0);
