#!/usr/bin/env node
// tools/offline-bundle.mjs — C1 (supply chain)
//
// ทำไมต้องมี: เครื่องที่ติดตั้ง Sovereign OS อาจไม่มีเน็ต (บ้านชนบท/air-gap) และการพึ่ง
// npm registry ทุกครั้งคือจุดล้มทั้งระบบ · สคริปต์นี้ผลิต "ถุงติดตั้ง" จาก package-lock.json
// ที่ระบุรุ่นตายตัว + npm cache ที่ดาวน์โหลดมาแล้ว + manifest hash ⇒ ฝั่งปลายทางติดตั้ง
// ด้วย `npm ci --offline` ได้โดยไม่ต้องต่อเน็ต และตรวจได้ว่าถุงไม่ถูกแก้
//
// ใช้:
//   node tools/offline-bundle.mjs create [--out <dir>]
//   node tools/offline-bundle.mjs verify [--out <dir>]
//   node tools/offline-bundle.mjs install <pkg> --dest <dir> [--out <dir>]
//
// ค่าเริ่มต้น out = .freebuff/offline-bundle (อยู่ใน .gitignore — ของใหญ่ ไม่ขึ้น git)
// ข้อจำกัดที่ต้องรู้: cache เก็บเฉพาะแพ็กเกจ npm — ชิ้นส่วนที่ postinstall ดาวน์โหลดเอง
// (เช่น electron binary) ไม่รวมอยู่ จึงติดตั้งด้วย --ignore-scripts และรัน
// `npx prisma generate` หลังติดตั้งถ้าแพ็กนั้นต้องใช้
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');
export const DEFAULT_OUT = path.join(ROOT, '.freebuff', 'offline-bundle');
/** ชื่อ staging สั้น ๆ ต่อแพ็ก (ดูเหตุผลที่ stagingRoot) */
const SHORT_NAMES = { 'sovereign-frontend': 'fe', 'sovereign-os/core-api': 'api' };
export const BUNDLE_FORMAT = 'sovereign-offline-bundle/1';

/** แพ็กที่ต้องมีถุงติดตั้ง — ต้องเป็นโฟลเดอร์ที่มี package-lock.json */
export const BUNDLE_PACKAGES = ['sovereign-frontend', 'sovereign-os/core-api'];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** sha256 ของไฟล์เดียว แบบอ่านทีละก้อน (ไม่โหลดทั้งไฟล์เข้า RAM) */
export function sha256File(file) {
  const h = createHash('sha256');
  h.update(readFileSync(file));
  return h.digest('hex');
}

/**
 * hash รวมของทั้งโฟลเดอร์ — ลำดับไฟล์เรียงเสมอ ⇒ ผลซ้ำได้ทุกเครื่อง
 * คืน aggregate (count/bytes/sha256) ที่ใส่ใน manifest ได้โดยไม่บวมเป็นพันบรรทัด
 */
export function hashTree(root) {
  if (!existsSync(root)) return { count: 0, bytes: 0, sha256: sha256(Buffer.alloc(0)) };
  const entries = [];
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const abs = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(abs, r);
      else if (e.isFile()) entries.push({ path: r, size: statSync(abs).size, sha256: sha256File(abs) });
    }
  };
  walk(root, '');
  entries.sort((a, b) => a.path.localeCompare(b.path));
  const h = createHash('sha256');
  for (const f of entries) h.update(`${f.path}\u0000${f.size}\u0000${f.sha256}\n`);
  return {
    count: entries.length,
    bytes: entries.reduce((n, f) => n + f.size, 0),
    sha256: h.digest('hex'),
  };
}

/**
 * manifest ของแพ็กเดียว — pure function
 * cache อยู่ใน manifest ระดับถุง (ไม่ใช่ระดับแพ็ก) เพราะสองแพ็กใช้ cache ก้อนเดียวกัน
 * ⇒ ถ้าจดต่อแพ็ก ค่าของแพ็กแรกจะเปลี่ยนทันทีที่แพ็กที่สองเติม cache เพิ่ม
 */
export function buildPackageEntry({ packageJson, lock }) {
  return {
    packageJson: { sha256: sha256(packageJson), bytes: packageJson.length },
    lock: { sha256: sha256(lock), bytes: lock.length },
  };
}

/**
 * ตรวจว่า manifest ตรงกับของจริง — คืนรายการปัญหา (ว่าง = ผ่าน)
 * ตรวจ 2 ชั้น: (1) cache ในถุงไม่ถูกแก้ (2) lock ในถุงตรงกับ lock ใน repo ปัจจุบัน
 */
