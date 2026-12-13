#!/usr/bin/env node
// csp-hashes.mjs — คำนวณ sha256 ของ inline <script> และ <style>/style="" ที่รันได้จาก HTML ที่ build แล้ว
// เหตุผล (SEC-055): หน้าเว็บเป็น static ⇒ Next ใส่ nonce ต่อ request ไม่ได้
//   ทางเดียวที่ยังปิดประตู XSS ได้โดยไม่เปลี่ยนสถาปัตยกรรมคือ hash ของสคริปต์จริงใน build นี้
//   ⇒ `script-src 'self' 'sha256-…'` ไม่มี 'unsafe-inline'
// C1 (13/12/69): ทำแบบเดียวกันกับ style — `style-src` ก็มี 'unsafe-inline' ค้างอยู่
//   <style> ใช้ hash ของเนื้อข้างใน · style="..." ใช้ 'unsafe-hashes' + hash ของค่า attribute
//   (ค่าที่ React ตั้งหลัง hydrate ผ่าน CSSOM เช่น el.style.color ไม่โดน CSP — อ้างอิง spec/probe)
//   ⇒ โหมดเว็บไม่มี 'unsafe-inline' ทั้ง script-src และ style-src ส่วน fail-open
//   เมื่อไม่มีไฟล์ hash (C2) ยังคงพฤติกรรมเดิมทั้งคู่ไว้ก่อน
//
// เรียกจาก sovereign-frontend/package.json: "build": "next build && node scripts/csp-hashes.mjs && …"
// ใช้: node scripts/csp-hashes.mjs [--dist=.next] [--out=.csp-inline-hashes.json] [--print]
// exit: 0=สำเร็จ · 1=ไม่พบ HTML (build ไม่ครบ) หรือเขียนไฟล์ไม่ได้
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// script ที่เบราว์เซอร์ "รัน" เท่านั้นที่ต้องมี hash
// type ที่ไม่รัน (application/json, application/ld+json, text/template, …) ไม่ต้อง
const RUNNABLE_TYPES = new Set(['', 'text/javascript', 'application/javascript', 'module', 'text/ecmascript', 'application/ecmascript']);

export const HASH_SCHEMA = 1;

// ชื่อไฟล์ hash แยกตาม distDir — verify.mjs ใช้ .next-verify ขณะ prod serve .next
// ⇒ ถ้าใช้ไฟล์เดียว ชุด hash ของ dist หนึ่งจะไปทับอีก dist แล้วตรวจไม่ตรง
export function hashFileFor(dist) {
  const safe = String(dist || '.next').replace(/[^A-Za-z0-9.-]/g, '_');
  return `.csp-inline-hashes.${safe}.json`;
}

export function hashScript(content) {
  return 'sha256-' + crypto.createHash('sha256').update(String(content), 'utf8').digest('base64');
}

export function extractInlineScripts(html) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html))) !== null) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    if (/\bsrc\s*=/.test(attrs)) continue;             // ไฟล์ภายนอก — 'self' ครอบอยู่แล้ว
    const typeMatch = attrs.match(/\btype\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const type = typeMatch ? String(typeMatch[2] ?? typeMatch[3] ?? typeMatch[4] ?? '').trim().toLowerCase() : '';
    if (!RUNNABLE_TYPES.has(type)) continue;            // JSON-LD / __NEXT_DATA__ ไม่ถูก execute
    if (!body.trim()) continue;                          // สคริปต์ว่างไม่ต้องมี hash
    out.push(body);
  }
  return out;
}

export function extractInlineStyles(html) {
  const out = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let m;
  while ((m = re.exec(String(html))) !== null) {
    const body = m[1] || '';
    if (!body.trim()) continue;                          // <style> ว่างไม่ต้องมี hash
    out.push(body);
  }
  return out;
}

// ของจริงใน HTML ถูก escape (&quot; ฯลฯ) — ต้อง decode กลับเป็นค่า attribute จริงก่อน hash
// ไม่งั้น hash จะไม่ตรงกับค่าที่เบราว์เซอร์เห็น
function decodeAttrValue(s) {
  return String(s)
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

export function extractStyleAttributes(html) {
  const out = [];
  const re = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m;
  while ((m = re.exec(String(html))) !== null) {
    const raw = m[1] ?? m[2] ?? '';
    const value = decodeAttrValue(raw);
    if (!value.trim()) continue;
    out.push(value);
  }
  return out;
}

function walkHtml(dir) {
  const files = [];
  const stack = [dir];
  while (stack.length) {
    const cur = stack.pop();
    let entries;
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const p = path.join(cur, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile() && /\.html?$/i.test(e.name)) files.push(p);
    }
  }
  return files.sort();
}

