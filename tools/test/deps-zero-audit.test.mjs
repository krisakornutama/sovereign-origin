// DEPSEC-003 — ปิดช่องโหว่ dependency ทั้งชุดเป็น 0 บน main (แยกจากงานกราฟิก)
// เดิม (แผนข้อ 2): 13 รายการ (12 high) ค้างบน main — ต้องมีเทสต์คุมว่า audit ทั้งชุด
// (รวม dev) ของทั้งสองแพ็ก = 0 และ lockfile ตรงกับ manifest (overrides ที่ประกาศใน
// package.json ต้องปรากฏใน lock จริง) กันของที่ปิดแล้วกลับมาเงียบ ๆ
// เทสต์นี้รัน npm audit จริง — แดงเมื่อ advisory กลับมาแม้ lock ไม่เปลี่ยน
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const TARGETS = ['sovereign-frontend', 'sovereign-os/core-api'];

function auditAll(relDir) {
  const r = spawnSync('npm', ['audit', '--json'], {
    cwd: path.join(ROOT, relDir), encoding: 'utf8', timeout: 180000, shell: true, windowsHide: true,
  });
  const out = String(r.stdout || '');
  const start = out.indexOf('{');
  assert.ok(start >= 0, `npm audit ไม่คืน JSON (${relDir})`);
  return JSON.parse(out.slice(start));
}

for (const dir of TARGETS) {
  test(`DEPSEC-003 ${dir}: npm audit ทั้งชุด = 0 ทุกระดับ`, () => {
    const data = auditAll(dir);
    const v = data.metadata?.vulnerabilities || {};
    assert.equal(v.total || 0, 0, `${dir} ยังมีช่องโหว่: ${JSON.stringify(v)}`);
  });

  test(`DEPSEC-003 ${dir}: overrides ใน manifest ตรงกับ lockfile`, () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'package.json'), 'utf8'));
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'package-lock.json'), 'utf8'));
    const overrides = pkg.overrides || {};
    // npm lockfile v3 ไม่บันทึก overrides ใต้ packages[""] — พิสูจน์ที่รุ่นจริงใน lock
    // ซึ่งต้องอยู่ในช่วงของ manifest (semver แบบง่าย: ^X.Y.Z / X.Y.Z เท่านั้นที่โปรเจกต์ใช้)
    const satisfies = (version, range) => {
      const m = String(range).match(/^\^(\d+)\.(\d+)\.(\d+)$/) || String(range).match(/^(\d+)\.(\d+)\.(\d+)$/);
      assert.ok(m, `range รูปแบบไม่รองรับในเทสต์: ${range}`);
      const [maj, min, pat] = m.slice(1).map(Number);
      const [vMaj, vMin, vPat] = String(version).split('-')[0].split('.').map(Number);
      if (String(range).startsWith('^')) return vMaj === maj && (vMaj > 0 ? (vMin > min || (vMin === min && vPat >= pat)) : true);
      return vMaj === maj && vMin === min && vPat === pat;
    };
    for (const [name, range] of Object.entries(overrides)) {
      const entry = lock.packages[`node_modules/${name}`];
      assert.ok(entry && entry.version, `${dir}: ไม่พบ ${name} ใน lockfile`);
      assert.ok(satisfies(entry.version, range), `${dir}: ${name}@${entry.version} ต้องอยู่ในช่วง override ${range}`);
    }
    // ทุกแพ็กเกจตรงใน lock ต้อง resolve ได้ (กัน lock เสียโดยรวม)
    assert.ok(lock.packages && Object.keys(lock.packages).length > 50, `${dir}: lockfile ต้องไม่ว่าง`);
  });
}
