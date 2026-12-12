// src/services/agent-workspace.service.ts
//
// Coding Agent Workspace — ตำแหน่งโปรเจ็ก + สิทธิ์จัดการไฟล์ + เทอร์มินัล
// กัน path traversal, กัน .env, กันคำสั่งอันตราย
import * as fs from 'fs';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const DEFAULT_PROJECT_PATH = process.env.CODING_PROJECT_PATH || 'E:/My work/Project Sovereign Origin';
const SETTINGS_FILE = path.join(__dirname, '..', '..', 'data', 'agent-workspace-settings.json');

export interface WorkspaceSettings {
  projectPath: string;
}

function loadSettings(): WorkspaceSettings {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      if (raw && typeof raw.projectPath === 'string' && raw.projectPath.trim()) {
        return { projectPath: raw.projectPath.trim() };
      }
    }
  } catch {
    /* ignore corrupted settings */
  }
  return { projectPath: DEFAULT_PROJECT_PATH };
}

export function getProjectPath(): string {
  return loadSettings().projectPath;
}

export function saveSettings(settings: WorkspaceSettings): WorkspaceSettings {
  const projectPath = String(settings?.projectPath || '').trim();
  if (!projectPath) throw new Error('projectPath is required');
  if (!fs.existsSync(projectPath)) throw new Error(`❌ path ไม่มีอยู่บนเครื่อง: ${projectPath}`);
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ projectPath }, null, 2), 'utf8');
  return { projectPath };
}

/** resolve path ให้อยู่ใต้ project root เสมอ — กัน path traversal + กัน .env */
export function safeResolve(relOrAbs: string): string {
  const root = path.resolve(getProjectPath());
  const target = path.resolve(root, String(relOrAbs || '.'));
  const normRoot = root.toLowerCase();
  const normTarget = target.toLowerCase();
  if (normTarget !== normRoot && !normTarget.startsWith(normRoot + path.sep)) {
    throw new Error(`❌ path อยู่นอกโปรเจ็กที่อนุญาต: ${target}`);
  }
  if (/\.env$/i.test(target)) throw new Error('❌ ห้ามอ่าน/แก้ไฟล์ .env');
  return target;
}

export interface FileEntry {
  name: string;
  path: string; // relative กับ project root
  type: 'file' | 'dir';
  size: number;
  mtime: string;
}

/** เปิดดูรายการไฟล์/โฟลเดอร์ในโปรเจ็ก (ไม่รวม node_modules/.git/dist) */
export function listFiles(relPath = ''): FileEntry[] {
  const dir = safeResolve(relPath);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error(`❌ ไม่ใช่โฟลเดอร์: ${dir}`);
  const root = path.resolve(getProjectPath());
  const entries: FileEntry[] = [];
  for (const name of fs.readdirSync(dir)) {
    if (['node_modules', '.git', 'dist', '.next', '.venv'].includes(name)) continue;
    const abs = path.join(dir, name);
    const stat = fs.statSync(abs);
    const rel = path.relative(root, abs).split(path.sep).join('/');
    entries.push({
      name,
      path: rel,
      type: stat.isDirectory() ? 'dir' : 'file',
      size: stat.isDirectory() ? 0 : stat.size,
      mtime: stat.mtime.toISOString(),
    });
  }
  return entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
}

/** อ่านเนื้อหาไฟล์ (กันไฟล์ใหญ่เกิน + กัน binary) */
export function readProjectFile(relPath: string): { content: string; truncated: boolean } {
  const target = safeResolve(relPath);
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) throw new Error(`❌ ไม่ใช่ไฟล์: ${relPath}`);
  const stat = fs.statSync(target);
  const MAX_BYTES = 300000;
  if (stat.size > MAX_BYTES) {
    const buf = fs.readFileSync(target);
    return { content: buf.subarray(0, MAX_BYTES).toString('utf8') + '\n… (ไฟล์ใหญ่ ตัดที่ 300KB)', truncated: true };
  }
  const buf = fs.readFileSync(target);
  if (buf.includes(0)) return { content: '(ไฟล์ binary — preview ไม่ได้)', truncated: true };
  return { content: buf.toString('utf8'), truncated: false };
}

