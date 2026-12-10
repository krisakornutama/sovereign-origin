#!/usr/bin/env node
// tools/graphics/run-proof.mjs
// ตัวรันด่านพิสูจน์กราฟิกแบบคำสั่งเดียว (GRAPHICS-PROOF-003)
// เดิมต้องทำมือ 4 ขั้น: (1) เปิดตัวแพ็กพร้อม flag กัน throttle (2) สร้างบัญชีทดสอบ
// (3) โชว์หน้าต่าง Electron (4) รัน proof.mjs — หลงขั้นเดียวคือวัดไม่ได้หรือวัดแอปผิดตัว
//
// ตัวนี้ทำครบให้:
//   1) ตรวจ build-stamp ของตัวแพ็กเทียบ HEAD ก่อนทุกอย่าง — ตราไม่ตรง "หยุด" ไม่แตะแอป/บัญชี
//   2) ปิด Sovereign OS ตัวเก่าที่ค้างอยู่ (กัน single-instance lock + พอร์ต 9247 ชน)
//   3) เปิดตัวแพ็กด้วย flag กัน throttle + --remote-debugging-port=9247
//   4) สร้างบัญชี proofapp_* ชั่วคราว (ถ้าไม่มีไฟล์เซสชันที่ยังใช้ได้)
//   5) โชว์หน้าต่าง (ShowWindow SW_SHOWNOACTIVATE 9) แล้วรัน proof.mjs
//   6) จบแล้วลบบัญชีทดสอบ + ปิดแอปที่ตัวเองเปิด (ใส่ --keep-account/--keep-app ถ้าจะดูต่อ)
//
// ใช้:
//   node tools/graphics/run-proof.mjs
//   node tools/graphics/run-proof.mjs --app=<path exe> --cdp=http://127.0.0.1:9247
//   node tools/graphics/run-proof.mjs --skip-stamp        (วัดทั้งที่ตราไม่ตรง — ไม่แนะนำ)
//   node tools/graphics/run-proof.mjs --keep-account --keep-app
//
// exit: 0 = ด่านผ่าน · 1 = ด่านไม่ผ่าน/ตราประทับไม่ตรง · 2 = ตั้งค่า/เปิดแอปไม่ได้
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { checkStamp, readStamp, stampPathForExe } from './build-stamp.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const FRONT = path.join(ROOT, 'sovereign-frontend');
const SESSION = path.join(ROOT, '.freebuff', 'proof-session.json');
const CDP_DEFAULT = 'http://127.0.0.1:9247';
export const THROTTLE_FLAGS = [
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling',
  '--disable-features=CalculateNativeWinOcclusion',
];