export function verifyBundle({ manifest, packageJson, lock, cache }) {
  const problems = [];
  const want = manifest && manifest.packages && manifest.packages[manifest.package];
  if (!want) return ['manifest ไม่มีข้อมูลของแพ็กนี้'];
  const actual = buildPackageEntry({ packageJson, lock });
  if (actual.lock.sha256 !== want.lock.sha256) problems.push('package-lock.json ในถุงไม่ตรงกับ manifest');
  if (actual.packageJson.sha256 !== want.packageJson.sha256) problems.push('package.json ในถุงไม่ตรงกับ manifest');
  const wantCache = (manifest && manifest.cache) || {};
  if (wantCache.sha256 !== cache.sha256) problems.push('npm cache ถูกแก้ (hash ไม่ตรง)');
  if (wantCache.count !== cache.count) problems.push(`จำนวนไฟล์ cache ไม่ตรง (${cache.count} ≠ ${wantCache.count})`);
  return problems;
}

/**
 * ใส่ quote ให้ argument ก่อนส่ง shell — จำเป็นเพราะ path ของโปรเจ็กมีช่องว่าง
 * ("E:/My work/...") · spawnSync + shell:true จะต่อ argument ด้วย space เปล่า ๆ
 * ⇒ --cache "E:/My" "work/..." = พังเงียบ (เจอจริง: npm error เขียน log ที่ E:\My\_logs)
 */