// ────────────────────────────────────────────────────────────────────────────
// SEC-AUDIT-001 (11/12/69) — เปลี่ยนจาก blocklist เป็น allowlist
//
// เหตุผล: token ของผู้ใช้เก็บใน localStorage และ CSP ของหน้าเว็บเคยเปิด 'unsafe-eval'
// ⇒ ถ้ามี XSS จุดเดียว ผู้โจมตีเรียก endpoint นี้ได้เท่ากับมี shell บนเครื่อง
// blocklist (เดิมกันแค่ rm -rf / , shutdown …) กันคำสั่งที่คิดไม่ถึงไม่ได้เลย
// ตอนนี้: อนุญาตเฉพาะไบนารีที่ใช้พัฒนาจริง + ห้ามอักขระที่ใช้ต่อคำสั่ง และไม่ใช้ shell ตรง ๆ
// ────────────────────────────────────────────────────────────────────────────

/** ไบนารีที่อนุญาต (ตัด .exe/.cmd ทิ้งก่อนเทียบ) */
export const TERMINAL_ALLOWED_BINARIES = ['git', 'npm', 'node'] as const;

/** ซับคำสั่งที่อนุญาตต่อไบนารี — ค่า undefined = ไม่จำกัดซับคำสั่ง */
export const TERMINAL_ALLOWED_SUBCOMMANDS: Record<string, string[]> = {
  npm: ['run', 'test', 'ls', 'audit', 'ci'],
  node: ['--test', '--version', '-v'],
};

/**
 * อักขระที่ใช้ต่อ/แทรกคำสั่ง — ห้ามทั้งหมด เพราะเราไม่รู้ว่าจะรันผ่าน shell ตัวไหน
 * (รวม % และ ! ซึ่ง cmd.exe ขยายตัวแปร) ⇒ ต่อคำสั่ง/ฝังคำสั่งทำไม่ได้ตั้งแต่ชั้นนี้
 */
export const TERMINAL_FORBIDDEN_CHARS = /[;&|<>`$()\n\r%!]/;

/** ลายคำสั่งอันตรายเดิม — เก็บไว้เป็นชั้นที่สอง (allowlist ผ่านแล้วยังต้องไม่ตรงลายนี้) */
const DANGEROUS_PATTERNS = [
  /\.env/i,
  /rm\s+-rf\s+\//,
  /format\s+[a-z]:/i,
  /shutdown/i,
  /del\s+\/s/i,
  /rd\s+\/s/i,
  /net\s+user/i,
  /reg\s+(add|delete|update)/i,
  /taskkill\s+\/f\s*\/im\s+(explorer|winlogon|csrss|lsass|svchost)/i,
  /:\(\)\s*\{/,
];

/** แยกคำสั่งเป็น token แบบเคารพเครื่องหมายคำพูด — quote ที่ไม่ปิด = ผิดรูป */
export function tokenizeTerminalCommand(command: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  let quoted = false;
  for (const ch of String(command || '')) {
    if (quote) {
      if (ch === quote) { quote = null; } else { cur += ch; }
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; quoted = true; continue; }
    if (/\s/.test(ch)) {
      if (cur || quoted) { out.push(cur); cur = ''; quoted = false; }
      continue;
    }
    cur += ch;
  }
  if (quote) throw new Error('❌ เครื่องหมายคำพูดไม่ปิด');
  if (cur || quoted) out.push(cur);
  return out;
}

export type TerminalValidation =
  | { ok: true; binary: string; args: string[] }
  | { ok: false; reason: string };

/**
 * ตรวจคำสั่งก่อนรัน — pure function (ไม่แตะดิสก์ ไม่ spawn) ⇒ เทสต์ได้โดยไม่ต้องมีโปรเจ็ก
 * คืน {"ok":false, reason} แทนการ throw เพื่อให้ผู้เรียกเลือกตอบ 400 พร้อมเหตุผลได้
 */
export function validateTerminalCommand(command: string): TerminalValidation {
  const raw = String(command || '').trim();
  if (!raw) return { ok: false, reason: 'command is required' };
  if (TERMINAL_FORBIDDEN_CHARS.test(raw)) {
    return { ok: false, reason: '❌ ห้ามใช้อักขระต่อคำสั่ง (; & | < > ` $ ( ) %) — รันทีละคำสั่ง' };
  }
  if (DANGEROUS_PATTERNS.some((p) => p.test(raw))) {
    return { ok: false, reason: '❌ คำสั่งนี้ถูกบล็อกโดยระบบ (กันคำสั่งอันตราย)' };
  }
  let tokens: string[];
  try {
    tokens = tokenizeTerminalCommand(raw);
  } catch (err: any) {
    return { ok: false, reason: String(err?.message || 'คำสั่งผิดรูป') };
  }
  if (tokens.length === 0) return { ok: false, reason: 'command is required' };

  const binary = tokens[0].replace(/\.(exe|cmd|bat)$/i, '').toLowerCase();
  if (!(TERMINAL_ALLOWED_BINARIES as readonly string[]).includes(binary)) {
    return {
      ok: false,
      reason: `❌ ไม่อนุญาตคำสั่ง "${tokens[0]}" — ใช้ได้เฉพาะ: ${TERMINAL_ALLOWED_BINARIES.join(', ')}`,
    };
  }
  const args = tokens.slice(1);

  const allowedSubs = TERMINAL_ALLOWED_SUBCOMMANDS[binary];
  if (allowedSubs) {
    const sub = (args[0] || '').toLowerCase();
    const nodeRunsTools = binary === 'node' && /^tools[/\\][^\s]*$/.test(args[0] || '') && !args[0].includes('..');
    if (!allowedSubs.includes(sub) && !nodeRunsTools) {
      return {
        ok: false,
        reason: `❌ ไม่อนุญาต ${binary} "${args[0] || ''}" — อนุญาต: ${allowedSubs.join(', ')}${binary === 'node' ? ' หรือ node tools/<สคริปต์>' : ''}`,
      };
    }
  }

  // `node -e` / `--eval` รันโค้ดตรง ๆ = ข้าม allowlist ทั้งหมด
  if (binary === 'node' && args.some((a) => a === '-e' || a === '--eval' || a === '-p' || a === '--print')) {
    return { ok: false, reason: '❌ ไม่อนุญาตให้รันโค้ดด้วย node -e/--eval' };
  }

  return { ok: true, binary, args };
}

