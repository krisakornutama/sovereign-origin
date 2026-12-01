// ─────────────────────────────────────────────────────────────
// build-desktop.mjs — ประกอบ desktop runtime + generate electron overlay จากซอร์ส
//
// ปัญหาเดิม: ไฟล์ electron (main.js/offline.html/preload.js) ถูก "ก๊อปมือ" ลง
//   dist-portable/resources/app/ — เวลาแก้ซอร์สแล้วลืม sync ก็ drift ทันที
//   (STATUS 2026-09-09: exe portable ฝัง asar เก่าในตัว จอดำ เพราะ overlay เดิม)
//
// ทำงาน:
//   1) copy electron runtime (win-unpacked) → dist-portable/   (default; --skip-runtime ข้าม)
//   2) generate overlay จากซอร์ส → dist-portable/resources/app/
//      (electron/ copy ตรง + package.json ปรับ: เติม "main": "electron/main.js" และตัด scripts —
//       ตัวเดียวที่ต่างจากซอร์สโดยดีไซน์)
//   2.6) copy tools/hidden-launch.cjs + tools/run-hidden.vbs → dist-portable/resources/tools/
//      (ตัวเปิด .bat แบบไม่มีหน้าต่าง — electron/main.js require จาก resources/tools/)
//   3) copy sidecar backend → dist-portable/resources/core-api/ (--skip-sidecar ข้าม)
//      (ถ้าไม่มี core-api/dist ให้ build ก่อน — sidecar ไม่มี dist = จอดำแบบเดิม)
//   4) ตรวจ sync ซอร์ส ↔ overlay + resources/tools ทุกไฟล์ ไม่ตรง = exit 1
//
// ใช้: node tools/build-desktop.mjs [--skip-runtime] [--skip-sidecar] [--out=<พาธ>]
//   --out=<พาธ> = เขียนผลลัพธ์ลงโฟลเดอร์นั้นแทน dist-portable (กันชนกับแอปที่กำลังรัน)
// ─────────────────────────────────────────────────────────────
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findShadowInstalls, EXE_NAME } from './find-shadow-installs.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FE = path.join(ROOT, 'sovereign-frontend');
const CORE_API = path.join(ROOT, 'sovereign-os', 'core-api');
const DIST = path.join(FE, 'dist-electron', 'win-unpacked');

// ── เขียนลงที่ไหน ──────────────────────────────────────────────────────────
// ค่าเดิม = dist-portable (ไม่เปลี่ยนพฤติกรรมเดิมเลย)
//
// --out=<พาธ> (หรือ SOVEREIGN_DESKTOP_OUT) = เขียนลงโฟลเดอร์อื่น
//   เหตุผลที่ต้องมี (เคสจริง 11/10/69): ถ้าแอปกำลังรันอยู่ใน dist-portable/
//   cpSync เขียนทับจะได้ EPIPE บน Windows แล้วแพ็กล้มทั้งชุด
//   (ล้มซ้ำ 2 รอบเพราะเจ้าของเปิดแอปค้างไว้) — ให้ตัวแพ็กส่งปลายทางมาเป็น
//   staging dir แทน แอปที่เปิดอยู่ก็ไม่ถูกแตะ
const outFlag = (() => {
  const hit = process.argv.find((a) => a.startsWith('--out='));
  return hit ? hit.slice('--out='.length) : (process.env.SOVEREIGN_DESKTOP_OUT || '');
})();
const PORTABLE = outFlag ? path.resolve(ROOT, outFlag) : path.join(ROOT, 'dist-portable');
const APP = path.join(PORTABLE, 'resources', 'app');

const skipRuntime = process.argv.includes('--skip-runtime');
const skipSidecar = process.argv.includes('--skip-sidecar');
const log = (...a) => console.log('[build-desktop]', ...a);
const warn = (...a) => console.warn('[build-desktop] !!!', ...a);
const die = (m) => { console.error('[build-desktop] ERROR:', m); process.exit(1); };

// ── 1) electron runtime → dist-portable ──
if (!skipRuntime) {
  if (!existsSync(DIST)) {
    die('ไม่พบ electron runtime ที่ sovereign-frontend/dist-electron/win-unpacked — รัน "npm run electron:build" ใน sovereign-frontend ก่อน (หรือใช้ --skip-runtime ถ้า runtime เดิมยังใช้ได้)');
  }
  log('copy electron runtime →', path.relative(ROOT, PORTABLE));
  mkdirSync(PORTABLE, { recursive: true });
  try {
    cpSync(DIST, PORTABLE, { recursive: true, force: true });
  } catch (e) {
    // EPIPE/EBUSY บน Windows = มีโปรเซสอื่นเปิดไฟล์ในโฟลเดอร์ปลายทางค้างอยู่
    // (เคสจริง 11/10/69: แอป Sovereign OS ยังรันอยู่ใน dist-portable ตอนแพ็ก)
    if (e && (e.code === 'EPIPE' || e.code === 'EBUSY' || e.code === 'EPERM')) {
      die(
        `เขียนลง ${path.relative(ROOT, PORTABLE)} ไม่ได้ — มีโปรเซสอื่นเปิดไฟล์ในนั้นค้างอยู่\n` +
          `   วิธีแก้: ปิดแอปที่รันจากโฟลเดอร์นั้นก่อน (Task Manager → Sovereign OS)\n` +
          `   หรือสั่งเขียนลงที่อื่นแทน:  node tools/build-desktop.mjs --out=dist-portable-staging`,
      );
    }
    throw e;
  }
}