export function collectHashes(distDir, cwd = process.cwd()) {
  // server build: HTML ที่ prerender อยู่ใน <dist>/server/pages
  // static export: HTML อยู่ใน <out>/ (root) — เผื่อไว้ให้เรียกซ้ำได้
  const candidates = [
    path.join(distDir, 'server', 'pages'),
    path.join(cwd, 'out'),
    distDir,
  ];
  const base = candidates.find((p) => fs.existsSync(p) && walkHtml(p).length > 0);
  if (!base) return { base: null, files: [], scripts: 0, hashes: [], styles: 0, styleAttrs: 0, styleHashes: [] };
  const files = walkHtml(base);
  const hashes = new Set();
  const styleHashes = new Set();
  let scripts = 0;
  let styles = 0;
  let styleAttrs = 0;
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    for (const body of extractInlineScripts(html)) { hashes.add(hashScript(body)); scripts += 1; }
    for (const body of extractInlineStyles(html)) { styleHashes.add(hashScript(body)); styles += 1; }
    for (const value of extractStyleAttributes(html)) { styleHashes.add(hashScript(value)); styleAttrs += 1; }
  }
  return { base, files: files.map((f) => path.relative(cwd, f).replace(/\\/g, '/')), scripts, hashes: [...hashes].sort(), styles, styleAttrs, styleHashes: [...styleHashes].sort() };
}

// distDir จริงของ build นี้ — verify.mjs ใช้ .next-verify เมื่อ prod กำลัง serve .next
// ⇒ อ่าน NEXT_DIST_DIR ก่อนเสมอ ไม่งั้น hash จะถูกคำนวณจาก build เก่าหรือไม่พบไฟล์เลย
export function defaultDist(env = process.env) {
  return env.NEXT_DIST_DIR || '.next';
}

function main() {
  const dist = defaultDist();
  const args = { dist, out: hashFileFor(dist), print: false };
  for (const raw of process.argv.slice(2)) {
    if (raw === '--print') { args.print = true; continue; }
    const m = raw.match(/^--(dist|out)=(.+)$/);
    if (!m) { console.error(`[csp-hashes] ไม่รู้จักอาร์กิวเมนต์: ${raw}`); process.exit(1); }
    args[m[1]] = m[2];
  }
  const cwd = process.cwd();
  const distDir = path.resolve(cwd, args.dist);
  const outFile = path.resolve(cwd, args.out);
  const result = collectHashes(distDir, cwd);
  if (!result.base) {
    console.error(`[csp-hashes] ไม่พบ HTML ใต้ ${distDir} — ต้องรันหลัง next build`);
    process.exit(1);
  }
  const payload = {
    schema: HASH_SCHEMA,
    generatedAt: new Date().toISOString(),
    dist: path.relative(cwd, distDir).replace(/\\/g, '/') || '.',
    htmlDir: path.relative(cwd, result.base).replace(/\\/g, '/'),
    htmlFiles: result.files.length,
    inlineScripts: result.scripts,
    hashes: result.hashes,
    inlineStyles: result.styles,
    styleAttributes: result.styleAttrs,
    styleHashes: result.styleHashes,
  };
  try {
    fs.writeFileSync(outFile, JSON.stringify(payload, null, 2) + '\n');
    // canonical mirror สำหรับ build หลัก (.next) — next.config.js อ่านไฟล์นี้เป็น fallback
    // (ตัวจริงแยกต่อ distDir เพื่อกัน .next กับ .next-verify ทับกัน)
    const canonical = path.resolve(cwd, '.csp-inline-hashes.json');
    if (canonical !== outFile) {
      fs.writeFileSync(canonical, JSON.stringify({ ...payload, mirrorOf: path.relative(cwd, outFile).replace(/\\/g, '/') }, null, 2) + '\n');
    }
  } catch (e) {
    console.error(`[csp-hashes] เขียน ${outFile} ไม่ได้: ${e.message}`);
    process.exit(1);
  }
  console.log(`[csp-hashes] ${result.scripts} inline script → ${result.hashes.length} hash · ${result.styles} <style> + ${result.styleAttrs} style="" → ${result.styleHashes.length} style hash จาก ${result.files.length} ไฟล์ → ${path.relative(cwd, outFile)}`);
  if (args.print) console.log(JSON.stringify(payload, null, 2));
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
