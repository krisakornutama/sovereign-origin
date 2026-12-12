#!/usr/bin/env node
// tools/telemetry-dedup-rehearsal.mjs — ซ้อม dedup sensor_telemetry บน DB ชั่วคราวเท่านั้น (NEXT1-001)
//
// ทำไม: รอบ restore-proof ครั้งแรกกู้ dump ลง public ซ้ำ ทำให้แถวในตารางที่ไม่มี PK
// (sensor_telemetry) ซ้ำตามกลุ่ม (time,node_id,device_id,metric,value)
// สคริปต์นี้พิสูจน์ "คำสั่งลบที่จะใช้จริง" บนสำเนา โดย:
//   1) อ่านนับสดจากตารางจริงแบบ read-only (total / distinct / dup groups / excess)
//   2) สร้าง DB ชั่วคราว sovereign_telemetry_rehearsal + ตารางสำเนา (โครงสร้างเดียวกับของจริง)
//   3) โหลดข้อมูลจากตารางจริงลงสำเนาด้วย COPY (SELECT) — ไม่มี INSERT ลงตารางจริง
//   4) รัน dedup บนสำเนา: DELETE แถวซ้ำคง ctid น้อยสุดต่อกลุ่ม
//   5) เทียบผล: สำเนาหลังลบต้องเหลือ distinct พอดี, จำนวนที่ลบ = excess ของจริง, ตารางจริงไม่เปลี่ยน
//   6) DROP DB ชั่วคราวเสมอ (finally) — ตารางจริงแตะเฉพาะ SELECT
//
// ใช้: node tools/telemetry-dedup-rehearsal.mjs [--keep]   (exit 0 = ตรงทุกข้อ, 1 = ไม่ตรง, 2 = error โครงสร้าง)
// ไม่แก้โค้ดแอป ไม่ลบข้อมูลจริง — การลบจริงรอเจ้าของอนุมัติด้วยคำสั่งเดียวกันนี้
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KEEP = process.argv.includes('--keep');
const SCRATCH_DB = 'sovereign_telemetry_rehearsal';
const COLS = 'time,node_id,device_id,metric,value';

