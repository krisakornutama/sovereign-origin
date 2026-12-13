#!/usr/bin/env node
// rotate-env-secrets.mjs — หมุนความลับใน sovereign-os/.env และ sovereign-os/infra/.env
// (SEC-033/036) — **เจ้าของรันเอง**: agent ไม่แก้ไฟล์ .env ตามกฎของโปรเจกต์
//
// กติกา: ห้ามพิมพ์ค่าจริงลงจอ/log — พิมพ์แค่ sha256 ย่อ 12 ตัวแรกเพื่อเทียบก่อน/หลัง
//
// ใช้:
//   node tools/security/rotate-env-secrets.mjs                  # ดูแผน (dry-run) ไม่เขียนอะไร
//   node tools/security/rotate-env-secrets.mjs --apply          # หมุน JWT_SECRET + OTA_TOKEN
//   node tools/security/rotate-env-secrets.mjs --apply --with-db   # + POSTGRES_PASSWORD (ALTER USER ผ่าน docker exec)
//   node tools/security/rotate-env-secrets.mjs --apply --with-emqx # + EMQX_PASSWORD (ต้องแก้ใน dashboard ต่อทันที)
//
// หลังรัน: `docker restart sovereign-core-api` (ทุก session ถูกออกจากระบบถ้าหมุน JWT_SECRET)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILES = [
  path.join(ROOT, 'sovereign-os', 'infra', '.env'),
  path.join(ROOT, 'sovereign-os', '.env'),
];
const CORE_API_ENV = path.join(ROOT, 'sovereign-os', 'core-api', '.env');
const BACKUP_DIR = path.join(ROOT, '.freebuff', 'security');

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const WITH_DB = args.has('--with-db');
const WITH_EMQX = args.has('--with-emqx');

const hex = (bytes) => crypto.randomBytes(bytes).toString('hex');
const short = (v) => (v ? crypto.createHash('sha256').update(String(v)).digest('hex').slice(0, 12) : '(empty)');

function readEnv(file) {
  const text = fs.readFileSync(file, 'utf8');
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (m) values[m[1]] = m[2];
  }
  return { text, values };
}

function replaceKey(text, key, value) {
  const re = new RegExp(`^${key}=.*$`, 'm');
  if (!re.test(text)) return null;
  return text.replace(re, `${key}=${value}`);
}

const plan = [
  { key: 'JWT_SECRET', value: hex(32), note: 'ทุก session ถูกออกจากระบบ' },
  { key: 'OTA_TOKEN', value: hex(32), note: 'เครื่องลูกที่ใช้ token เก่าจะอัปเดตไม่ได้จนได้ token ใหม่' },
];
if (WITH_DB) plan.push({ key: 'POSTGRES_PASSWORD', value: hex(16), note: 'ต้อง ALTER USER + restart container' });
if (WITH_EMQX) plan.push({ key: 'EMQX_PASSWORD', value: hex(16), note: 'ต้องแก้ใน EMQX dashboard ทันที ไม่งั้น MQTT ต่อไม่ได้' });

console.log(`โหมด: ${APPLY ? 'APPLY (เขียนจริง)' : 'DRY-RUN (ไม่เขียน)'} · ไฟล์เป้าหมาย ${FILES.length} ไฟล์`);
if (!APPLY) console.log('เพิ่ม --apply เพื่อเขียนจริง\n');

const backups = [];
const next = new Map();
for (const file of FILES) {
  if (!fs.existsSync(file)) { console.log(`- ข้าม (ไม่มีไฟล์): ${path.relative(ROOT, file)}`); continue; }
  const { text, values } = readEnv(file);
  let out = text;
  for (const p of plan) {
    if (!(p.key in values)) continue;
    console.log(`  ${path.relative(ROOT, file)} · ${p.key}: ${short(values[p.key])} → ${short(p.value)}  (${p.note})`);
    const replaced = replaceKey(out, p.key, p.value);
    if (replaced === null) continue;
    out = replaced;
  }
  next.set(file, { before: text, after: out, values });
}