function quoteShellArg(value) {
  const str = String(value);
  return /[\s&|<>^"']/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function npm(args, opts) {
  const line = ['npm', ...args.map(quoteShellArg)].join(' ');
  return spawnSync(line, {
    encoding: 'utf8',
    shell: true, // Windows: npm เป็น .cmd
    ...opts,
    env: { ...process.env, npm_config_audit: 'false', npm_config_fund: 'false', ...(opts && opts.env) },
  });
}

function readManifest(out) {
  const p = path.join(out, 'manifest.json');
  if (!existsSync(p)) throw new Error(`ไม่พบ manifest — ยังไม่สร้างถุง? (${p})`);
  return JSON.parse(readFileSync(p, 'utf8'));
}

function createBundle(out) {
  rmSync(path.join(out, 'packages'), { recursive: true, force: true });
  const cacheDir = path.join(out, 'npm-cache');
  mkdirSync(cacheDir, { recursive: true });
  const manifest = {
    format: BUNDLE_FORMAT,
    node: process.version,
    npm: (npm(['-v']) || {}).stdout ? String(npm(['-v']).stdout).trim() : null,
    packages: {},
  };
  // staging ต้องอยู่พาธสั้น: npm บน Windows แตกไฟล์ electron/@types ลึกมาก จนเกิน MAX_PATH
  // (พังจริง: TAR_ENTRY_ERROR ENOENT ใน .freebuff/offline-staging-XXXX/sovereign-frontend/...)
  rmSync(path.join(ROOT, '.freebuff', 'ob'), { recursive: true, force: true });
  const stagingRoot = path.join(ROOT, '.freebuff', 'ob');
  mkdirSync(stagingRoot, { recursive: true });
  try {
    for (const pkg of BUNDLE_PACKAGES) {
      const srcDir = path.join(ROOT, pkg);
      const lockPath = path.join(srcDir, 'package-lock.json');
      if (!existsSync(lockPath)) {
        console.log(`- ${pkg}: ไม่มี package-lock.json — ข้าม`);
        continue;
      }
      const destDir = path.join(out, 'packages', SHORT_NAMES[pkg] || pkg.replace(/[\\/]/g, '__'));
      mkdirSync(destDir, { recursive: true });
      copyFileSync(path.join(srcDir, 'package.json'), path.join(destDir, 'package.json'));
      copyFileSync(lockPath, path.join(destDir, 'package-lock.json'));

      // เติม cache จาก registry (ครั้งเดียว) — ไม่แตะ node_modules ของโปรเจ็กเลย
      const stage = path.join(stagingRoot, SHORT_NAMES[pkg] || pkg.replace(/[\\/]/g, '__'));
      mkdirSync(stage, { recursive: true });
      copyFileSync(path.join(srcDir, 'package.json'), path.join(stage, 'package.json'));
      copyFileSync(lockPath, path.join(stage, 'package-lock.json'));
      console.log(`… ${pkg}: ดาวน์โหลดแพ็กเกจเข้า cache (อาจใช้เวลา)`);
      const res = npm(['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error', '--cache', cacheDir], { cwd: stage, stdio: 'inherit' });
      if (res.status !== 0) throw new Error(`npm ci ใน staging ล้ม (${pkg}) exit=${res.status}`);
      rmSync(stage, { recursive: true, force: true });

      manifest.packages[pkg] = buildPackageEntry({
        packageJson: readFileSync(path.join(destDir, 'package.json')),
        lock: readFileSync(path.join(destDir, 'package-lock.json')),
      });
      const size = hashTree(cacheDir);
      console.log(`✔ ${pkg}: cache สะสม ${size.count} ไฟล์, ${(size.bytes / 1024 / 1024).toFixed(1)} MB`);
    }
  } finally {
    rmSync(stagingRoot, { recursive: true, force: true });
  }
  manifest.cache = hashTree(cacheDir);
  const target = path.join(out, 'manifest.json');
  writeFileSync(target, JSON.stringify(manifest, null, 2) + '\n');
  console.log(`✔ cache รวม: ${manifest.cache.count} ไฟล์, ${(manifest.cache.bytes / 1024 / 1024).toFixed(1)} MB`);
  console.log(`✔ เขียน manifest: ${target}`);
  return manifest;
}

function check(out) {
  const manifest = readManifest(out);
  let bad = 0;
  for (const pkg of BUNDLE_PACKAGES) {
    if (!manifest.packages[pkg]) {
      console.error(`✖ ${pkg}: ไม่มีใน manifest`);
      bad++;
      continue;
    }
    const dir = path.join(out, 'packages', SHORT_NAMES[pkg] || pkg.replace(/[\\/]/g, '__'));
    const current = {
      manifest: { ...manifest, package: pkg },
      packageJson: readFileSync(path.join(dir, 'package.json')),
      lock: readFileSync(path.join(dir, 'package-lock.json')),
      cache: hashTree(path.join(out, 'npm-cache')),
    };
    const problems = verifyBundle(current);
    // ชั้นที่ 2: ถุงต้องตรงกับ lock ปัจจุบันของ repo (กันถุงค้างหลังอัป dependency)
    const repoLock = path.join(ROOT, pkg, 'package-lock.json');
    if (existsSync(repoLock) && sha256(readFileSync(repoLock)) !== sha256(current.lock)) {
      problems.push('ถุงล้าสมัย: package-lock.json ใน repo เปลี่ยนแล้ว — สร้างถุงใหม่');
    }
    if (problems.length) {
      bad++;
      for (const p of problems) console.error(`✖ ${pkg}: ${p}`);
    } else {
      console.log(`✔ ${pkg}: manifest ตรง (cache ${manifest.cache && manifest.cache.count} ไฟล์)`);
    }
  }
  if (bad) process.exit(1);
  console.log('✔ offline bundle ผ่านการตรวจ');
}

function install(out, pkg, dest) {
  const manifest = readManifest(out);
  if (!manifest.packages[pkg]) throw new Error(`ไม่มีแพ็ก ${pkg} ในถุง`);
  const srcDir = path.join(out, 'packages', SHORT_NAMES[pkg] || pkg.replace(/[\\/]/g, '__'));
  mkdirSync(dest, { recursive: true });
  copyFileSync(path.join(srcDir, 'package.json'), path.join(dest, 'package.json'));
  copyFileSync(path.join(srcDir, 'package-lock.json'), path.join(dest, 'package-lock.json'));
  // --offline = ห้ามแตะเครือข่าย · registry ชี้ไปพอร์ตหลุมดำ ⇒ ถ้าต้องโหลดจะล้มทันที
  const res = npm(
    ['ci', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
      '--cache', path.join(out, 'npm-cache'), '--registry', 'http://127.0.0.1:9/'],
    { cwd: dest, stdio: 'inherit', env: { npm_config_offline: 'true' } },
  );
  if (res.status !== 0) throw new Error(`ติดตั้ง offline ล้ม (${pkg}) exit=${res.status}`);
  const mods = path.join(dest, 'node_modules');
  if (!existsSync(mods)) throw new Error('ติดตั้งเสร็จแต่ไม่มี node_modules');
  console.log(`✔ ${pkg}: ติดตั้ง offline สำเร็จที่ ${dest}`);
}

function main(argv) {
  const args = argv.slice(2);
  const cmd = args[0] || 'create';
  const flag = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
  };
  const out = path.resolve(flag('--out', DEFAULT_OUT));
  mkdirSync(path.join(ROOT, '.freebuff'), { recursive: true });
  try {
    if (cmd === 'create') createBundle(out);
    else if (cmd === 'verify' || cmd === 'check') check(out);
    else if (cmd === 'install') {
      const pkg = args[1];
      const dest = flag('--dest', '');
      if (!pkg || !dest) throw new Error('ใช้: install <pkg> --dest <dir> [--out <dir>]');
      install(out, pkg, path.resolve(dest));
    } else {
      console.error('ใช้: node tools/offline-bundle.mjs [create|verify|install <pkg> --dest <dir>] [--out <dir>]');
      process.exit(2);
    }
  } catch (err) {
    console.error(`✖ ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv);
}