function dbUrlFromEnv() {
  const envPath = path.join(ROOT, 'sovereign-os', 'core-api', '.env');
  const env = fs.readFileSync(envPath, 'utf8');
  const m = env.match(/^DATABASE_URL=(.+)$/m);
  if (!m) throw new Error('no DATABASE_URL in core-api/.env');
  return m[1].trim().split('?')[0];
}
const URL0 = dbUrlFromEnv();
const u = new URL(URL0);
const USER = decodeURIComponent(u.username);
const PASS = decodeURIComponent(u.password);
const LIVE_DB = u.pathname.replace(/^\//, '') || 'sovereign';

function psql(db, sql, opts = {}) {
  const r = spawnSync('docker', [
    'exec', '-i', '-e', `PGPASSWORD=${PASS}`, 'sovereign-db',
    'psql', '-U', USER, '-d', db, '-v', 'ON_ERROR_STOP=1',
    ...(opts.tuples ? ['-t', '-A', '-F', '|'] : []),
  ], { input: sql, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return r;
}
const scalar = (db, sql) => {
  const r = psql(db, sql, { tuples: true });
  if (r.status !== 0) throw new Error(`psql failed (${db}): ${(r.stderr || '').slice(-300)}`);
  return r.stdout.trim();
};

export const DEDUP_SQL = `
DELETE FROM public.sensor_telemetry a
USING public.sensor_telemetry b
WHERE a.ctid > b.ctid
  AND a.time = b.time
  AND a.node_id IS NOT DISTINCT FROM b.node_id
  AND a.device_id IS NOT DISTINCT FROM b.device_id
  AND a.metric = b.metric
  AND a.value IS NOT DISTINCT FROM b.value;`;

async function main() {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: String(detail) });

  // 1) นับสดจากของจริง (read-only)
  const liveBefore = {
    total: Number(scalar(LIVE_DB, 'SELECT count(*) FROM public.sensor_telemetry;')),
    distinct: Number(scalar(LIVE_DB, `SELECT count(*) FROM (SELECT DISTINCT ${COLS} FROM public.sensor_telemetry) s;`)),
    dupGroups: Number(scalar(LIVE_DB, `SELECT count(*) FROM (SELECT 1 FROM public.sensor_telemetry GROUP BY ${COLS} HAVING count(*)>1) s;`)),
  };
  liveBefore.excess = liveBefore.total - liveBefore.distinct;
  console.log('live(read-only):', JSON.stringify(liveBefore));

  let scratchMade = false;
  try {
    // 2) สร้าง DB ชั่วคราว + ตารางสำเนาโครงสร้างเดียวกัน (CREATE TABLE AS — ไม่แตะของจริง)
    let r = psql('postgres', `DROP DATABASE IF EXISTS ${SCRATCH_DB}; CREATE DATABASE ${SCRATCH_DB};`);
    if (r.status !== 0) throw new Error('create scratch db failed: ' + (r.stderr || '').slice(-300));
    scratchMade = true;
    r = psql(SCRATCH_DB, 'CREATE TABLE public.sensor_telemetry AS TABLE public.sensor_telemetry WITH NO DATA;');
    // CREATE TABLE AS อ่านจาก DB ตัวเอง (ว่าง) — โครงสร้างจากแคตตาล็อกของ DB ชั่วคราวไม่มีตารางนี้
    if (r.status !== 0) {
      // ตกไปวิธีที่สอง: สร้างจากคำอธิบายคอลัมน์ที่อ่านจากของจริงแบบ read-only
      const cols = scalar(LIVE_DB,
        "SELECT string_agg(format('%I %s', column_name, data_type), ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='public' AND table_name='sensor_telemetry';");
      const idx = scalar(LIVE_DB,
        "SELECT coalesce(string_agg(indexdef||';', ''), '') FROM pg_indexes WHERE schemaname='public' AND tablename='sensor_telemetry';");
      r = psql(SCRATCH_DB, `CREATE TABLE public.sensor_telemetry (${cols});`);
      if (r.status !== 0) throw new Error('create scratch table failed: ' + (r.stderr || '').slice(-300));
      if (idx) { const ri = psql(SCRATCH_DB, idx); if (ri.status !== 0) console.log('index copy warning:', (ri.stderr || '').slice(-200)); }
    }

    // 3) โหลดข้อมูลลงสำเนา (COPY อ่านจากของจริง — SELECT ล้วน)
    const load = spawnSync('docker', ['exec', '-i', '-e', `PGPASSWORD=${PASS}`, 'sovereign-db',
      'bash', '-lc',
      `psql -U ${USER} -d ${LIVE_DB} -t -A -c "COPY (SELECT ${COLS} FROM public.sensor_telemetry) TO STDOUT WITH (FORMAT csv)" | psql -U ${USER} -d ${SCRATCH_DB} -v ON_ERROR_STOP=1 -c "COPY public.sensor_telemetry (${COLS}) FROM STDIN WITH (FORMAT csv)"`],
      { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
    if (load.status !== 0) throw new Error('load scratch failed: ' + (load.stderr || '').slice(-400));

    const copyBefore = Number(scalar(SCRATCH_DB, 'SELECT count(*) FROM public.sensor_telemetry;'));
    check('สำเนาก่อนลบ = ของจริง', copyBefore === liveBefore.total, `${copyBefore} vs ${liveBefore.total}`);

    // 4) รัน dedup บนสำเนาด้วยคำสั่งที่จะใช้จริง (นับแถวที่ลบจาก DELETE count)
    const del = psql(SCRATCH_DB, DEDUP_SQL);
    if (del.status !== 0) throw new Error('dedup failed: ' + (del.stderr || '').slice(-300));
    const m = /DELETE (\d+)/.exec(del.stdout || '');
    const removed = m ? Number(m[1]) : -1;

    const copyAfter = Number(scalar(SCRATCH_DB, 'SELECT count(*) FROM public.sensor_telemetry;'));
    const copyDistinct = Number(scalar(SCRATCH_DB, `SELECT count(*) FROM (SELECT DISTINCT ${COLS} FROM public.sensor_telemetry) s;`));
    const copyDupAfter = Number(scalar(SCRATCH_DB, `SELECT count(*) FROM (SELECT 1 FROM public.sensor_telemetry GROUP BY ${COLS} HAVING count(*)>1) s;`));

    check('ลบได้เท่ากับ excess ของจริง', removed === liveBefore.excess, `removed=${removed} excess=${liveBefore.excess}`);
    check('สำเนาหลังลบเหลือ distinct พอดี', copyAfter === liveBefore.distinct && copyDistinct === liveBefore.distinct, `${copyAfter}/${copyDistinct} vs ${liveBefore.distinct}`);
    check('สำเนาหลังลบไม่มีกลุ่มซ้ำเหลือ', copyDupAfter === 0, `dupGroups=${copyDupAfter}`);
    check('กลุ่มซ้ำที่วัดได้บนของจริงตรงกับ excess', liveBefore.dupGroups > 0 ? liveBefore.excess >= liveBefore.dupGroups : liveBefore.excess === 0, `dupGroups=${liveBefore.dupGroups} excess=${liveBefore.excess}`);

    // 5) ของจริงต้องไม่ถูกลบ: ตารางนี้มีเซ็นเซอร์เขียนเพิ่มตลอดเวลา (line ingest จริง)
    // ดังนั้นจำนวนแถวต้อง "ไม่ลดลง" — ลบจริง 422k แถวในเวลาไม่กี่นาทีจะเป็นยอดติดลบมหาศาล
    // ยอดเพิ่มไม่กี่แถวในช่วงซ้อมคือแถวใหม่จากเซ็นเซอร์ ไม่ใช่ผลของสคริปต์นี้ (สคริปต์แตะของจริงด้วย SELECT เท่านั้น)
    const liveAfter = Number(scalar(LIVE_DB, 'SELECT count(*) FROM public.sensor_telemetry;'));
    check('ตารางจริงไม่มีแถวหาย (ยอดไม่ลดลง)', liveAfter >= liveBefore.total, `${liveBefore.total} -> ${liveAfter} (+${liveAfter - liveBefore.total} แถวเซ็นเซอร์ใหม่ในช่วงซ้อม)`);
  } finally {
    if (scratchMade && !KEEP) {
      const r = psql('postgres', `DROP DATABASE IF EXISTS ${SCRATCH_DB};`);
      if (r.status !== 0) console.error('drop scratch failed:', (r.stderr || '').slice(-200));
    }
  }

  const failures = checks.filter((c) => !c.ok);
  const report = { tool: 'telemetry-dedup-rehearsal', at: new Date().toISOString(), ok: failures.length === 0, liveBefore, checks, failures: failures.map((f) => `${f.name}: ${f.detail}`) };
  console.log(JSON.stringify(report, null, 2));
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(String(e && e.stack || e)); process.exit(2); });