// ── 1b) เตือน "สำเนาเงา" ที่ทำให้แพ็กแล้วไม่มีผล (14/10/69) ──
//   เคสจริง: มีโฟลเดอร์ E:\My work\SovereignOS เป็นสำเนาเก่าที่ถูกก๊อปออกไปเอง
//   ไอคอนเดสก์ท็อปยังชี้ไปที่นั่น → แพ็กใหม่เสร็จแต่เปิดแอปแล้วยังเป็นของเก่า
//   อาการ: "แก้แล้วไม่มีผล" และไม่รู้จะเชื่อ build ไหน
const shadows = findShadowInstalls(ROOT, PORTABLE);

if (shadows.length) {
  warn('');
  warn('⚠ พบสำเนาแอปเก่านอกโปรเจกต์ — ถ้าไอคอนเดสก์ท็อปชี้ไปที่นั่น แพ็กใหม่นี้จะไม่มีผล:');
  for (const d of shadows) warn(`   · ${d}`);
  warn('   วิธีแก้: ลบสำเนาเก่า (หรือย้ายไปเก็บ) แล้วชี้ shortcut ไปที่:');
  warn(`     ${path.join(PORTABLE, EXE_NAME)}`);
  warn('');
}

// ── 2) overlay จากซอร์ส → resources/app ──
const electronSrc = path.join(FE, 'electron');
if (!existsSync(electronSrc)) die(`ไม่พบซอร์ส overlay: ${electronSrc}`);
log('overlay:', path.relative(ROOT, electronSrc), '→', path.relative(ROOT, path.join(APP, 'electron')));
mkdirSync(APP, { recursive: true });
cpSync(electronSrc, path.join(APP, 'electron'), { recursive: true, force: true });

// package.json overlay = generate จากซอร์ส (ไม่ใช่ก๊อปมือ): main ชี้ electron/main.js + ตัด scripts
const pkg = JSON.parse(readFileSync(path.join(FE, 'package.json'), 'utf8'));
const overlayPkg = {
  name: pkg.name,
  version: pkg.version,
  private: true,
  main: 'electron/main.js',
  _comment: 'Generated from sovereign-frontend/package.json by tools/build-desktop.mjs — ห้ามแก้มือ แก้ที่ซอร์สแล้วรัน build-desktop ใหม่',
};
writeFileSync(path.join(APP, 'package.json'), JSON.stringify(overlayPkg, null, 2) + '\n', 'utf8');
log('overlay: package.json generated (main=electron/main.js, ไม่มี scripts)');
// overlay ต้องเป็นไฟล์ซอร์สเท่านั้น — ห้าม node_modules ติดมา
if (readdirSync(APP).includes('node_modules')) die('resources/app/node_modules ไม่ควรมี — ตรวจซอร์ส');

// ── 2.5) ลบ app.asar ที่มากับ runtime copy — Electron โหลด asar ก่อน app/ เสมอ
// (asar เก่าทำให้ exe รันโค้ดเก่าทั้งที่ overlay ใหม่ — อาการ "แก้ overlay ไม่มีผล" 09-09/09-11)
for (const name of ['app.asar', 'app.asar.unpacked']) {
  const p = path.join(PORTABLE, 'resources', name);
  if (existsSync(p)) {
    rmSync(p, { recursive: true, force: true });
    log('ลบ', name, '— บังคับโหลด overlay จาก resources/app/');
  }
}

// ── 2.6) ตัวเปิดแบบไม่มีหน้าต่าง → resources/tools/ (J6f) ──
// electron/main.js require จาก resources/app/electron/../../tools/hidden-launch.cjs
// = resources/tools/hidden-launch.cjs · planHiddenLaunch ใช้ run-hidden.vbs ที่อยู่ข้างกัน
// เดิมแพ็กมีแต่ overlay ⇒ require ไม่เจอ แล้วถอยไป cmd /c call (ไม่มีหน้าต่าง แต่ .bat อาจตาย
// เมื่อปิดแอปกลางทาง) — คัดจากซอร์สทุกครั้ง กัน drift แบบเดียวกับ overlay
const launcherFiles = ['hidden-launch.cjs', 'run-hidden.vbs'];
const toolsDest = path.join(PORTABLE, 'resources', 'tools');
mkdirSync(toolsDest, { recursive: true });
for (const name of launcherFiles) {
  const src = path.join(ROOT, 'tools', name);
  if (!existsSync(src)) die(`ไม่พบ tools/${name} — ตัวเปิด .bat แบบไม่มีหน้าต่างจะหายไปจากแพ็ก`);
  cpSync(src, path.join(toolsDest, name), { force: true });
}
log('hidden launcher:', launcherFiles.join(' + '), '→', path.relative(ROOT, toolsDest));

