#!/usr/bin/env node
// tools/sbom.mjs — C1 (supply chain)
//
// สร้าง SBOM (CycloneDX) จาก `npm sbom` ที่ติดมากับ npm อยู่แล้ว ⇒ ไม่เพิ่ม dependency ใหม่
// ปัญหาของ output ดิบ: มี serialNumber แบบสุ่ม + timestamp ที่เปลี่ยนทุกครั้ง ⇒ commit ไม่ได้
// (diff ทุกครั้งที่รัน) · สคริปต์นี้ normalize ให้ผลซ้ำได้ทุกเครื่อง:
//   - serialNumber มาจาก sha256 ของเนื้อหา (คงที่)
//   - ตัด timestamp และ metadata.tools (เปลี่ยนตามรุ่น npm ของแต่ละเครื่อง)
//   - เรียง components/dependencies ตามชื่อ+รุ่น
//
// ใช้:
//   node tools/sbom.mjs            # เขียน docs/sbom/<pack>.cdx.json
//   node tools/sbom.mjs --check    # ไม่เขียน — exit 1 ถ้าไฟล์ที่ commit ไม่ตรงกับ lock ปัจจุบัน
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');
export const SBOM_DIR = path.join(ROOT, 'docs', 'sbom');
export const SBOM_PACKAGES = [
  { name: 'sovereign-frontend', dir: 'sovereign-frontend' },
  { name: 'core-api', dir: 'sovereign-os/core-api' },
];

const byString = (a, b) => String(a).localeCompare(String(b));
const byNameVersion = (a, b) => byString(a && a.name, b && b.name) || byString(a && a.version, b && b.version) || byString(a && a.purl, b && b.purl);

/**
 * ทำให้ SBOM ซ้ำได้ — pure function (ไม่แตะดิสก์) ⇒ เทสต์ได้ด้วย object ปลอม
 * ไม่ลบ field ที่เป็นข้อมูลจริง (components/dependencies) — ลบเฉพาะค่าที่เปลี่ยนทุกครั้ง
 */
export function normalizeSbom(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('SBOM ไม่ใช่วัตถุ');
  const bom = JSON.parse(JSON.stringify(raw));
  delete bom.serialNumber;
  if (bom.metadata) {
    delete bom.metadata.timestamp;
    delete bom.metadata.tools; // รุ่น npm ของเครื่องที่รัน ไม่ใช่ข้อมูลของ dependency
  }
  if (Array.isArray(bom.components)) bom.components.sort(byNameVersion);
  if (Array.isArray(bom.dependencies)) {
    for (const dep of bom.dependencies) {
      if (dep && Array.isArray(dep.dependsOn)) dep.dependsOn.sort(byString);
    }
    bom.dependencies.sort((a, b) => byString(a && a.ref, b && b.ref));
  }
  // serialNumber คงที่ = uuid ที่ derive จากเนื้อหา (รูปแบบ uuid v4 ถูกต้องตาม schema)
  const digest = createHash('sha256').update(JSON.stringify(bom)).digest('hex');
  const serial = `urn:uuid:${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
  const ordered = { $schema: bom.$schema, bomFormat: bom.bomFormat, specVersion: bom.specVersion, serialNumber: serial, version: bom.version, metadata: bom.metadata, components: bom.components, dependencies: bom.dependencies };
  for (const key of Object.keys(ordered)) if (ordered[key] === undefined) delete ordered[key];
  return ordered;
}

export function renderSbom(raw) {
  return JSON.stringify(normalizeSbom(raw), null, 2) + '\n';
}

export function readNpmSbom(dir) {
  // --package-lock-only: อ่านจาก package-lock.json ไม่ใช่ node_modules
  // ⇒ ผลเหมือนกันทุกเครื่อง/ทุก OS (ถ้าอ่าน node_modules จำนวนจะต่างตาม optional deps
  //    ที่ติดตั้งจริง · วัดจริง: lock-only 323 รายการ vs ติดตั้งแล้ว 297 รายการ)
  const res = spawnSync('npm', ['sbom', '--sbom-format', 'cyclonedx', '--package-lock-only'], {
    cwd: path.join(ROOT, dir),
    encoding: 'utf8',
    shell: true, // Windows
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120000,
  });
  const out = String(res.stdout || '');
  const start = out.indexOf('{');
  if (start < 0) throw new Error(`npm sbom ไม่คืน JSON (${dir}) exit=${res.status}: ${String(res.stderr || '').slice(0, 300)}`);
  return JSON.parse(out.slice(start));
}

export function sbomPath(name) {
  return path.join(SBOM_DIR, `${name}.cdx.json`);
}

function main(argv) {
  const checkOnly = argv.includes('--check');
  mkdirSync(SBOM_DIR, { recursive: true });
  let drifted = 0;
  for (const pkg of SBOM_PACKAGES) {
    let text;
    try {
      text = renderSbom(readNpmSbom(pkg.dir));
    } catch (err) {
      console.error(`✖ ${pkg.name}: ${err.message}`);
      process.exit(1);
    }
    const file = sbomPath(pkg.name);
    if (checkOnly) {
      const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
      if (current !== text) {
        drifted++;
        console.error(`✖ ${pkg.name}: SBOM ที่ commit ไม่ตรงกับ lock ปัจจุบัน — รัน node tools/sbom.mjs แล้ว commit`);
      } else {
        console.log(`✔ ${pkg.name}: SBOM ตรง`);
      }
      continue;
    }
    writeFileSync(file, text);
    console.log(`✔ ${pkg.name}: ${file}`);
  }
  if (drifted) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv);
}
