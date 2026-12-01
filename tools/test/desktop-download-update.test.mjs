// tools/test/desktop-download-update.test.mjs — ATTEST-012
//
// downloadUpdate IPC handler tests with attestation verification
// แยกจาก desktop-shell-functions.test.mjs เพื่อไม่ให้โตเกิน file-budget 800 บรรทัด
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN = path.join(ROOT, 'sovereign-frontend', 'electron', 'main.js');
const att = require('../attest/document.mjs');

/** โหลด main.js ใน VM context — ใช้ร่วมกับ desktop-shell-functions.test.mjs */
function loadShell(opts = {}) {
  const stub = makeElectronStub(opts);
  const userData = opts.userData || fs.mkdtempSync(path.join(os.tmpdir(), 'sov-shell-'));
  stub.app.getPath = (k) => (opts.paths && opts.paths[k]) || userData;

  const expose = new Set(opts.expose || []);
  const src = fs.readFileSync(MAIN, 'utf8');
  const helpers = ['__mkwin', '__setWin', '__setSetupWin', '__setTray', '__setUpdateInfo'];
  const names = [...new Set([...expose, ...helpers])];
  const helperSrc = `
  function __mkwin() {
    return {
      once(){}, on(){}, show(){}, hide(){}, focus(){}, restore(){}, close(){},
      isMinimized: () => false, isDestroyed: () => false,
      loadURL: (u) => { __calls.loadURL.push(u); return Promise.resolve(); },
      loadFile: (f) => { __calls.loadFile.push(f); return Promise.resolve(); },
      webContents: { send: (ch, p) => __calls.sent.push([ch, p]), on(){} },
    };
  }
  function __setWin(w) { win = w; }
  function __setSetupWin(w) { setupWin = w; }
  function __setTray(t) { tray = t; }
  function __setUpdateInfo(u) { updateInfo = u; }
  `;
  const epilogue = `\n;__TEST__ = { ${names.map((n) => `${n}: typeof ${n} !== 'undefined' ? ${n} : undefined`).join(', ')} };`;
  const code = src + helperSrc + epilogue;

  const sandbox = {
    require: (id) => {
      if (id === 'electron') return stub.electron;
      if (typeof id === 'string' && id.startsWith('./')) {
        const rel = id.slice(2);
        const file = path.extname(rel)
          ? path.join(ROOT, 'sovereign-frontend/electron', rel)
          : path.join(ROOT, 'sovereign-frontend/electron', rel + '.js');
        return require(file);
      }
      return require(id);
    },
    console: opts.quiet ? { log() {}, error() {}, warn() {} } : console,
    __calls: stub.calls,
    process: { ...process, env: { ...process.env, ...(opts.env || {}) } },
    Buffer, setTimeout, clearTimeout, setInterval, clearInterval,
    URL, Promise, Date, Math, JSON, RegExp, Error, __dirname: path.dirname(MAIN),
    __filename: MAIN,
  };
  sandbox.global = sandbox;
  const vm = require('node:vm');
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'main.js' });

  return { ...stub, exports: sandbox.__TEST__ || {}, sandbox, userData };
}

