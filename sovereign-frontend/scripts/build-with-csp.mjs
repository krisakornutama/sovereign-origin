#!/usr/bin/env node
// build-with-csp.mjs — build เว็บ แล้วทำให้ CSP (sha256 ของ inline script/style) ตรงกับ HTML จริง
// เหตุผล: Next ฝังค่า headers() ลง .next/routes-manifest.json ตอน build ⇒ อ่านไฟล์ hash ตอน start ไม่ทัน
//   ลำดับจึงต้องเป็น: build → คำนวณ hash จาก HTML ที่เพิ่งได้ → เทียบกับ CSP ที่ฝังไว้
//   ถ้าไม่ตรง (เช่นมีหน้าใหม่/ชื่อ chunk เปลี่ยน) = build ซ้ำหนึ่งครั้งด้วยไฟล์ hash ใหม่ แล้วตรวจอีกที
//   ปกติ (เนื้อ inline script ไม่เปลี่ยน) จบใน build เดียว
//
// ใช้: node scripts/build-with-csp.mjs   (เรียกจาก package.json "build")
// exit: 0=ได้ CSP ที่ตรงกับ HTML (ทั้ง script และ style) · 1=ตรวจสองรอบแล้วยังไม่ตรง (ไม่ปล่อยผ่าน)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hashFileFor } from './csp-hashes.mjs';

const CWD = process.cwd();

export function compareBaked(baked = [], computed = []) {
  const b = new Set(baked);
  const c = new Set(computed);
  const missing = computed.filter((h) => !b.has(h));
  const extra = baked.filter((h) => !c.has(h));
  return { ok: missing.length === 0 && extra.length === 0, missing, extra };
}

export function readBakedHashes(manifestPath) {
  const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const rule of m.headers || []) {
    for (const h of rule.headers || []) {
      if (String(h.key).toLowerCase() !== 'content-security-policy') continue;
      const parts = String(h.value).split(';').map((s) => s.trim());
      const scriptSrc = parts.find((s) => s.startsWith('script-src')) || '';
      const styleSrc = parts.find((s) => s.startsWith('style-src')) || '';
      const hashes = (scriptSrc.match(/sha256-[A-Za-z0-9+/=]+/g) || []);
      const styleHashes = (styleSrc.match(/sha256-[A-Za-z0-9+/=]+/g) || []);
      return {
        scriptSrc, hashes,
        hasUnsafeInline: /'unsafe-inline'/.test(scriptSrc),
        styleSrc, styleHashes,
        hasStyleUnsafeInline: /'unsafe-inline'/.test(styleSrc),
        hasUnsafeHashes: /'unsafe-hashes'/.test(styleSrc),
      };
    }
  }
  return { scriptSrc: '', hashes: [], hasUnsafeInline: false, styleSrc: '', styleHashes: [], hasStyleUnsafeInline: false, hasUnsafeHashes: false, missingCsp: true };
}

function run(cmd, args) {
  // npx ต้องผ่าน shell (เป็น .cmd บน Windows) แต่ path ของ node.exe มีช่องว่าง
  // ⇒ ถ้าใช้ shell กับ process.execPath จะได้ "'C:\Program' is not recognized"
  const r = spawnSync(cmd, args, { cwd: CWD, stdio: 'inherit', shell: cmd === 'npx' });
  return r.status ?? 1;
}

function main() {
  if (process.env.SOVEREIGN_STATIC_EXPORT === '1') {
    console.log('[build-csp] โหมด export — ไม่ต้องใช้ hash (desktop ไม่มี HTTP header)');
    process.exit(run('npx', ['next', 'build']));
  }
  const dist = process.env.NEXT_DIST_DIR || '.next';
  const hashFile = path.join(CWD, process.env.CSP_HASH_FILE ? path.relative(CWD, process.env.CSP_HASH_FILE) : hashFileFor(dist));
  const manifest = path.join(CWD, dist, 'routes-manifest.json');

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const built = run('npx', ['next', 'build']);
    if (built !== 0) { console.error(`[build-csp] next build ล้ม (exit ${built})`); process.exit(built); }
    const hashed = run(process.execPath, ['scripts/csp-hashes.mjs', `--dist=${dist}`, `--out=${path.relative(CWD, hashFile)}`]);
    if (hashed !== 0) { console.error('[build-csp] คำนวณ hash ไม่สำเร็จ'); process.exit(hashed); }
    const computed = JSON.parse(fs.readFileSync(hashFile, 'utf8'));
    const computedScript = computed.hashes || [];
    const computedStyles = computed.styleHashes || [];
    const baked = readBakedHashes(manifest);
    const cmp = compareBaked(baked.hashes, computedScript);
    const cmpStyle = compareBaked(baked.styleHashes, computedStyles);
    console.log(`[build-csp] รอบ ${attempt}: script baked=${baked.hashes.length} computed=${computedScript.length} ตรงกัน=${cmp.ok} · style baked=${baked.styleHashes.length} computed=${computedStyles.length} ตรงกัน=${cmpStyle.ok}`);
    if (baked.missingCsp) { console.error('[build-csp] ไม่พบ CSP ใน routes-manifest — ผิดคาด'); process.exit(1); }
    if (cmp.ok && cmpStyle.ok && !baked.hasUnsafeInline && !baked.hasStyleUnsafeInline && baked.hasUnsafeHashes) {
      console.log(`[build-csp] ผ่าน: script-src = ${baked.scriptSrc}`);
      console.log(`[build-csp] ผ่าน: style-src = ${baked.styleSrc}`);
      process.exit(0);
    }
    if (attempt === 1) console.log('[build-csp] CSP ที่ฝังไว้ยังไม่ตรงกับ HTML ปัจจุบัน — build ซ้ำด้วย hash ใหม่');
  }
  console.error('[build-csp] ตรวจสองรอบแล้ว CSP ยังไม่ตรงกับ inline script ของ build — หยุด (ไม่ปล่อย CSP หลวม)');
  process.exit(1);
}

// เทียบ path แบบเดียวกับ csp-hashes.mjs — ห้ามใช้ URL.pathname ตรง ๆ
// (บน Windows pathname เป็น /E:/My%20work/... → เทียบไม่ตรง → สคริปต์จบเงียบ exit 0 โดยไม่ทำอะไร)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