const USAGE = `graphics-run — ตัวรันด่านพิสูจน์กราฟิกคำสั่งเดียว (GRAPHICS-PROOF-003)

ใช้: node tools/graphics/run-proof.mjs [options]

  --app=<exe>        ตัวแพ็กที่จะวัด (ค่าเริ่มต้น sovereign-frontend/dist-bundle/win-unpacked/Sovereign OS.exe)
  --cdp=<url>        ที่อยู่ CDP (ค่าเริ่มต้น http://127.0.0.1:9247)
  --port=<n>         พอร์ต remote debugging (ค่าเริ่มต้น 9247 = ท้าย --cdp)
  --skip-stamp       ข้ามด่าน build-stamp (วัดทั้งที่ตราไม่ตรง HEAD — ไม่แนะนำ)
  --keep-account     ไม่ลบบัญชีทดสอบตอนจบ (ค่าเริ่มต้นลบ)
  --keep-app         ไม่ปิดแอปตอนจบ (ค่าเริ่มต้นปิดเฉพาะแอปที่ตัวรันเปิดเอง)
  --help             แสดงข้อความนี้

exit: 0 = ผ่าน · 1 = ไม่ผ่าน (รวมตราประทับไม่ตรง) · 2 = เปิดแอป/ตั้งค่าไม่ได้`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseRunnerArgs(argv) {
  const args = {
    app: path.join(FRONT, 'dist-bundle', 'win-unpacked', 'Sovereign OS.exe'),
    cdp: CDP_DEFAULT,
    port: 9247,
    skipStamp: false,
    keepAccount: false,
    keepApp: false,
    help: false,
  };
  for (const raw of argv) {
    if (raw === '--help' || raw === '-h') { args.help = true; continue; }
    if (raw === '--skip-stamp') { args.skipStamp = true; continue; }
    if (raw === '--keep-account') { args.keepAccount = true; continue; }
    if (raw === '--keep-app') { args.keepApp = true; continue; }
    if (!raw.startsWith('--')) throw new Error(`ไม่รู้จักอาร์กิวเมนต์: ${raw}`);
    const eq = raw.indexOf('=');
    if (eq < 0) throw new Error(`ต้องใส่ค่าแบบ --key=value: ${raw}`);
    const key = raw.slice(2, eq);
    const value = raw.slice(eq + 1);
    if (key === 'app') args.app = path.resolve(value);
    else if (key === 'cdp') args.cdp = value;
    else if (key === 'port') args.port = Number(value);
    else throw new Error(`ไม่รู้จักตัวเลือก: --${key}`);
  }
  return args;
}

function gitOut(args, cwd) {
  const r = spawnSync('git', args, { cwd: cwd || ROOT, encoding: 'utf8' });
  return r.status === 0 ? String(r.stdout || '').trim() : null;
}

/** ตรวจตราประทับของตัวแพ็กเทียบ HEAD — คืน {ok, reasons, stamp, head, changed} */
export function verifyStampForApp(appExe) {
  const stamp = readStamp(appExe);
  const head = gitOut(['rev-parse', 'HEAD']);
  let changed = [];
  if (stamp && head && stamp.commit && String(stamp.commit).toLowerCase() !== String(head).toLowerCase()) {
    // ตรวจไม่ได้ (เช่น commit ปลอมที่ไม่มีใน repo) = null → ตัวตัดสินตีแดงแบบ fail-closed
    const diff = gitOut(['diff', '--name-only', `${stamp.commit}..${head}`]);
    changed = diff === null ? null : diff.split('\n').filter(Boolean);
  }
  const result = checkStamp(stamp, head, changed);
  return { ...result, stamp, head, changed };
}

function powershell(script, label) {
  const file = path.join(ROOT, '.freebuff', label);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, script);
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file], { encoding: 'utf8', timeout: 60000 });
  return { status: r.status ?? 1, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}

/** ปิด Sovereign OS ที่ค้างอยู่ทุกตัว (เฉพาะชื่อโปรเซสนี้) กัน lock/port ชนกับตัวใหม่ */
function killStaleApps() {
  const r = powershell(
    `Get-Process | Where-Object { $_.ProcessName -eq 'Sovereign OS' } | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue; Write-Output ("killed pid=" + $_.Id) }\n`,
    'proof003-kill.ps1',
  );
  return r;
}

function showWindows() {
  return powershell(
    [
      'Add-Type @"',
      'using System;',
      'using System.Runtime.InteropServices;',
      'public class WndR {',
      '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
      '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
      '}',
      '"@',
      "$found = $false",
      "Get-Process | Where-Object { ($_.ProcessName -eq 'electron' -or $_.ProcessName -eq 'Sovereign OS') -and $_.MainWindowHandle -ne 0 } | ForEach-Object { [WndR]::ShowWindow($_.MainWindowHandle, 9) | Out-Null; [WndR]::SetForegroundWindow($_.MainWindowHandle) | Out-Null; $found = $true }",
      'Write-Output "shown=$found"',
      '',
    ].join('\n'),
    'proof003-show.ps1',
  );
}

