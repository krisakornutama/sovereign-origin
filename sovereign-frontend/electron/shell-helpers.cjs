// shell-helpers.cjs — ตัวช่วยของ Electron main ที่แยกออกมาเพื่อให้ main.js อยู่ใต้เพดาน 800 บรรทัด
// (ด่าน arch-gate: ไฟล์ที่แก้ต้องไม่เกิน 800 บรรทัด) · พฤติกรรมเหมือนเดิมทุกจุด
//   1) ด่านนำทาง (SEC-AUDIT-001) — preload ถูก attach ทุกหน้าต่าง จึงต้องกันตั้งแต่ชั้นนำทาง
//   2) ขอบเขต readDir — home/โปรเจ็ก/โฟลเดอร์ติดตั้งเท่านั้น
//   3) Docker helpers — เปิด Docker Desktop แล้วรอ engine พร้อม
//   4) Update helpers — อ่าน sovereign-hub.json + GET JSON (http ใน LAN / https นอกวง)
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const httpTransport = require('http');

const APP_ORIGINS = new Set([
  'http://localhost:3000', 'http://127.0.0.1:3000',
  'http://localhost:4100', 'http://127.0.0.1:4100',
  'http://localhost:3001', 'http://127.0.0.1:3001',
]);

function isAppNavigationTarget(raw) {
  try {
    const u = new URL(String(raw));
    if (u.protocol === 'file:' || u.protocol === 'app:') return true;
    return APP_ORIGINS.has(u.origin);
  } catch { return false; }
}

function createNavigationGuard({ shell, dlog }) {
  function openExternalSafely(url) {
    try {
      const u = new URL(String(url));
      if (u.protocol === 'http:' || u.protocol === 'https:') shell.openExternal(String(url));
    } catch { /* url ผิดรูป = ไม่เปิด */ }
  }
  function guardNavigation(w) {
    try {
      w.webContents.on('will-navigate', (e, url) => {
        if (isAppNavigationTarget(url)) return;
        e.preventDefault();
        dlog('nav blocked:', url);
        openExternalSafely(url);
      });
      w.webContents.setWindowOpenHandler(({ url }) => {
        if (isAppNavigationTarget(url)) return { action: 'allow' };
        dlog('window.open blocked:', url);
        openExternalSafely(url);
        return { action: 'deny' };
      });
    } catch (e) { dlog('guardNavigation failed:', e.message); }
  }
  return { guardNavigation, isAppNavigationTarget };
}

function createReadDirScope({ app }) {
  /** โฟลเดอร์ที่หน้าเว็บในแอปเปิดดูได้ — home ของผู้ใช้ + โปรเจ็ก + ที่ติดตั้งเท่านั้น */
  function readDirRoots() {
    const roots = [os.homedir(), process.env.CODING_PROJECT_PATH || 'E:\\My work\\Project Sovereign Origin'];
    try { roots.push(app.getPath('userData')); roots.push(path.dirname(app.getPath('exe'))); } catch { /* ก่อน app ready */ }
    return roots
      .filter((r) => { try { return !!r && fs.existsSync(r); } catch { return false; } })
      .map((r) => path.resolve(r));
  }
  function isInsideReadRoots(target) {
    const norm = path.resolve(target).toLowerCase();
    return readDirRoots().some((root) => {
      const r = root.toLowerCase();
      return norm === r || norm.startsWith(r + path.sep);
    });
  }
  return { readDirRoots, isInsideReadRoots };
}

function createDockerHelpers({ spawn, dlog, candidates }) {
  function dockerEngineUp() {
    return new Promise((resolve) => {
      try {
        const c = spawn('docker', ['info', '--format', 'ok'], { windowsHide: true, stdio: 'ignore' });
        c.on('exit', (code) => resolve(code === 0));
        c.on('error', () => resolve(false));
      } catch { resolve(false); }
    });
  }
  // ถ้า engine ยังไม่ขึ้น → เปิด Docker Desktop เอง แล้วรอได้สูงสุด ~3 นาที
  // หมายเหตุ: docker info สำเร็จ = pipe ขึ้นแล้ว แต่ engine อาจยัง init อยู่ → เช็คซ้ำหลังพักก่อนคืนค่า
  async function ensureDockerEngine() {
    const settled = async () => {
      if (!(await dockerEngineUp())) return false;
      await new Promise((r) => setTimeout(r, 6000));
      const ok = await dockerEngineUp();
      if (ok) dlog('autostart: engine settled');
      return ok;
    };
    if (await settled()) return true;
    const exe = (candidates || []).find((p) => { try { return !!p && fs.existsSync(p); } catch { return false; } });
    if (!exe) { dlog('autostart: docker engine down, Docker Desktop not found'); return false; }
    dlog('autostart: engine down — launching Docker Desktop:', exe);
    try { spawn(exe, [], { detached: true, windowsHide: true, stdio: 'ignore' }).unref(); } catch (e) { dlog('docker desktop spawn error', e.message); return false; }
    for (let tries = 0; tries < 60; tries++) {
      await new Promise((r) => setTimeout(r, 3000));
      if (await settled()) { dlog('autostart: docker engine up after', (tries + 1) * 3, 's'); return true; }
    }
    return false;
  }
  return { dockerEngineUp, ensureDockerEngine };
}

function createUpdateHelpers({ app }) {
  /** ไฟล์ sovereign-hub.json อยู่ข้าง exe — ไม่มี = พฤติกรรมเดิม (ถาม GitHub) */
  function readHubConfig() {
    try {
      const p = path.join(path.dirname(app.getPath('exe')), 'sovereign-hub.json');
      if (!fs.existsSync(p)) return null;
      // เผื่อไฟล์ถูกเขียนโดย PowerShell/โปรแกรมที่ใส่ BOM — JSON.parse กับ BOM จะโยน error
      const j = JSON.parse(String(fs.readFileSync(p, 'utf8')).replace(/^\uFEFF/, ''));
      const hubUrl = String(j.hubUrl || '').replace(/\/+$/, '');
      if (!/^https?:\/\//i.test(hubUrl)) return null;
      return { hubUrl, machineToken: String(j.machineToken || ''), machineName: String(j.machineName || '') };
    } catch { return null; }
  }
  /** GET JSON ได้ทั้ง http (ในวง LAN) และ https + แนบ header ได้ */
  function fetchJsonAny(url, headers = {}) {
    return new Promise((resolve, reject) => {
      const transport = String(url).startsWith('http:') ? httpTransport : https;
      const req = transport.get(url, { headers: { 'User-Agent': 'SovereignOS-Desktop', ...headers } }, (res) => {
        if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
        let d = ''; res.setEncoding('utf8'); res.on('data', (c) => { d += c; });
        res.on('error', reject);
        res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
      });
      req.on('error', reject);
    });
  }
  function fetchJson(url) {
    return fetchJsonAny(url, { Accept: 'application/vnd.github+json' });
  }
  function cmpVer(a, b) {
    const p = (s) => String(s).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
    const pa = p(a), pb = p(b);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1; }
    return 0;
  }
  return { readHubConfig, fetchJsonAny, fetchJson, cmpVer };
}

module.exports = { isAppNavigationTarget, createNavigationGuard, createReadDirScope, createDockerHelpers, createUpdateHelpers };
