// SEC-AUDIT-001 + SEC-055 — ด่านกัน CSP ถอยกลับ
// เหตุผล: token ผู้ใช้อยู่ใน localStorage ⇒ ถ้า script-src เปิด 'unsafe-inline'/'unsafe-eval'
// หรือไม่มี report-uri การยิง XSS จะทั้งง่ายขึ้นและเงียบ (ไม่มีร่องรอย)
//
// SEC-055 (13/12/69): เปลี่ยนโหมดเว็บจาก 'unsafe-inline' มาเป็น sha256 ของ inline script
// ที่คำนวณจาก HTML จริงตอน build (sovereign-frontend/scripts/csp-hashes.mjs)
// — nonce ใช้ไม่ได้เพราะหน้าเป็น static (Next ฉีด nonce ได้เฉพาะหน้าที่ render ต่อ request)
// — โหมด desktop (`SOVEREIGN_STATIC_EXPORT=1`) ไม่มี HTTP header จึงคงค่าเดิมไว้
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const CONFIG_PATH = fileURLToPath(new URL('../../sovereign-frontend/next.config.js', import.meta.url));
const HASH_SCRIPT = fileURLToPath(new URL('../../sovereign-frontend/scripts/csp-hashes.mjs', import.meta.url));
const FRONTEND_PKG = fileURLToPath(new URL('../../sovereign-frontend/package.json', import.meta.url));
const nextConfig = require(CONFIG_PATH);

// โหลด config ใหม่ตาม env (ล้าง cache แบบเดียวกับ next-dist-dir.test.mjs)
// ค่า CSP ใน securityHeaders ถูกจับตอน require ⇒ ต้องโหลดใหม่ต่อโหมดถึงจะเห็นค่าจริง
const ENV_KEYS = ['SOVEREIGN_STATIC_EXPORT', 'NEXT_PUBLIC_API_URL', 'NEXT_DIST_DIR', 'CSP_HASH_FILE', 'NODE_ENV'];
function loadConfig(env = {}) {
  const saved = {};
  for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  Object.assign(process.env, env);
  try {
    delete require.cache[require.resolve(CONFIG_PATH)];
    return require(CONFIG_PATH);
  } finally {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    delete require.cache[require.resolve(CONFIG_PATH)];
  }
}

// ไฟล์ hash ปลอมสำหรับโหมดเว็บ — ค่าจริงถูกเขียนโดยสคริปต์หลัง `next build`
function withHashFile(hashes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csp-hashes-'));
  const file = path.join(dir, '.csp-inline-hashes.json');
  fs.writeFileSync(file, JSON.stringify({ generatedAt: new Date().toISOString(), hashes }));
  return file;
}

async function cspFor(env) {
  const rules = await loadConfig(env).headers();
  const all = rules.find((r) => r.source === '/:path*');
  assert.ok(all, 'ต้องมี headers() ครอบ /:path*');
  const entry = all.headers.find((h) => h.key.toLowerCase() === 'content-security-policy');
  assert.ok(entry, 'ต้องมี Content-Security-Policy');
  return entry.value;
}

function directiveValue(csp, name) {
  const d = csp.split(';').map((s) => s.trim()).find((s) => s.split(/\s+/)[0] === name);
  assert.ok(d, `ต้องมี ${name} ใน CSP`);
  return d;
}

async function headerMap() {
  const rules = await nextConfig.headers();
  const all = rules.find((r) => r.source === '/:path*');
  assert.ok(all, 'ต้องมี headers() ครอบ /:path*');
  return Object.fromEntries(all.headers.map((h) => [h.key.toLowerCase(), h.value]));
}

test('CSP ต้องไม่เปิด unsafe-eval', async () => {
  const h = await headerMap();
  const csp = h['content-security-policy'] || '';
  const scriptSrc = csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src')) || '';
  assert.ok(scriptSrc, 'ต้องมี script-src ใน CSP');
  assert.ok(!scriptSrc.includes("'unsafe-eval'"), `script-src ยังมี unsafe-eval: ${scriptSrc}`);
});