/** Electron stub — ใช้ร่วมกับ desktop-shell-functions.test.mjs */
function makeElectronStub(opts = {}) {
  const calls = {
    openExternal: [], openPath: [], loadURL: [], loadFile: [],
    sent: [], dialogs: [], loginItem: null, quit: 0,
  };
  const handlers = new Map();   // ipcMain.handle
  let readyResolve;
  const readyPromise = new Promise((r) => { readyResolve = r; });

  const mkWin = () => ({
    once() {}, on() {}, show() {}, hide() {}, focus() {}, restore() {}, close() {},
    isMinimized: () => false, isDestroyed: () => false,
    loadURL: (u) => { calls.loadURL.push(u); return Promise.resolve(); },
    loadFile: (f) => { calls.loadFile.push(f); return Promise.resolve(); },
    webContents: { send: (ch, p) => calls.sent.push([ch, p]), on() {} },
  });

  const tray = { setToolTip() {}, setContextMenu(t) { calls.trayMenu = t; }, on() {} };

  const app = {
    isPackaged: opts.isPackaged ?? true,
    getVersion: () => opts.version || '1.1.1',
    getPath: (k) => (opts.paths && opts.paths[k]) || opts.userData || os.tmpdir(),
    getName: () => 'Sovereign OS',
    whenReady: () => readyPromise,
    on: (ev, fn) => { /* ignore */ },
    quit: () => { calls.quit++; },
    setLoginItemSettings: (s) => { calls.loginItem = s; },
    requestSingleInstanceLock: () => opts.lock !== false,
  };

  const electron = {
    app,
    BrowserWindow: class { constructor() { return mkWin(); } },
    ipcMain: {
      handle: (ch, fn) => handlers.set(ch, fn),
      on: () => {},
    },
    dialog: {
      showOpenDialog: async () => { calls.dialogs.push('open'); return opts.openResult || { canceled: true }; },
      showMessageBox: async () => { calls.dialogs.push('msg'); return { response: 0 }; },
    },
    shell: {
      openExternal: (u) => { calls.openExternal.push(u); },
      openPath: (p) => { calls.openPath.push(p); },
    },
    Menu: { buildFromTemplate: (t) => t },
    Tray: class { constructor() { return tray; } },
    safeStorage: {
      isEncryptionAvailable: () => opts.secure !== false,
      encryptString: (s) => Buffer.from('ENC|' + Buffer.from(String(s), 'utf8').toString('base64'), 'utf8'),
      decryptString: (b) => Buffer.from(String(b).slice(4), 'base64').toString('utf8'),
    },
  };
  return { electron, calls, handlers, app, tray, ready: () => readyResolve() };
}

/** เซิร์วิสปลอมสำหรับ HTTP server — ใช้ร่วมกับ desktop-shell-functions.test.mjs */
async function withServer(handler, fn) {
  const http = require('node:http');
  const srv = http.createServer(handler);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    return await fn(base);
  } finally {
    srv.closeAllConnections?.();
    await new Promise((r) => srv.close(r));
  }
}

/** ใบรับรองชั่วคราวสำหรับเทสต์ */
function signUpdate(signedBody, { tag = '1.2.0' } = {}) {
  const crypto = require('node:crypto');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const name = 'Sovereign-OS-' + tag + '-portable.exe';
  const sha256 = crypto.createHash('sha256').update(signedBody).digest('hex');
  const receiptBody = {
    v: 1, action: 'artifact.shipped', actor: 'release:v' + tag,
    artifact: { name, sha256, size: signedBody.length }, at: 1_700_000_000_000, prev: null,
    meta: { tag: 'v' + tag, minVersion: 'v' + tag },
  };
  const receipt = {
    v: 1, id: att.receiptId(receiptBody), keyId: 'release', publicKey: pem, body: receiptBody,
    sig: crypto.sign(null, Buffer.from(att.canonicalJson(receiptBody), 'utf8'), privateKey).toString('base64'),
  };
  const fingerprint = att.publicKeyFingerprint(pem);
  return {
    name,
    sha256,
    pin: { fingerprint, minVersion: null },
    doc: {
      v: 1, fingerprint, keyId: 'release', minVersion: 'v' + tag,
      artifacts: [{ name, sha256, size: signedBody.length, receiptId: receipt.id }],
      receipts: [receipt],
    },
  };
}

