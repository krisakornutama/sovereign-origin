import fs from 'fs';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import { gzipSync, gunzipSync } from 'zlib';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import cron from 'node-cron';

const execFileAsync = promisify(execFile);

// โฟลเดอร์เก็บ backup — ตั้งได้ผ่าน env BACKUP_DIR (ค่าเริ่มต้น: <core-api>/backups)
export const BACKUP_DIR =
  process.env.BACKUP_DIR || path.join(__dirname, '..', '..', 'backups');

const SCHEDULE_FILE = path.join(BACKUP_DIR, 'schedule.json');
const DB_URL = process.env.DATABASE_URL || '';
const DB_CONTAINER = process.env.DB_CONTAINER || 'sovereign-db';

// จำนวน backup ต่อชนิดที่เก็บไว้ (ลบไฟล์เก่าอัตโนมัติ) — ตั้งได้ผ่าน env BACKUP_RETAIN
const BACKUP_RETAIN = parseInt(process.env.BACKUP_RETAIN || '30', 10);

// ── SEC-AUDIT-001 (11/12/69): backup เข้ารหัสที่พัก (AES-256-GCM) ──
// ไฟล์ .sql.gz เปล่า = ข้อมูลทั้งระบบ (ผู้ใช้/ความยินยอม/สุขภาพ) อยู่ในโฟลเดอร์แบบอ่านได้
// ใครเข้าถึงโฟลเดอร์ backups ได้ (หรือสำเนา offsite หลุด) ก็อ่านได้ทั้งหมด
// กุญแจแยกจาก DB: ไฟล์ 32 ไบต์ mode 600 ที่ BACKUP_KEY_FILE (default: ข้าง backup)
// เจ้าของต้องคัดลอกกุญแจนี้ไปเก็บแยก — ไม่มีกุญแจ = กู้คืนไม่ได้ (เหมือน MESH_KEY_FILE)
export const BACKUP_ENC_SUFFIX = '.enc';
const ENC_MAGIC = Buffer.from('SOBACK1', 'ascii');
const ENC_IV_BYTES = 12;
const ENC_TAG_BYTES = 16;

/** BACKUP_ENCRYPT=off = คงพฤติกรรมเดิม (ใช้เฉพาะตอนกู้ระบบที่ยังไม่มีกุญแจ) */
export function isBackupEncryptionEnabled(): boolean {
  return String(process.env.BACKUP_ENCRYPT || 'on').toLowerCase() !== 'off';
}

export function backupKeyPath(): string {
  return process.env.BACKUP_KEY_FILE || path.join(BACKUP_DIR, 'backup-key');
}

/** อ่านกุญแจเดิม หรือสร้างใหม่ (hex 64 ตัว = 32 ไบต์) — ไฟล์เสียรูปต้อง throw ไม่ใช่สร้างทับ */
export function loadOrCreateBackupKey(file: string = backupKeyPath()): Buffer {
  if (fs.existsSync(file)) {
    const hex = fs.readFileSync(file, 'utf8').trim();
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new Error(`backup key ผิดรูป (ต้องเป็น hex 64 ตัว): ${file}`);
    }
    return Buffer.from(hex, 'hex');
  }
  const key = randomBytes(32);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, key.toString('hex') + '\n', { mode: 0o600 });
  console.log(`🔐 สร้าง backup key ใหม่: ${file} (fingerprint ${backupKeyFingerprint(key)}) — คัดลอกไปเก็บแยกด้วย`);
  return key;
}

/** fingerprint สั้น ๆ ไว้ยืนยันว่ากุญแจตัวเดียวกัน (โชว์ใน log ได้ ไม่ใช่ความลับ) */
export function backupKeyFingerprint(key: Buffer): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 16);
}

