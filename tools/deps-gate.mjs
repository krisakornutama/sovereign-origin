#!/usr/bin/env node
// tools/deps-gate.mjs — SEC-AUDIT-001
//
// ด่าน dependency: ห้ามมีช่องโหว่ระดับ high/critical ใน dependency ที่ "ขึ้น production"
// (--omit=dev) ของทั้งสองแพ็ก ถ้ามีของใหม่ → exit 1 พร้อมรายการ
//
// อยู่ที่ tools/ ไม่ใช่ tools/security/ เพราะโฟลเดอร์นั้นคือขอบเขต "สคริปต์ host"
// (admin/scheduled task) ที่มี manifest hash เข้มงวด — สคริปต์นี้รันใน CI เท่านั้น
//
// DEPSEC-004 (13 ธ.ค. 69): ขอบเขต audit ขยายจากการตัดสินแบบมีหลักฐานสด —
//   root             ไม่มี dependencies เลย (lock ว่างที่ commit ไว้) กัน ENOLOCK เงียบ
//   agent-runner     ใช้ node stdlib ล้วน ไม่มี dependencies (lock ว่างเช่นกัน)
//   .opencode        มี @opencode-ai/plugin จริง — เดิม gitignore manifest+lock และ
//                    audit พัง 3 critical/3 high; ตอนนี้ pin 1.19.6 + overrides และ
//                    ขึ้น git แล้ว (ตัดสินละเอียดใน tools/test/deps-expanded-scope.test.mjs)
// เบสไลน์: tools/deps-audit-baseline.json — ใช้เฉพาะ advisory ที่ยอมรับไว้แล้ว
// พร้อมเหตุผลและวันหมดอายุ (แบบเดียวกับ tools/boundary-baseline.json)
// ⇒ ของที่ค้างอยู่ไม่ทำให้ CI แดงทั้งกระดาน แต่ของใหม่ถูกจับทันที
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const BASELINE_FILE = path.join(here, 'deps-audit-baseline.json');
const TARGETS = [
  'sovereign-frontend',
  'sovereign-os/core-api',
  '.', // root: deps ว่างโดยตัดสิน (DEPSEC-004) — audit ต้องตอบได้ ไม่ใช่ ENOLOCK
  'sovereign-os/agent-runner', // stdlib ล้วน ไม่มี deps (DEPSEC-004)
  '.opencode', // @opencode-ai/plugin pin + overrides (DEPSEC-004)
];
const FAIL_SEVERITIES = new Set(['high', 'critical']);

export function loadBaseline() {
  if (!existsSync(BASELINE_FILE)) return [];
  try {
    const raw = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));
    return Array.isArray(raw.allowed) ? raw.allowed : [];
  } catch (err) {
    throw new Error(`อ่าน baseline ไม่ได้: ${err.message}`);
  }
}

/** คืนรายการ advisory ที่ยังไม่อยู่ใน baseline — pure function (เทสต์ได้) */
export function findNewAdvisories(auditJson, baseline = [], nowMs = Date.now()) {
  const vulns = (auditJson && auditJson.vulnerabilities) || {};
  const allowed = new Set();
  for (const b of baseline) {
    if (!b || !b.name) continue;
    if (b.expires && Date.parse(b.expires) < nowMs) continue; // หมดอายุ = ไม่ยกเว้นแล้ว
    allowed.add(String(b.name).toLowerCase());
  }
  const found = [];
  for (const [name, v] of Object.entries(vulns)) {
    if (!v || !FAIL_SEVERITIES.has(String(v.severity))) continue;
    if (allowed.has(String(name).toLowerCase())) continue;
    const titles = (v.via || []).map((x) => (typeof x === 'string' ? x : x && x.title)).filter(Boolean);
    found.push({ name, severity: v.severity, titles, fixAvailable: v.fixAvailable || false });
  }
  return found;
}

function audit(projectDir) {
  const res = spawnSync('npm', ['audit', '--omit=dev', '--json'], {
    cwd: path.join(ROOT, projectDir),
    encoding: 'utf8',
    shell: true, // Windows: npm เป็น .cmd — spawnSync ตรง ๆ ได้ ENOENT
    timeout: 180000,
  });
  const out = String(res.stdout || '');
  const start = out.indexOf('{');
  if (start < 0) {
    throw new Error(`npm audit ไม่คืน JSON (${projectDir}) exit=${res.status}: ${String(res.stderr || '').slice(0, 300)}`);
  }
  return JSON.parse(out.slice(start));
}

function main() {
  const baseline = loadBaseline();
  let failed = false;
  for (const dir of TARGETS) {
    let json;
    try {
      json = audit(dir);
    } catch (err) {
      console.error(`✖ ${dir}: ${err.message}`);
      failed = true;
      continue;
    }
    const meta = (json.metadata && json.metadata.vulnerabilities) || {};
    const bad = findNewAdvisories(json, baseline);
    const summary = `${dir}: high=${meta.high || 0} critical=${meta.critical || 0} total=${meta.total || 0}`;
    if (bad.length === 0) {
      console.log(`✔ ${summary} — ไม่มีของใหม่ระดับ high/critical`);
      continue;
    }
    failed = true;
    console.error(`✖ ${summary} — พบ ${bad.length} รายการที่ยังไม่อยู่ใน baseline`);
    for (const b of bad) {
      console.error(`   - ${b.name} [${b.severity}] ${b.titles.join(' | ')} (fixAvailable=${JSON.stringify(b.fixAvailable)})`);
    }
  }
  if (failed) {
    console.error('\nแก้ด้วย overrides/อัปเกรด หรือเพิ่ม baseline พร้อมเหตุผล + วันหมดอายุ (ต้องรีวิวใน PR)');
    process.exit(1);
  }
  console.log('\n✔ deps-gate ผ่าน (production dependencies + DEPSEC-004 targets)');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