// ══════════════════════════════════════════════════════════════
//  downloadUpdate — ปฏิเสธไฟล์ที่ไม่ผ่านใบรับรองเสมอ
// ══════════════════════════════════════════════════════════════
describe('downloadUpdate — ปฏิเสธไฟล์ที่ไม่ผ่านใบรับรองเสมอ', () => {
  test('ยังไม่ได้ตรวจอัปเดต = บอกให้กดตรวจก่อน ไม่ดาวน์โหลดมั่ว', async () => {
    const { handlers, calls } = loadShell({});
    const r = await handlers.get('sovereign:downloadUpdate')(null);
    assert.equal(r.ok, false);
    assert.equal(calls.openPath.length, 0, 'ห้ามเปิดไฟล์อะไรเด็ดขาด');
  });

  test('มาจาก HUB + ใบรับรองถูกต้อง = ดาวน์โหลดแล้วเปิดตัวติดตั้งจริง', async () => {
    const body = Buffer.from('Sovereign desktop payload');
    const signed = signUpdate(body);
    await withServer((req, res) => {
      if (req.url.includes('/desktop-update/manifest')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ version: '1.2.0', asset: { name: signed.name, sha256: signed.sha256, size: body.length }, attestation: signed.doc }));
      }
      if (req.url.includes('/desktop-update/asset')) {
        res.writeHead(200, { 'Content-Length': body.length });
        return res.end(body);
      }
      res.writeHead(404); res.end();
    }, async (base) => {
      const exeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sov-dl1-'));
      fs.writeFileSync(path.join(exeDir, 'sovereign-hub.json'), JSON.stringify({ hubUrl: base }));
      const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sov-dlout1-'));
      const { handlers, calls } = loadShell({
        isPackaged: false,
        env: { SOVEREIGN_ATTEST_PIN: JSON.stringify(signed.pin) },
        paths: { exe: path.join(exeDir, 'app.exe'), downloads: dlDir }, quiet: true,
      });
      await handlers.get('sovereign:checkUpdates')(null);
      const r = await handlers.get('sovereign:downloadUpdate')(null);
      assert.equal(r.ok, true, 'ใบรับรองถูกต้อง = ต้องผ่าน: ' + r.message);
      assert.equal(calls.openPath.length, 1, 'ต้องเปิดตัวติดตั้งจริง 1 ครั้ง');
      assert.ok(calls.openPath[0].includes('1.2.0'), 'ชื่อไฟล์ต้องมีเวอร์ชัน');
    });
  });

  test('มาจาก HUB + ไฟล์ไม่ตรงใบรับรอง = ลบไฟล์ทิ้ง ไม่เปิด (fail-closed)', async () => {
    const body = Buffer.from('Sovereign desktop payload');
    const signed = signUpdate(body);
    const served = Buffer.from('Sovereign desktop Payload');
    await withServer((req, res) => {
      if (req.url.includes('/desktop-update/manifest')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ version: '1.2.0', asset: { name: signed.name, sha256: signed.sha256, size: body.length }, attestation: signed.doc }));
      }
      if (req.url.includes('/desktop-update/asset')) {
        res.writeHead(200, { 'Content-Length': served.length });
        return res.end(served);
      }
      res.writeHead(404); res.end();
    }, async (base) => {
      const exeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sov-dl2-'));
      fs.writeFileSync(path.join(exeDir, 'sovereign-hub.json'), JSON.stringify({ hubUrl: base }));
      const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sov-dlout2-'));
      const { handlers, calls } = loadShell({
        isPackaged: false,
        env: { SOVEREIGN_ATTEST_PIN: JSON.stringify(signed.pin) },
        paths: { exe: path.join(exeDir, 'app.exe'), downloads: dlDir }, quiet: true,
      });
      await handlers.get('sovereign:checkUpdates')(null);
      const r = await handlers.get('sovereign:downloadUpdate')(null);
      assert.equal(r.ok, false, 'แฮชไม่ตรง = ต้องปฏิเสธ');
      assert.match(r.message, /แฮช/, 'ต้องบอกเหตุผลชัด');
      assert.equal(calls.openPath.length, 0, 'ห้ามเปิดไฟล์ที่แฮชไม่ตรงเด็ดขาด');
      const leftovers = fs.existsSync(dlDir) ? fs.readdirSync(dlDir) : [];
      assert.equal(leftovers.length, 0, `ต้องลบไฟล์ทิ้ง เหลือ ${leftovers.join(',')}`);
    });
  });

  test('HUB ไม่ประกาศแฮชเลย = ปฏิเสธ (ไม่เดาให้ผ่าน)', async () => {
    const body = Buffer.from('payload');
    await withServer((req, res) => {
      if (req.url.includes('/desktop-update/manifest')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ version: '1.2.0', asset: { name: 'a.exe' } }));
      }
      if (req.url.includes('/desktop-update/asset')) { res.writeHead(200, { 'Content-Length': body.length }); return res.end(body); }
      res.writeHead(404); res.end();
    }, async (base) => {
      const exeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sov-dl3-'));
      fs.writeFileSync(path.join(exeDir, 'sovereign-hub.json'), JSON.stringify({ hubUrl: base }));
      const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sov-dlout3-'));
      const { handlers, calls } = loadShell({ paths: { exe: path.join(exeDir, 'app.exe'), downloads: dlDir }, quiet: true });
      await handlers.get('sovereign:checkUpdates')(null);
      const r = await handlers.get('sovereign:downloadUpdate')(null);
      assert.equal(r.ok, false, 'ไม่มีแฮชอ้างอิง = ต้องไม่อนุมัติ');
      assert.equal(calls.openPath.length, 0, 'ห้ามเปิดไฟล์');
      assert.equal(fs.readdirSync(dlDir).length, 0, 'ต้องลบไฟล์ทิ้ง');
    });
  });
});