/** ครอบ payload: MAGIC(7) | IV(12) | TAG(16) | CIPHERTEXT */
export function encryptBackupBuffer(payload: Buffer, key: Buffer): Buffer {
  if (key.length !== 32) throw new Error('backup key ต้องยาว 32 ไบต์');
  const iv = randomBytes(ENC_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([ENC_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
}

/** ถอดกลับ — ตรวจ MAGIC + auth tag (ไฟล์ถูกแก้แม้ 1 ไบต์ = throw) */
export function decryptBackupBuffer(buf: Buffer, key: Buffer): Buffer {
  const head = ENC_MAGIC.length + ENC_IV_BYTES + ENC_TAG_BYTES;
  if (buf.length <= head) throw new Error('ไฟล์ backup เข้ารหัสสั้นเกินไป');
  if (!buf.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC)) {
    throw new Error('ไม่ใช่ไฟล์ backup ที่เข้ารหัสด้วยระบบ này');
  }
  const iv = buf.subarray(ENC_MAGIC.length, ENC_MAGIC.length + ENC_IV_BYTES);
  const tag = buf.subarray(ENC_MAGIC.length + ENC_IV_BYTES, head);
  const data = buf.subarray(head);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

// ไฟล์ state (.json.gz) ที่เก็บคู่กับ DB dump — กันการตั้งค่าหายเมื่อ container recreate
// ครอบคลุม: data/*.json (state ทั้งหมด) เท่านั้น — ห้ามแนบ .env (F1 27/9/69):
// secret ทั้งระบบ (JWT/DB/Telegram/IMAP) เคยไหลไปกับไฟล์ offsite + Telegram ทุกคืน
// ใครต้องการ infra/.env ให้เก็บสำเนาเองนอกสาย backup (password manager / recovery file ของ E3)
export function stateBundleName(now: Date): string {
  return `sovereign_state_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}.json.gz`;
}

/** รวบรวมไฟล์ state สำหรับ bundle — data/*.json เท่านั้น (.env ห้ามเข้า bundle ตาม F1) */
export function collectStateFiles(cwd: string): { name: string; content: string }[] {
  const out: { name: string; content: string }[] = [];
  const dataDir = path.join(cwd, 'data');
  try {
    if (fs.existsSync(dataDir)) {
      for (const f of fs.readdirSync(dataDir)) {
        if (!f.endsWith('.json') || f.includes('..')) continue;
        try {
          out.push({ name: `data/${f}`, content: fs.readFileSync(path.join(dataDir, f), 'utf8') });
        } catch {
          // ข้ามไฟล์ที่อ่านไม่ได้
        }
      }
    }
  } catch {
    // data dir ไม่มี = ข้าม
  }
  // F1 (27/9/69): เดิมแนบ host-infra.env / infra/.env เข้า bundle — ตัดทิ้ง เพราะ bundle
  // ออกจากเครื่อง (offsite mirror + Telegram sendDocument) — secret ไม่มีเหตุผลเดินทาง
  // เจ้าของเก็บ infra/.env เองนอกสาย backup (password manager / recovery file จาก E3)
  return out;
}

// เกราะ F1: ลาย secret ที่ห้ามออกจากเครื่องไปกับ bundle — ตรวจก่อนเข้ารหัสเสมอ
const SECRET_PATTERNS = [
  /^(JWT_SECRET|POSTGRES_PASSWORD|BACKUP_ENCRYPTION_KEY|TELEGRAM_BOT_TOKEN|DIME_IMAP_PASS)\s*=/m,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

/** คืนชื่อไฟล์ที่มีลาย secret — ผู้เรียกต้องงดสร้าง/งดส่ง bundle เมื่อผลไม่ว่าง */
export function findSecretLeakFiles(files: { name: string; content: string }[]): string[] {
  return files.filter((f) => SECRET_PATTERNS.some((p) => p.test(f.content))).map((f) => f.name);
}

/** ลบไฟล์เก่าเกิน BACKUP_RETAIN ตาม suffix (เรียงตาม mtime ใหม่สุดก่อน) */
export function applyRetention(dir: string, suffix: string, keep: number): string[] {
  if (!fs.existsSync(dir)) return [];
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(suffix))
    .map((f) => ({ f, mtime: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  const removed: string[] = [];
  for (const { f } of files.slice(keep)) {
    try {
      fs.unlinkSync(path.join(dir, f));
      removed.push(f);
    } catch {
      // ข้ามไฟล์ที่ลบไม่ได้
    }
  }
  return removed;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** เกณฑ์เตือน backup ค้าง — 1 วัน + 2 ชม. เผื่อเวลาเครื่องหลับ/backup ช้ากว่ากำหนด */
export const BACKUP_STALE_AFTER_HOURS = 26;

export interface BackupStatus {
  /** เวลาของไฟล์ .sql.gz ที่ใหม่ที่สุด (null = ยังไม่เคยสำรอง) */
  lastBackupAt: string | null;
  /** อายุเป็นชั่วโมง (ปัดขึ้น) — null เมื่อยังไม่เคยสำรอง */
  ageHours: number | null;
  staleAfterHours: number;
  stale: boolean;
  never: boolean;
  count: number;
  schedule: { enabled: boolean; time: string };
}

/**
 * แปลงรายการไฟล์ backup เป็นคำตอบเดียวที่ UI/ตัวเฝ้าระวังใช้ตัดสินได้
 *
 * แยกเป็นฟังก์ชันบริสุทธิ์เพราะ "เงียบ" คือโหมดพังที่อันตรายที่สุดของ backup:
 * ถ้า backup หยุดแล้วไม่มีใครรู้ เท่ากับไม่มี backup — และเทสต์ขอบเวลา
 * (26 ชม.พอดี / เกิน 1 ms) ต้องทำได้โดยไม่ต้องสร้างไฟล์จริง
 */
export function computeBackupStatus(
  backups: { file: string; size: number; date: string }[],
  schedule: { enabled: boolean; time: string },
  nowMs: number
): BackupStatus {
  const times = backups
    .map((b) => Date.parse(b.date))
    .filter((t) => Number.isFinite(t));
  if (times.length === 0) {
    return {
      lastBackupAt: null,
      ageHours: null,
      staleAfterHours: BACKUP_STALE_AFTER_HOURS,
      stale: true,
      never: true,
      count: 0,
      schedule,
    };
  }
  const newest = Math.max(...times);
  const ageMs = Math.max(0, nowMs - newest);
  return {
    lastBackupAt: new Date(newest).toISOString(),
    ageHours: Math.ceil(ageMs / (60 * 60 * 1000)),
    staleAfterHours: BACKUP_STALE_AFTER_HOURS,
    stale: ageMs > BACKUP_STALE_AFTER_HOURS * 60 * 60 * 1000,
    never: false,
    count: backups.length,
    schedule,
  };
}


function dbCredentials(): { user: string; db: string } {
  try {
    const u = new URL(DB_URL);
    return {
      user: decodeURIComponent(u.username),
      db: decodeURIComponent(u.pathname.replace(/^\//, '')),
    };
  } catch {
    return { user: 'sovereign', db: 'sovereign' };
  }
}

function isSafeBackupName(file: string): boolean {
  if (!file || path.basename(file) !== file || file.includes('..')) return false;
  // รองรับทั้งรูปแบบใหม่ (.sql.gz.enc) และไฟล์เก่าที่ไม่ได้เข้ารหัส (.sql.gz)
  return file.endsWith('.sql.gz') || file.endsWith('.sql.gz' + BACKUP_ENC_SUFFIX);
}

/**
 * ข้อผิดพลาดที่ "ผู้เรียก" เป็นคนก่อ (ชื่อไฟล์ผิดรูป/ไฟล์ไม่มี) — ต้องตอบ 400/404
 * ไม่ใช่ 500 ซึ่งอ่านว่าเซิร์ฟเวอร์พังและทำให้เครื่องมือ/คนกด retry ซ้ำโดยไม่จำเป็น
 */
export class BackupRequestError extends Error {
  constructor(message: string, readonly status: 400 | 404) {
    super(message);
    this.name = 'BackupRequestError';
  }
}

// ── Restore journal ────────────────────────────────────────────────────────
// เก็บประวัติการกู้คืนเป็นไฟล์ JSONL ข้าง backup ไม่ใช่ใน DB เพราะการกู้คืนคือการ
// "แทนที่ฐานข้อมูลทั้งก้อน" — audit row ที่เพิ่งเขียนมีสิทธิ์ถูก dump รุ่นเก่าทับหายไป
const RESTORE_JOURNAL_FILE = 'restore-history.jsonl';
/** เพดานรายการที่เก็บ — ไฟล์เล็กมาก (รายการละ ~200 ไบต์) แต่ไม่ควรโตตลอดไป */
export const RESTORE_JOURNAL_MAX = 50;

export interface RestoreJournalEntry {
  at: string;
  file: string;
  ok: boolean;
  status: number;
  error?: string;
  userId?: string | null;
  ip?: string | null;
}

function restoreJournalPath(): string {
  return path.join(BACKUP_DIR, RESTORE_JOURNAL_FILE);
}

/** ต่อท้ายประวัติการกู้คืน — best-effort: เขียน log ไม่ได้ต้องไม่ทำให้ผลลัพธ์ของ restore เปลี่ยน */
export function appendRestoreJournal(entry: RestoreJournalEntry): void {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const file = restoreJournalPath();
    fs.appendFileSync(file, JSON.stringify(entry) + '\n');
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim() !== '');
    if (lines.length > RESTORE_JOURNAL_MAX) {
      fs.writeFileSync(file, lines.slice(-RESTORE_JOURNAL_MAX).join('\n') + '\n');
    }
  } catch (err) {
    console.error('[backup] append restore journal failed:', (err as Error).message);
  }
}

/** อ่านประวัติการกู้คืนล่าสุด (ใหม่สุดก่อน) — บรรทัดที่เสียหายถูกข้าม ไม่ทำให้ทั้งรายการล้ม */
export function readRestoreJournal(limit = 10): RestoreJournalEntry[] {
  const file = restoreJournalPath();
  if (!fs.existsSync(file)) return [];
  try {
    const take = Math.max(1, Math.min(Number.isFinite(limit) ? limit : 10, RESTORE_JOURNAL_MAX));
    const entries: RestoreJournalEntry[] = [];
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (line.trim() === '') continue;
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object' && typeof parsed.file === 'string') entries.push(parsed);
      } catch {
        // บรรทัดเสีย (เขียนค้าง/ไฟล์ถูกแก้) — ข้าม
      }
    }
    return entries.slice(-take).reverse();
  } catch {
    return [];
  }
}

/** dump DB เป็น .sql.gz — พยายามใช้ pg_dump ในเครื่องก่อน ถ้าไม่มีค่อยใช้ docker exec */
async function dumpDatabase(): Promise<Buffer> {
  try {
    const { stdout } = await execFileAsync('pg_dump', [DB_URL], {
      maxBuffer: 1024 * 1024 * 1024, // 1GB
      timeout: 180000,
    });
    return gzipSync(stdout);
  } catch (err) {
    console.warn('Local pg_dump failed, trying docker exec:', (err as Error).message);
    const { user, db } = dbCredentials();
    const { stdout } = await execFileAsync(
      'docker',
      ['exec', DB_CONTAINER, 'pg_dump', '-U', user, '-d', db],
      { maxBuffer: 1024 * 1024 * 1024, timeout: 180000 }
    );
    return gzipSync(stdout);
  }
}

/** restore จาก .sql.gz — psql ในเครื่องก่อน ค่อย fallback docker */
async function restoreDatabase(sql: string): Promise<void> {
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('psql', [DB_URL], { stdio: ['pipe', 'ignore', 'inherit'] });
      child.stdin.write(sql);
      child.stdin.end();
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`psql exited with code ${code}`))));
    });
  } catch (err) {
    console.warn('Local psql failed, trying docker exec:', (err as Error).message);
    const { user, db } = dbCredentials();
    await new Promise<void>((resolve, reject) => {
      const child = spawn('docker', ['exec', '-i', DB_CONTAINER, 'psql', '-U', user, '-d', db], {
        stdio: ['pipe', 'ignore', 'inherit'],
      });
      child.stdin.write(sql);
      child.stdin.end();
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`docker psql exited with code ${code}`))));
    });
  }
}