// POSTGRES_PASSWORD: DATABASE_URL ใน core-api/.env ต้องเปลี่ยนตาม ไม่งั้น API ต่อ DB ไม่ได้
let coreEnv = null;
if (WITH_DB && fs.existsSync(CORE_API_ENV)) {
  const { text, values } = readEnv(CORE_API_ENV);
  const url = values.DATABASE_URL || '';
  const newPass = plan.find((p) => p.key === 'POSTGRES_PASSWORD')?.value;
  if (newPass && /^postgres(ql)?:\/\//.test(url)) {
    const updated = url.replace(/^(postgres(?:ql)?:\/\/[^:/@]+:)[^@]*@/, `$1${newPass}@`);
    coreEnv = { before: text, after: text.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL=${updated}`), newPass };
    console.log(`  ${path.relative(ROOT, CORE_API_ENV)} · DATABASE_URL: ${short(url)} → ${short(updated)}`);
  }
}

if (!APPLY) {
  console.log('\n(ยังไม่เขียนอะไร — รันซ้ำด้วย --apply)');
  process.exit(0);
}

fs.mkdirSync(BACKUP_DIR, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
for (const [file, { before }] of next) {
  const backup = path.join(BACKUP_DIR, `env-backup-${stamp}-${path.basename(path.dirname(file))}.env`);
  fs.writeFileSync(backup, before, { encoding: 'utf8', mode: 0o600 });
  backups.push(backup);
  fs.writeFileSync(file, next.get(file).after, 'utf8');
  console.log(`เขียนแล้ว: ${path.relative(ROOT, file)} (สำรอง: ${path.relative(ROOT, backup)})`);
}
if (coreEnv) {
  const backup = path.join(BACKUP_DIR, `env-backup-${stamp}-core-api.env`);
  fs.writeFileSync(backup, coreEnv.before, { encoding: 'utf8', mode: 0o600 });
  fs.writeFileSync(CORE_API_ENV, coreEnv.after, 'utf8');
  console.log(`เขียนแล้ว: ${path.relative(ROOT, CORE_API_ENV)} (สำรอง: ${path.relative(ROOT, backup)})`);
}

// ALTER USER ใน Postgres — ส่ง SQL ทาง stdin (ไม่ให้รหัสผ่านไปโผล่ใน argv)
if (WITH_DB && coreEnv) {
  const pgUser = 'sovereign';
  const sql = `ALTER USER ${pgUser} WITH PASSWORD '${coreEnv.newPass}';\n`;
  const r = spawnSync('docker', ['exec', '-i', 'sovereign-db', 'psql', '-U', pgUser, '-d', 'sovereign'], { input: sql, encoding: 'utf8', timeout: 60000 });
  console.log(r.status === 0
    ? 'ALTER USER: สำเร็จ'
    : `ALTER USER: ล้มเหลว exit=${r.status} — ${String(r.stderr || r.stdout || '').split('\n').slice(0, 3).join(' | ')}`);
}

console.log('\nขั้นต่อไป (ทำเองตามลำดับ):');
console.log('  1) docker restart sovereign-core-api');
console.log('  2) ตรวจ http://127.0.0.1:3001/api/health = 200 และ db.state = ok');
console.log('  3) ล็อกอินใหม่บนหน้าเว็บ (session เก่าถูกยกเลิกถ้าหมุน JWT_SECRET)');
if (WITH_EMQX) console.log('  4) เปลี่ยนรหัส EMQX ใน dashboard ให้ตรงกับค่าใหม่ (ไม่งั้น MQTT ต่อไม่ได้)');
console.log(`  สำรองไฟล์เก่าไว้ที่ ${path.relative(ROOT, BACKUP_DIR)}/ (ลบทิ้งเมื่อยืนยันว่าใช้ค่าใหม่ได้แล้ว)`);