// ── 2.7) ตัวตรวจใบรับรองของตัวอัปเดต (ATTEST-012) ──
// sovereign-frontend/electron/update-verify.js require
// resources/app/electron/../../tools/attest/document.mjs = resources/tools/attest/document.mjs
// ⇒ ใช้ตัวตรวจตัวเดียวกับ CLI/CI (ไม่มีสูตรซ้ำ) และตรวจ sync ทุกครั้งที่แพ็ก
const attestSrc = path.join(ROOT, 'tools', 'attest', 'document.mjs');
const attestDest = path.join(toolsDest, 'attest', 'document.mjs');
if (!existsSync(attestSrc)) die('ไม่พบ tools/attest/document.mjs — ตัวอัปเดตจะตรวจใบรับรองไม่ได้');
mkdirSync(path.dirname(attestDest), { recursive: true });
cpSync(attestSrc, attestDest, { force: true });
log('attest verifier:', path.relative(ROOT, attestSrc), '→', path.relative(ROOT, attestDest));

// ── 3) sidecar backend → resources/core-api ──
if (!skipSidecar) {
  if (!existsSync(path.join(CORE_API, 'dist', 'server.js'))) {
    log('ไม่มี core-api/dist — build ก่อน (npm run build ใน sovereign-os/core-api)');
    const r = spawnSync('npm', ['run', 'build'], { windowsHide: true, cwd: CORE_API, stdio: 'inherit', shell: true });
    if (r.status !== 0) die('core-api build ล้มเหลว');
  }
  const sidecar = [
    { src: path.join(CORE_API, 'dist'), dest: path.join(PORTABLE, 'resources', 'core-api', 'dist') },
    { src: path.join(CORE_API, 'prisma'), dest: path.join(PORTABLE, 'resources', 'core-api', 'prisma') },
    { src: path.join(CORE_API, 'package.json'), dest: path.join(PORTABLE, 'resources', 'core-api', 'package.json') },
  ];
  for (const f of sidecar) {
    if (!existsSync(f.src)) die(`ไม่พบ sidecar source: ${f.src}`);
    log('sidecar:', path.relative(ROOT, f.src), '→', path.relative(ROOT, f.dest));
    cpSync(f.src, f.dest, { recursive: true, force: true });
  }
}

// ── 4) ตรวจ sync ซอร์ส ↔ overlay ──
function tree(dir, base = '') {
  const out = new Map();
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = path.join(base, e.name);
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      for (const [k, v] of tree(p, rel)) out.set(k, v);
    } else {
      out.set(rel.split(path.sep).join('/'), readFileSync(p));
    }
  }
  return out;
}
const srcTree = tree(electronSrc);
const overlayTree = tree(path.join(APP, 'electron'));
for (const [f, buf] of srcTree) {
  if (!overlayTree.has(f)) die(`overlay ขาดไฟล์: ${f} (ต้อง generate จากซอร์สเสมอ)`);
  if (Buffer.compare(buf, overlayTree.get(f)) !== 0) die(`overlay ต่างจากซอร์ส: ${f}`);
}
for (const f of overlayTree.keys()) {
  if (!srcTree.has(f)) die(`overlay มีไฟล์แปลกปลอม: ${f}`);
}
log('✅ overlay sync ตรงซอร์ส 100%');

// ตัวช่วยที่คัดเข้า resources/tools ต้องตรงซอร์ส (พาธที่ electron/main.js require ชี้มาที่นี่)
for (const name of launcherFiles) {
  const srcBuf = readFileSync(path.join(ROOT, 'tools', name));
  const destBuf = readFileSync(path.join(toolsDest, name));
  if (Buffer.compare(srcBuf, destBuf) !== 0) die(`resources/tools/${name} ต่างจากซอร์ส`);
}
log('✅ hidden launcher sync ตรงซอร์ส 100%');
if (readFileSync(attestSrc).compare(readFileSync(attestDest)) !== 0) {
  die('resources/tools/attest/document.mjs ต่างจากซอร์ส — ตัวอัปเดตกับ CLI จะตรวจไม่ตรงกัน');
}
log('✅ attest verifier sync ตรงซอร์ส 100%');
log('เสร็จ: dist-portable/ พร้อมใช้ (runtime' + (skipRuntime ? ' [คงเดิม]' : ' ใหม่') + ' + overlay' + (skipSidecar ? ' [sidecar คงเดิม]' : ' + sidecar') + ')');