class BackupService {
  listBackups(): { file: string; size: number; date: string }[] {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    return fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.sql.gz') || f.endsWith('.sql.gz' + BACKUP_ENC_SUFFIX))
      .map((f) => {
        const st = fs.statSync(path.join(BACKUP_DIR, f));
        return { file: f, size: st.size, date: st.mtime.toISOString() };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  async createBackup(): Promise<{ file: string; size: number }> {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const now = new Date();
    const file = `sovereign_backup_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
      now.getHours()
    )}${pad(now.getMinutes())}${pad(now.getSeconds())}.sql.gz`;
    const gz = await dumpDatabase();
    // เข้ารหัสก่อนแตะดิสก์เสมอ (ค่าเริ่มต้นเปิด) — ไฟล์ที่ตกลงดิสก์แล้วคือข้อมูลที่อาจถูกลอกไป
    let payload = gz;
    let name = file;
    if (isBackupEncryptionEnabled()) {
      const key = loadOrCreateBackupKey();
      payload = encryptBackupBuffer(gz, key);
      name = file + BACKUP_ENC_SUFFIX;
      console.log(`🔐 Backup key fingerprint: ${backupKeyFingerprint(key)}`);
    } else {
      console.warn('⚠️ BACKUP_ENCRYPT=off — backup เก็บเป็นไฟล์อ่านได้ (ไม่แนะนำ)');
    }
    fs.writeFileSync(path.join(BACKUP_DIR, name), payload);
    console.log(`💾 Backup created: ${name} (${(payload.length / 1024 / 1024).toFixed(2)} MB)`);
    await this.createStateBundle();
    return { file: name, size: payload.length };
  }

  /** bundle ไฟล์ state (data/*.json + .env) เก็บคู่กับ DB dump — กัน state หายเวลา container recreate */
  async createStateBundle(): Promise<{ file: string; size: number } | null> {
    const files = collectStateFiles(process.cwd());
    // เกราะ F1 (27/9/69): เจอลาย secret = งดสร้าง state bundle แล้วรายงาน (DB dump ไม่ล้มตาม)
    const leaked = findSecretLeakFiles(files);
    if (leaked.length > 0) {
      console.error(`⛔ [F1-guard] state bundle มี secret — งดสร้าง bundle: ${leaked.join(', ')}`);
      return null;
    }
    if (files.length === 0) return null;
    const file = stateBundleName(new Date());
    const gz = gzipSync(
      JSON.stringify({ at: new Date().toISOString(), files }, null, 2),
      { level: 9 }
    );
    fs.writeFileSync(path.join(BACKUP_DIR, file), gz);
    console.log(`🗃️ State bundle: ${file} (${files.length} ไฟล์, ${(gz.length / 1024).toFixed(1)} KB)`);
    const removedSql = applyRetention(BACKUP_DIR, '.sql.gz', BACKUP_RETAIN)
      .concat(applyRetention(BACKUP_DIR, '.sql.gz' + BACKUP_ENC_SUFFIX, BACKUP_RETAIN));
    const removedState = applyRetention(BACKUP_DIR, '.json.gz', BACKUP_RETAIN);
    if (removedSql.length || removedState.length) {
      console.log(`🧹 Retention: ลบไฟล์เก่า ${removedSql.length} sql.gz + ${removedState.length} state (เก็บ ${BACKUP_RETAIN} ล่าสุด)`);
    }
    return { file, size: gz.length };
  }

  async restoreBackup(file: string): Promise<void> {
    if (!isSafeBackupName(file)) throw new BackupRequestError('Invalid backup file name', 400);
    const filePath = path.join(BACKUP_DIR, file);
    if (!fs.existsSync(filePath)) throw new BackupRequestError('Backup file not found', 404);
    // ไฟล์เก่า (.sql.gz) ยังกู้ได้ — ไฟล์ใหม่ (.sql.gz.enc) ต้องมีกุญแจตัวเดียวกับตอนสร้าง
    // ระบุชนิดเป็น Buffer เอง — readFileSync คืน NonSharedBuffer ซึ่งแคบกว่า
    // ผลลัพธ์ของ decryptBackupBuffer (Buffer) ⇒ ปล่อยให้ infers เองจะได้ TS2322
    let raw: Buffer = fs.readFileSync(filePath);
    if (file.endsWith(BACKUP_ENC_SUFFIX)) {
      raw = decryptBackupBuffer(raw, loadOrCreateBackupKey());
    }
    const sql = gunzipSync(raw).toString('utf-8');
    await restoreDatabase(sql);
    console.log(`♻️ Restored from backup: ${file}`);
  }

  deleteBackup(file: string): void {
    if (!isSafeBackupName(file)) throw new Error('Invalid backup file name');
    const filePath = path.join(BACKUP_DIR, file);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }

  /** สรุปความสดของ backup ล่าสุด — ใช้ทั้งหน้า /backup และตัวเฝ้าระวัง */
  status(nowMs: number = Date.now()): BackupStatus {
    return computeBackupStatus(this.listBackups(), this.getSchedule(), nowMs);
  }

  getSchedule(): { enabled: boolean; time: string } {
    try {
      const raw = JSON.parse(fs.readFileSync(SCHEDULE_FILE, 'utf-8'));
      return { enabled: !!raw.enabled, time: raw.time || '02:00' };
    } catch {
      // ไม่มี schedule.json = เปิด backup รายวันอัตโนมัติ 02:00 (กันลืมตั้ง)
      return { enabled: true, time: '02:00' };
    }
  }

  setSchedule(enabled: boolean, time: string): void {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    fs.writeFileSync(SCHEDULE_FILE, JSON.stringify({ enabled, time }, null, 2));
  }

  startScheduler() {
    cron.schedule('* * * * *', () => {
      this.checkSchedule().catch((err) => console.error('Backup scheduler error:', err));
    });
    console.log('💾 Backup Scheduler started (checks every minute)');
  }

  private async checkSchedule(): Promise<void> {
    const sched = this.getSchedule();
    if (!sched.enabled) return;

    const now = new Date();
    const current = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

    // catch-up window (แก้ 27/9): เทียบนาทีเป๊ะเดิมทำให้ "นาที 02:00 ถูกข้ามทั้งวัน" เมื่อเครื่อง
    // หลับ/นาฬิกา VM เหลื่อมหลัง resume → สาย backup ภายในตายเงียบ ๆ (เคสจริง 22–26/9:
    // marker หยุดที่ 22/9 ทั้งที่ task ภายนอก 03:00 ปกติ) — ตอนนี้: เลยเวลาแล้วและยังไม่มี
    // marker ของวันนี้ = สร้างทันที (รอได้ถึง 6 ชม. กันยิงตอนเที่ยงคืนเผื่อเวลาเครื่องปลุกช้า)
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const schedMin = toMin(sched.time);
    const inCatchUpWindow = nowMin >= schedMin && nowMin < schedMin + 6 * 60;
    if (!inCatchUpWindow) return;

    // กันการยิงซ้ำภายในวันเดียว
    const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const marker = path.join(BACKUP_DIR, `last_backup_${today}.marker`);
    if (fs.existsSync(marker)) return;

    await this.createBackup();
    fs.writeFileSync(marker, current);
  }
}

export const backupService = new BackupService();

export const BACKUP_ENC_SUFFIX = '.enc';
const ENC_MAGIC = Buffer.from('SOBACK1', 'ascii');
const ENC_IV_BYTES = 12;
const ENC_TAG_BYTES = 16;

/** BACKUP_ENCRYPT=off = คงพฤติกรรมเดิม (ใช้เฉพาะตอนกู้ระบบที่ยังไม่มีกุญแจ) */
export function isBackupEncryptionEnabled(): boolean {
  return String(process.env.BACKUP_ENCRYPT || 'on').toLowerCase() !== 'off';
}

export function backupKeyPath(): string {
  return process.env.BACKUP_KEY_FILE || path.join(BACKUP_DIR, 'backup-key');
}

/** อ่านกุญแจเดิม หรือสร้างใหม่ (hex 64 ตัว = 32 ไบต์) — ไฟล์เสียรูปต้อง throw ไม่ใช่สร้างทับ */
export function loadOrCreateBackupKey(file: string = backupKeyPath()): Buffer {
  if (fs.existsSync(file)) {
    const hex = fs.readFileSync(file, 'utf8').trim();
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new Error(`backup key ผิดรูป (ต้องเป็น hex 64 ตัว): ${file}`);
    }
    return Buffer.from(hex, 'hex');
  }
  const key = randomBytes(32);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, key.toString('hex') + '\n', { mode: 0o600 });
  console.log(`🔐 สร้าง backup key ใหม่: ${file} (fingerprint ${backupKeyFingerprint(key)}) — คัดลอกไปเก็บแยกด้วย`);
  return key;
}

/** fingerprint สั้น ๆ ไว้ยืนยันว่ากุญแจตัวเดียวกัน (โชว์ใน log ได้ ไม่ใช่ความลับ) */
export function backupKeyFingerprint(key: Buffer): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 16);
}

/** ครอบ payload: MAGIC(7) | IV(12) | TAG(16) | CIPHERTEXT */
export function encryptBackupBuffer(payload: Buffer, key: Buffer): Buffer {
  if (key.length !== 32) throw new Error('backup key ต้องยาว 32 ไบต์');
  const iv = randomBytes(ENC_IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  return Buffer.concat([ENC_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
}

/** ถอดกลับ — ตรวจ MAGIC + auth tag (ไฟล์ถูกแก้แม้ 1 ไบต์ = throw) */
export function decryptBackupBuffer(buf: Buffer, key: Buffer): Buffer {
  const head = ENC_MAGIC.length + ENC_IV_BYTES + ENC_TAG_BYTES;
  if (buf.length <= head) throw new Error('ไฟล์ backup เข้ารหัสสั้นเกินไป');
  if (!buf.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC)) {
    throw new Error('ไม่ใช่ไฟล์ backup ที่เข้ารหัสด้วยระบบ này');
  }
  const iv = buf.subarray(ENC_MAGIC.length, ENC_MAGIC.length + ENC_IV_BYTES);
  const tag = buf.subarray(ENC_MAGIC.length + ENC_IV_BYTES, head);
  const data = buf.subarray(head);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}