async function waitCdp(cdp, timeoutMs) {
  const end = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < end) {
    try {
      const res = await fetch(`${cdp.replace(/\/+$/, '')}/json/list`);
      if (res.ok) {
        const list = await res.json();
        if (list.some((t) => t.type === 'page')) return list;
      }
    } catch (e) {
      lastErr = e.message;
    }
    await sleep(800);
  }
  throw new Error(`รอ CDP ที่ ${cdp} ไม่ทัน (${lastErr || 'ไม่มีหน้าเว็บ'})`);
}

async function sessionUsable(args) {
  try {
    const s = JSON.parse(fs.readFileSync(SESSION, 'utf8'));
    if (!s.username || !s.password || !s.apiUrl) return false;
    const res = await fetch(`${String(s.apiUrl).replace(/\/+$/, '')}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: s.username, password: s.password }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function runNodeScript(file, extraArgs, timeoutMs) {
  const r = spawnSync(process.execPath, [file, ...(extraArgs || [])], { cwd: ROOT, encoding: 'utf8', timeout: timeoutMs || 300000 });
  return r;
}

function cleanupAccount() {
  if (!fs.existsSync(path.join(ROOT, '.freebuff', 'v6-cleanup.mjs'))) {
    console.log('[graphics-run] ไม่พบ .freebuff/v6-cleanup.mjs — ลบบัญชีทดสอบเองไม่ได้ โปรดลบ proofapp_* ด้วยมือ');
    return;
  }
  const r = runNodeScript(path.join(ROOT, '.freebuff', 'v6-cleanup.mjs'), []);
  console.log(`[graphics-run] ล้างบัญชีทดสอบ exit=${r.status ?? 'timeout'}`);
  if (r.stdout) console.log(String(r.stdout).trim());
  try { fs.rmSync(SESSION, { force: true }); } catch { /* ไม่มีไฟล์ก็ไม่เป็นไร */ }
}

async function main() {
  const args = parseRunnerArgs(process.argv.slice(2));
  if (args.help) { console.log(USAGE); return 0; }

  // 1) ด่านตราประทับก่อนแตะแอป/บัญชี — แพ็กเก่ากว่าต้องหยุด ไม่ใช่ไปวัดแล้วสรุปผิด
  const stampCheck = verifyStampForApp(args.app);
  const headShort = stampCheck.head ? stampCheck.head.slice(0, 7) : 'unknown';
  const stampShort = stampCheck.stamp && stampCheck.stamp.commit ? String(stampCheck.stamp.commit).slice(0, 7) : 'none';
  if (!stampCheck.ok) {
    console.log(`[graphics-run] หยุดที่ด่าน build-stamp: แพ็ก=${stampShort} HEAD=${headShort}`);
    for (const r of stampCheck.reasons) console.log(`  ✗ build-stamp: ${r}`);
    if (!args.skipStamp) {
      console.log('[graphics-run] ไม่เปิดแอป ไม่สร้างบัญชี — rebuild ด้วย npm run electron:build ที่ sovereign-frontend แล้วรันใหม่');
      console.log('[graphics-run] (หรือ --skip-stamp ถ้าตั้งใจวัดทั้งที่ตราไม่ตรง)');
      return 1;
    }
    console.log('[graphics-run] --skip-stamp: ข้ามด่านนี้ตามคำสั่ง ขอบคุณที่รู้ตัว');
  } else {
    console.log(`[graphics-run] build-stamp ผ่าน: แพ็ก=${stampShort} HEAD=${headShort} dirty=false`);
  }

  if (!fs.existsSync(args.app)) {
    console.error(`[graphics-run] ไม่พบตัวแพ็ก: ${args.app}`);
    return 2;
  }

  let child = null;
  let proofExit = 2;
  try {
    // 2) ปิดแอปเก่าที่อาจถือ lock/พอร์ตไว้
    const killed = killStaleApps();
    if (killed.out) console.log(`[graphics-run] ${killed.out.split('\n').join(' · ')}`);
    await sleep(1200);

    // 3) เปิดตัวแพ็กใหม่พร้อม flag กัน throttle
    const cdpPort = args.port || 9247;
    const childArgs = [`--remote-debugging-port=${cdpPort}`, '--disable-gpu-compositing', ...THROTTLE_FLAGS];
    console.log(`[graphics-run] เปิดแอป: ${args.app}`);
    child = spawn(args.app, childArgs, { cwd: path.dirname(args.app), detached: true, stdio: 'ignore' });
    child.unref();
    await waitCdp(args.cdp, 90000);

    // 4) บัญชีทดสอบ: ใช้เซสชันเดิมถ้าล็อกอินได้ ไม่งั้นสร้างใหม่
    if (!(await sessionUsable(args))) {
      console.log('[graphics-run] สร้างบัญชีทดสอบ proofapp_* ชั่วคราว…');
      const created = runNodeScript(path.join(ROOT, '.freebuff', 'proof-account.mjs'), []);
      if (created.status !== 0) {
        console.error(`[graphics-run] สร้างบัญชีไม่สำเร็จ exit=${created.status}\n${created.stderr || created.stdout || ''}`);
        return 2;
      }
    } else {
      console.log('[graphics-run] ใช้เซสชันบัญชีทดสอบเดิมที่ยังล็อกอินได้');
    }

    // 5) โชว์หน้าต่างกัน Electron ซ่อนหน้าต่างตัวเองแล้ว rAF ถูกพัก
    const shown = showWindows();
    console.log(`[graphics-run] โชว์หน้าต่าง: ${shown.out.split('\n').pop() || 'done'}`);
    await sleep(1500);

    // 6) รันด่าน
    console.log('[graphics-run] รันด่านกราฟิก (tools/graphics/proof.mjs)…');
    const stampFile = stampPathForExe(args.app);
    const proof = spawnSync(process.execPath, [
      path.join(ROOT, 'tools', 'graphics', 'proof.mjs'),
      `--cdp=${args.cdp}`,
      `--session=${SESSION}`,
      ...(fs.existsSync(stampFile) ? [`--stamp=${stampFile}`] : []),
    ], { cwd: ROOT, encoding: 'utf8', timeout: 600000 });
    if (proof.stdout) console.log(String(proof.stdout).trim());
    if (proof.stderr) console.log(String(proof.stderr).trim());
    proofExit = proof.status ?? 2;
    console.log(`[graphics-run] ด่านกราฟิก exit=${proofExit}`);
  } catch (err) {
    console.error(`[graphics-run] ${err.message}`);
    proofExit = 2;
  } finally {
    if (child && !args.keepApp) {
      console.log('[graphics-run] ปิดแอปที่เปิดเอง…');
      killStaleApps();
    } else if (args.keepApp) {
      console.log('[graphics-run] --keep-app: เปิดแอปค้างไว้ให้ดูต่อ');
    }
    if (!args.keepAccount) cleanupAccount();
    else console.log('[graphics-run] --keep-account: เก็บบัญชีทดสอบไว้ (อย่าลืมลบด้วย .freebuff/v6-cleanup.mjs)');
  }
  return proofExit === 0 ? 0 : proofExit === 1 ? 1 : 2;
}

// รันเป็น CLI เท่านั้น (เทสต์ import ฟังก์ชัน — ห้ามรัน main ตอนถูก import)
// process.argv[1] อาจเป็นพาธสัมพัทธ์ จึงเทียบทั้งชื่อไฟล์และพาธเต็ม
const __argv1 = process.argv[1] ? process.argv[1].replace(/\\/g, '/') : '';
const __isCli = __argv1 && (__argv1.endsWith('/run-proof.mjs') || import.meta.url.endsWith(__argv1));
if (__isCli) {
  main()
    .then((code) => process.exit(code))
    .catch((err) => {
      console.error(`[graphics-run] ${err.message}`);
      process.exit(2);
    });
}