test('CSP ต้องมี report-uri ไป core-api', async () => {
  const h = await headerMap();
  const csp = h['content-security-policy'] || '';
  assert.match(csp, /report-uri\s+\/api\/csp-report\//);
});

test('security header พื้นฐานยังอยู่ครบ', async () => {
  const h = await headerMap();
  for (const key of ['x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy', 'strict-transport-security']) {
    assert.ok(h[key], `ขาด header ${key}`);
  }
});

// SEC-055: โหมด desktop (static export) ไม่มี HTTP header เลย — คงค่าเดิมไว้โดยตั้งใจ
test('script-src โหมด export (SOVEREIGN_STATIC_EXPORT=1) คงค่าเดิม', async () => {
  const hashFile = withHashFile(['sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=']);
  try {
    assert.equal(
      directiveValue(await cspFor({ SOVEREIGN_STATIC_EXPORT: '1', CSP_HASH_FILE: hashFile }), 'script-src'),
      "script-src 'self' 'unsafe-inline'",
    );
  } finally { fs.rmSync(path.dirname(hashFile), { recursive: true, force: true }); }
});

// โหมดเว็บ production: ต้องไม่มี 'unsafe-inline' อีก — ใช้ hash ของ inline script ที่ build ไว้แทน
test('script-src โหมดเว็บ production ใช้ sha256 ไม่ใช่ unsafe-inline', async () => {
  const hashes = ['sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', 'sha256-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB='];
  const hashFile = withHashFile(hashes);
  try {
    const scriptSrc = directiveValue(await cspFor({ NODE_ENV: 'production', CSP_HASH_FILE: hashFile }), 'script-src');
    assert.ok(!scriptSrc.includes("'unsafe-inline'"), `โหมดเว็บยังมี unsafe-inline: ${scriptSrc}`);
    assert.match(scriptSrc, /'self'/);
    for (const h of hashes) assert.ok(scriptSrc.includes(`'${h}'`), `ขาด hash ${h} ใน: ${scriptSrc}`);
  } finally { fs.rmSync(path.dirname(hashFile), { recursive: true, force: true }); }
});

// ไม่มีไฟล์ hash (เช่น dev หรือ build เก่าที่ยังไม่รันสคริปต์) = ต้องถอยไป unsafe-inline
// ไม่ใช่ปล่อยหน้าเว็บพังเงียบ ๆ · กรณีนี้สคริปต์ build ต้องถูกเรียกก่อนเสมอ (เทสต์ถัดไป)
test('ไม่มีไฟล์ hash = ถอยไป unsafe-inline (ไม่ปล่อยหน้าเว็บพัง)', async () => {
  const missing = path.join(os.tmpdir(), 'csp-hash-does-not-exist.json');
  assert.equal(
    directiveValue(await cspFor({ NODE_ENV: 'production', CSP_HASH_FILE: missing }), 'script-src'),
    "script-src 'self' 'unsafe-inline'",
  );
});

// Next ฝัง headers() ลง routes-manifest ตอน build ⇒ ต้อง build แล้วคำนวณ hash แล้วตรวจว่า CSP ที่ฝังตรงกัน
// (scripts/build-with-csp.mjs ทำสองรอบเมื่อจำเป็น) — ถ้าถอด out ของขั้นนี้ออก CSP จะกลับไปหลวมเงียบ ๆ
test('npm run build ต้องใช้ build-with-csp (hash ตรงกับ HTML จริง)', () => {
  const pkg = JSON.parse(fs.readFileSync(FRONTEND_PKG, 'utf8'));
  assert.match(pkg.scripts.build, /build-with-csp\.mjs/, 'npm run build ต้องเรียก scripts/build-with-csp.mjs');
  assert.ok(!/next build/.test(pkg.scripts.build), 'ห้ามเรียก next build ตรง ๆ ใน npm run build (จะไม่ตรวจ hash)');
  const src = fs.readFileSync(fileURLToPath(new URL('../../sovereign-frontend/scripts/build-with-csp.mjs', import.meta.url)), 'utf8');
  assert.match(src, /csp-hashes\.mjs/, 'build-with-csp ต้องเรียก csp-hashes');
  assert.match(src, /routes-manifest\.json/, 'build-with-csp ต้องอ่าน CSP ที่ฝังใน routes-manifest');
  assert.ok(!/csp-hashes/.test(pkg.scripts['build:static'] || ''), 'build:static (export) ไม่ต้องใช้ hash');
});

test('ไฟล์ hash แยกตาม distDir (กัน .next ทับ .next-verify)', async () => {
  const mod = await import(pathToFileURL(HASH_SCRIPT).href);
  assert.equal(typeof mod.hashFileFor, 'function', 'ต้อง export hashFileFor()');
  assert.equal(mod.hashFileFor('.next'), '.csp-inline-hashes..next.json');
  assert.equal(mod.hashFileFor('.next-verify'), '.csp-inline-hashes..next-verify.json');
});

// สคริปต์จริงต้อง: อ่าน HTML ของ build → เขียน .csp-inline-hashes.json และทำซ้ำได้ค่าเดิม (idempotent)
test('csp-hashes รันซ้ำได้ค่าเดิม และเขียน .csp-inline-hashes.json', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csp-run-'));
  const dist = path.join(dir, '.next');
  fs.mkdirSync(path.join(dist, 'server', 'pages'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'server', 'pages', 'index.html'), '<html><body><script>window.__X=1</script><script src="/a.js"></script></body></html>');
  const run = () => spawnSync(process.execPath, [HASH_SCRIPT, '--dist=.next'], { cwd: dir, encoding: 'utf8' });
  try {
    const first = run();
    assert.equal(first.status, 0, first.stderr);
    const canonical = path.join(dir, '.csp-inline-hashes.json');
    assert.ok(fs.existsSync(canonical), 'ต้องเขียน .csp-inline-hashes.json');
    const a = JSON.parse(fs.readFileSync(canonical, 'utf8'));
    assert.equal(a.hashes.length, 1, `ต้องได้ 1 hash: ${JSON.stringify(a.hashes)}`);
    assert.match(a.hashes[0], /^sha256-[A-Za-z0-9+/]{43}=$/);
    assert.equal(a.inlineScripts, 1);
    const second = run();
    assert.equal(second.status, 0, second.stderr);
    const b = JSON.parse(fs.readFileSync(canonical, 'utf8'));
    assert.deepEqual(b.hashes, a.hashes, 'build เดิมต้องได้ hash ชุดเดิม (idempotent)');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('compareBaked จับ hash ที่ขาด/เกินได้จริง', async () => {
  const mod = await import(pathToFileURL(fileURLToPath(new URL('../../sovereign-frontend/scripts/build-with-csp.mjs', import.meta.url))).href);
  assert.equal(typeof mod.compareBaked, 'function');
  const same = mod.compareBaked(['sha256-A', 'sha256-B'], ['sha256-B', 'sha256-A']);
  assert.equal(same.ok, true);
  const missing = mod.compareBaked(['sha256-A'], ['sha256-A', 'sha256-B']);
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missing, ['sha256-B']);
  const extra = mod.compareBaked(['sha256-A', 'sha256-B'], ['sha256-A']);
  assert.equal(extra.ok, false);
  assert.deepEqual(extra.extra, ['sha256-B']);
});

test('ตัวคำนวณ hash: นับเฉพาะ inline script ที่รันได้ และค่าเป็น sha256 base64', async () => {
  const mod = await import(pathToFileURL(HASH_SCRIPT).href);
  const html = [
    '<html><head>',
    '<script>window.__A=1</script>',
    '<script src="/_next/static/chunk.js"></script>',
    '<script id="__NEXT_DATA__" type="application/json">{"props":{}}</script>',
    '<script type="application/ld+json">{"@type":"X"}</script>',
    '<script type="module">import "./x.js"</script>',
    '</head><body></body></html>',
  ].join('\n');
  assert.equal(typeof mod.extractInlineScripts, 'function', 'ต้อง export extractInlineScripts()');
  assert.equal(typeof mod.hashScript, 'function', 'ต้อง export hashScript()');
  const scripts = mod.extractInlineScripts(html);
  assert.deepEqual(scripts, ['window.__A=1', 'import "./x.js"'], `ได้: ${JSON.stringify(scripts)}`);
  assert.match(mod.hashScript('window.__A=1'), /^sha256-[A-Za-z0-9+/]{43}=$/);
});

// verify.mjs build ลง .next-verify เมื่อ prod กำลัง serve .next ⇒ ตัวคำนวณต้องตาม distDir จริง
// ไม่งั้น hash จะมาจาก build เก่า (หรือหาไฟล์ไม่เจอ แล้ว build ล้ม)
test('ค่า dist เริ่มต้นต้องตาม NEXT_DIST_DIR', async () => {
  const mod = await import(pathToFileURL(HASH_SCRIPT).href);
  assert.equal(typeof mod.defaultDist, 'function', 'ต้อง export defaultDist()');
  assert.equal(mod.defaultDist({}), '.next');
  assert.equal(mod.defaultDist({ NEXT_DIST_DIR: '.next-verify' }), '.next-verify');
});

// ── C1 (CSP style hash): ตัด 'unsafe-inline' ออกจาก style-src โหมดเว็บ ──
// สไตล์ inline มีสองชนิด: <style> (hash ตรงตัวเนื้อ) และ style="..." attribute
// (ต้องมี 'unsafe-hashes' + sha256 ของค่า attribute) · dynamic style={{}} ผ่าน CSSOM ไม่โดน CSP
// โหมด export คงค่าเดิม (ไม่มี HTTP header) · ไม่มีไฟล์ hash = ถอย unsafe-inline (งาน C2 ทำ fail-closed)
const HASH_SCRIPT_STYLE = fileURLToPath(new URL('../../sovereign-frontend/scripts/csp-hashes.mjs', import.meta.url));

function withStyleHashFile(hashes, styleHashes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csp-style-hashes-'));
  const file = path.join(dir, '.csp-inline-hashes.json');
  fs.writeFileSync(file, JSON.stringify({ generatedAt: new Date().toISOString(), hashes, styleHashes }));
  return file;
}

test('C1: style-src โหมดเว็บ ใช้ unsafe-hashes + sha256 ไม่ใช่ unsafe-inline', async () => {
  const hashes = ['sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='];
  const styleHashes = ['sha256-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=', 'sha256-CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC='];
  const hashFile = withStyleHashFile(hashes, styleHashes);
  try {
    const styleSrc = directiveValue(await cspFor({ NODE_ENV: 'production', CSP_HASH_FILE: hashFile }), 'style-src');
    assert.ok(!styleSrc.includes("'unsafe-inline'"), `โหมดเว็บยังมี unsafe-inline ใน style-src: ${styleSrc}`);
    assert.ok(styleSrc.includes("'unsafe-hashes'"), `ขาด 'unsafe-hashes': ${styleSrc}`);
    for (const h of styleHashes) assert.ok(styleSrc.includes(`'${h}'`), `ขาด style hash ${h} ใน: ${styleSrc}`);
    assert.match(styleSrc, /https:\/\/fonts\.googleapis\.com/, 'ต้องเก็บ fonts.googleapis ไว้');
  } finally { fs.rmSync(path.dirname(hashFile), { recursive: true, force: true }); }
});

test('C1: ไม่มีไฟล์ hash = style-src ถอย unsafe-inline (ไม่ปล่อยหน้าพัง, C2 ค่อย fail-closed)', async () => {
  const missing = path.join(os.tmpdir(), 'csp-hash-does-not-exist.json');
  assert.equal(
    directiveValue(await cspFor({ NODE_ENV: 'production', CSP_HASH_FILE: missing }), 'style-src'),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  );
});

test('C1: style-src โหมด export คงค่าเดิม', async () => {
  const hashFile = withStyleHashFile(['sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='], ['sha256-BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=']);
  try {
    assert.equal(
      directiveValue(await cspFor({ SOVEREIGN_STATIC_EXPORT: '1', CSP_HASH_FILE: hashFile }), 'style-src'),
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    );
  } finally { fs.rmSync(path.dirname(hashFile), { recursive: true, force: true }); }
});

test('C1: ตัวคำนวณนับทั้ง <style> และ style attribute', async () => {
  const mod = await import(pathToFileURL(HASH_SCRIPT_STYLE).href);
  assert.equal(typeof mod.extractInlineStyles, 'function', 'ต้อง export extractInlineStyles()');
  assert.equal(typeof mod.extractStyleAttributes, 'function', 'ต้อง export extractStyleAttributes()');
  const html = [
    '<style>body{margin:0}</style>',
    '<style>@media print{body{display:none}}</style>',
    '<div style="color:red"></div>',
    '<div style="color:red"></div>',
    "<div style='font-size:99px'></div>",
  ].join('\n');
  const tags = mod.extractInlineStyles(html);
  assert.deepEqual(tags, ['body{margin:0}', '@media print{body{display:none}}'], `tags=${JSON.stringify(tags)}`);
  const attrs = mod.extractStyleAttributes(html);
  assert.deepEqual(attrs, ['color:red', 'color:red', 'font-size:99px'], `attrs=${JSON.stringify(attrs)} (ต้อง decode &quot; ด้วย)`);
});

test('C1: csp-hashes เขียน styleHashes ลงไฟล์ และ build-with-csp เทียบ style hashes ด้วย', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csp-style-run-'));
  const dist = path.join(dir, '.next');
  fs.mkdirSync(path.join(dist, 'server', 'pages'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'server', 'pages', 'index.html'),
    '<html><head><style>body{margin:0}</style></head><body><div style="color:red">x</div><script>window.__X=1</script></body></html>');
  const run = spawnSync(process.execPath, [HASH_SCRIPT_STYLE, '--dist=.next'], { cwd: dir, encoding: 'utf8' });
  try {
    assert.equal(run.status, 0, run.stderr);
    const a = JSON.parse(fs.readFileSync(path.join(dir, '.csp-inline-hashes.json'), 'utf8'));
    assert.ok(Array.isArray(a.styleHashes) && a.styleHashes.length >= 2, `ต้องมี styleHashes อย่างน้อย 2 (tag+attr): ${JSON.stringify(a.styleHashes)}`);
    assert.ok(a.inlineStyles >= 1 && a.styleAttributes >= 1, `counts: inlineStyles=${a.inlineStyles} styleAttributes=${a.styleAttributes}`);
    const src = fs.readFileSync(fileURLToPath(new URL('../../sovereign-frontend/scripts/build-with-csp.mjs', import.meta.url)), 'utf8');
    assert.match(src, /styleHashes/, 'build-with-csp ต้องอ่าน styleHashes');
    assert.match(src, /style-src/, 'build-with-csp ต้องอ่าน style-src จาก baked CSP');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