export interface TerminalResult {
  ok: boolean;
  output: string;
  cwd: string;
  timedOut?: boolean;
}

/** คำสั่งผ่านการตรวจแล้ว → ประกอบเป็นบรรทัดเดียว (token ปลอดอักขระต่อคำสั่งแล้ว) */
function toCommandLine(binary: string, args: string[]): string {
  const quote = (s: string) => (/[\s"]/.test(s) ? `"${s.replace(/"/g, '')}"` : s);
  return [binary, ...args.map(quote)].join(' ');
}

/** รันคำสั่งในเครื่อง (cwd = โปรเจ็ก) — ตรวจ allowlist ก่อน, timeout 60s */
export async function runTerminal(command: string): Promise<TerminalResult> {
  const check = validateTerminalCommand(command);
  if (!check.ok) throw new Error(check.reason);
  const cmd = toCommandLine(check.binary, check.args);
  const cwd = path.resolve(getProjectPath());
  const shell = process.platform === 'win32' ? (process.env.ComSpec || 'cmd.exe') : '/bin/sh';
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', cmd] : ['-c', cmd];
  try {
    const { stdout, stderr } = await execFileAsync(shell, args, { cwd, timeout: 60000, maxBuffer: 2 * 1024 * 1024, windowsHide: true });
    const output = [stdout, stderr].filter(Boolean).join('\n').trim();
    return { ok: true, output: output || '(ไม่มี output)', cwd };
  } catch (err: any) {
    if (err?.killed && err?.signal === 'SIGTERM') {
      return { ok: false, output: '⏱️ timeout 60 วินาที — คำสั่งถูกตัด', cwd, timedOut: true };
    }
    const stderr = String(err?.stderr || '').trim();
    const stdout = String(err?.stdout || '').trim();
    return { ok: false, output: [stdout, stderr].filter(Boolean).join('\n').trim() || String(err?.message || 'คำสั่งล้มเหลว'), cwd };
  }
}