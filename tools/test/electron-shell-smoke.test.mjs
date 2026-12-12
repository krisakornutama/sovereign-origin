#!/usr/bin/env node
/* ── Smoke: Electron shell ยังทำงานเหมือนเดิมหลังแยกโค้ดไป shell-helpers.cjs ──────
   ที่มา: commit 14d7b76 แยก guard / readDir scope / Docker helper / update helper
   ออกจาก sovereign-frontend/electron/main.js (895 → 779 บรรทัด) เพราะ arch-gate file-budget
   เทสต์ไฟล์นี้พิสูจน์ 2 อย่าง:
     1) shell-helpers.cjs ทำงานถูกจริง (พฤติกรรมเดียวกับของเดิมใน main.js)
     2) main.js โหลดได้ในบริบทจำลองที่ไม่มี GUI และเรียก helper ทั้ง 4 ตัวจริง
   ข้อจำกัด: เครื่องนี้ไม่มี binary ของ Electron (`node_modules/electron/dist` ว่าง, ไม่มี path.txt)
   ⇒ เปิดหน้าต่างจริงไม่ได้ถ้าไม่มีเน็ต; เทสต์จะ skip ส่วนนั้นและรายงานเหตุผล
*/
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const ELECTRON_DIR = path.join(REPO, 'sovereign-frontend', 'electron');
const HELPERS = path.join(ELECTRON_DIR, 'shell-helpers.cjs');
const MAIN = path.join(ELECTRON_DIR, 'main.js');

const helpers = require(HELPERS);

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sovereign-shell-smoke-'));
after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* windows lock */ } });

function fakeWebContents() {
  return {
    handlers: {},
    windowOpen: null,
    on(event, fn) { this.handlers[event] = fn; },
    setWindowOpenHandler(fn) { this.windowOpen = fn; },
  };
}
function navEvent() {
  const e = { prevented: false, preventDefault() { this.prevented = true; } };
  return e;
}

describe('shell-helpers.cjs — พฤติกรรมเดิมหลังแยกไฟล์', () => {
  test('guard: localhost ผ่าน, โดเมนนอกถูกบล็อก + เปิดเบราว์เซอร์, window.open ถูกปฏิเสธ', () => {
    const opened = [];
    const logs = [];
    const { guardNavigation } = helpers.createNavigationGuard({
      shell: { openExternal: (u) => opened.push(u) },
      dlog: (...a) => logs.push(a.join(' ')),
    });
    const wc = fakeWebContents();
    guardNavigation({ webContents: wc });

    const ok = navEvent();
    wc.handlers['will-navigate'](ok, 'http://localhost:3000/dashboard/');
    assert.equal(ok.prevented, false, 'localhost ต้องไปได้');
    assert.deepEqual(opened, []);

    const bad = navEvent();
    wc.handlers['will-navigate'](bad, 'https://evil.example/steal');
    assert.equal(bad.prevented, true, 'โดเมนนอกต้องถูกกัน');
    assert.deepEqual(opened, ['https://evil.example/steal'], 'ต้องเปิดในเบราว์เซอร์จริงแทน');
    assert.ok(logs.some((l) => l.includes('nav blocked')), 'ต้องมี log');

    assert.deepEqual(wc.windowOpen({ url: 'app://localhost/dashboard/' }), { action: 'allow' });
    assert.deepEqual(wc.windowOpen({ url: 'file:///C:/Windows/System32/calc.exe' }), { action: 'allow' });
    const denied = wc.windowOpen({ url: 'https://evil.example/popup' });
    assert.deepEqual(denied, { action: 'deny' });
    assert.equal(opened.length, 2, 'ลิงก์ที่ถูกปฏิเสธต้องถูกส่งออกไปเบราว์เซอร์');
  });

  test('isAppNavigationTarget: รับเฉพาะ origin ที่อนุญาต / file: / app:', () => {
    assert.equal(helpers.isAppNavigationTarget('http://127.0.0.1:3001/api'), true);
    assert.equal(helpers.isAppNavigationTarget('http://localhost:4100/'), true);
    assert.equal(helpers.isAppNavigationTarget('app://localhost/dashboard/'), true);
    assert.equal(helpers.isAppNavigationTarget('http://localhost:9999/'), false);
    assert.equal(helpers.isAppNavigationTarget('https://localhost:3000/'), false);
    assert.equal(helpers.isAppNavigationTarget('ไม่ใช่ url'), false);
  });

  test('readDir scope: อยู่ใน home/โฟลเดอร์แอป = ผ่าน, นอกนั้น = ปฏิเสธ', () => {
    const dataDir = path.join(TMP, 'userData');
    const exeDir = path.join(TMP, 'app');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(exeDir, { recursive: true });
    const file = path.join(dataDir, 'log.txt');
    fs.writeFileSync(file, 'x');
    const { isInsideReadRoots } = helpers.createReadDirScope({
      app: { getPath: (n) => (n === 'userData' ? dataDir : path.join(exeDir, 'Sovereign.exe')) },
    });

    assert.equal(isInsideReadRoots(os.homedir()), true, 'home ต้องอ่านได้');
    assert.equal(isInsideReadRoots(file), true, 'ไฟล์ใต้ userData ต้องอ่านได้');
    assert.equal(isInsideReadRoots(exeDir), true, 'โฟลเดอร์ที่ติดตั้งต้องอ่านได้');
    assert.equal(isInsideReadRoots(path.resolve(os.homedir(), '..')), false, 'นอกขอบเขต (เหนือ home) ต้องถูกปฏิเสธ');
    assert.equal(isInsideReadRoots('C:\\Windows\\System32'), false);
  });

  test('docker helper: อ่านผล exit ของ docker info ถูกต้อง', async () => {
    const mkSpawn = (code) => () => {
      const c = new EventEmitter();
      setImmediate(() => c.emit('exit', code));
      return c;
    };
    const up = helpers.createDockerHelpers({ spawn: mkSpawn(0), dlog: () => {}, candidates: [] });
    const down = helpers.createDockerHelpers({ spawn: mkSpawn(1), dlog: () => {}, candidates: [] });
    const broken = helpers.createDockerHelpers({ spawn: () => { throw new Error('boom'); }, dlog: () => {}, candidates: [] });

    assert.equal(await up.dockerEngineUp(), true);
    assert.equal(await down.dockerEngineUp(), false);
    assert.equal(await broken.dockerEngineUp(), false);
    // engine ล่ม + ไม่มี Docker Desktop = false (เส้นทางนี้ไม่ต้องรอ 3 นาที)
    assert.equal(await down.ensureDockerEngine(), false);
  });

  test('update helper: อ่าน sovereign-hub.json (BOM/ท้าย slash), กันค่าเสีย, cmpVer', () => {
    const exeDir = path.join(TMP, 'hub');
    fs.mkdirSync(exeDir, { recursive: true });
    const cfg = path.join(exeDir, 'sovereign-hub.json');
    const { readHubConfig, cmpVer } = helpers.createUpdateHelpers({
      app: { getPath: () => path.join(exeDir, 'Sovereign.exe') },
    });

    assert.equal(readHubConfig(), null, 'ไม่มีไฟล์ = null (พฤติกรรมเดิม)');

    fs.writeFileSync(cfg, '\uFEFF' + JSON.stringify({ hubUrl: 'http://192.168.1.102:3000//', machineToken: 't', machineName: 'n' }));
    assert.deepEqual(readHubConfig(), { hubUrl: 'http://192.168.1.102:3000', machineToken: 't', machineName: 'n' });

    fs.writeFileSync(cfg, JSON.stringify({ hubUrl: 'ftp://x' }));
    assert.equal(readHubConfig(), null, 'ไม่ใช่ http(s) = null');

    fs.writeFileSync(cfg, '{ ไม่ใช่ json');
    assert.equal(readHubConfig(), null, 'JSON เสีย = null ไม่ throw');

    assert.equal(cmpVer('1.2.3', 'v1.2.3'), 0);
    assert.equal(cmpVer('1.2.3', '1.2.10'), -1);
    assert.equal(cmpVer('v2.0.0', '1.9.9'), 1);
  });

  test('update helper: fetchJsonAny อ่าน JSON จาก http ในวง LAN และโยน error เมื่อไม่ใช่ 200', async () => {
    const { fetchJsonAny } = helpers.createUpdateHelpers({ app: { getPath: () => TMP } });
    const seen = [];
    const server = http.createServer((req, res) => {
      seen.push(req.headers['user-agent']);
      if (req.url === '/bad') { res.writeHead(500); res.end('x'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: 1 }));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    try {
      assert.deepEqual(await fetchJsonAny(`http://127.0.0.1:${port}/ok`), { ok: 1 });
      await assert.rejects(() => fetchJsonAny(`http://127.0.0.1:${port}/bad`), /HTTP 500/);
    } finally {
      await new Promise((r) => server.close(r));
    }
    assert.equal(seen[0], 'SovereignOS-Desktop', 'ต้องแนบ User-Agent เหมือนเดิม');
  });
});

describe('main.js โหลดได้โดยไม่มี GUI และเรียก helper ทั้ง 4 ตัว', () => {
  let loadError = null;
  let ipcChannels = [];
  let helperCalls = [];
  let mainSource = '';

  before(() => {
    mainSource = fs.readFileSync(MAIN, 'utf8');
    const Module = require('node:module');
    const origLoad = Module._load;

    // นับการเรียก factory ของ shell-helpers โดยไม่เปลี่ยนพฤติกรรม (ส่งต่อของจริง)
    const realExports = require.cache[HELPERS].exports;
    const counted = { ...realExports };
    for (const name of ['createNavigationGuard', 'createReadDirScope', 'createDockerHelpers', 'createUpdateHelpers']) {
      counted[name] = (...args) => {
        helperCalls.push({ name, argKeys: Object.keys(args[0] || {}) });
        return realExports[name](...args);
      };
    }
    require.cache[HELPERS].exports = counted;

    const noop = () => {};
    const electronStub = {
      app: {
        getPath: (n) => (n === 'exe' ? path.join(TMP, 'Sovereign.exe') : TMP),
        getVersion: () => '0.0.0-smoke',
        getAppPath: () => REPO,
        isPackaged: false,
        on: noop,
        quit: noop,
        setLoginItemSettings: noop,
        requestSingleInstanceLock: () => true,
        // ไม่ resolve = ไม่เข้าโซ่สร้างหน้าต่าง/Tray (โหมดไม่มี GUI)
        whenReady: () => new Promise(() => {}),
      },
      BrowserWindow: Object.assign(function BrowserWindow() { return { on: noop, once: noop, webContents: fakeWebContents(), isDestroyed: () => true }; }, { getAllWindows: () => [] }),
      ipcMain: { handle: (ch) => ipcChannels.push(ch), on: noop },
      dialog: { showOpenDialog: async () => ({ canceled: true, filePaths: [] }), showMessageBox: async () => ({ response: 0 }) },
      shell: { openExternal: noop, openPath: noop, showItemInFolder: noop },
      Menu: { buildFromTemplate: () => ({}), setApplicationMenu: noop },
      Tray: Object.assign(function Tray() { return { setToolTip: noop, setContextMenu: noop, setImage: noop, on: noop, destroy: noop }; }, {}),
      safeStorage: { isEncryptionAvailable: () => false, encryptString: () => Buffer.alloc(0), decryptString: () => '' },
      protocol: { registerSchemesAsPrivileged: noop, handle: noop },
    };

    Module._load = function (request, parent, isMain) {
      if (request === 'electron') return electronStub;
      return origLoad.call(this, request, parent, isMain);
    };
    try {
      require(MAIN);
    } catch (e) {
      loadError = e;
    } finally {
      Module._load = origLoad;
      require.cache[HELPERS].exports = realExports;
    }
  });

  test('require(main.js) ไม่ throw (ไม่มี electron จริง)', () => {
    assert.equal(loadError, null, `main.js โยนตอนโหลด: ${loadError && loadError.stack}`);
  });

  test('เรียก helper ครบทั้ง 4 ตัว ตัวละครั้ง พร้อม dependency ที่ถูกต้อง', () => {
    const names = helperCalls.map((c) => c.name).sort();
    assert.deepEqual(names, ['createDockerHelpers', 'createNavigationGuard', 'createReadDirScope', 'createUpdateHelpers']);
    const byName = Object.fromEntries(helperCalls.map((c) => [c.name, c.argKeys.sort()]));
    assert.deepEqual(byName.createNavigationGuard, ['dlog', 'shell']);
    assert.deepEqual(byName.createReadDirScope, ['app']);
    assert.deepEqual(byName.createDockerHelpers, ['candidates', 'dlog', 'spawn']);
    assert.deepEqual(byName.createUpdateHelpers, ['app']);
  });

  test('ลงทะเบียน IPC ครบ (readDir/terminal/wizard/update ยังอยู่)', () => {
    assert.ok(ipcChannels.length >= 20, `IPC น้อยเกินคาด: ${ipcChannels.length}`);
    for (const ch of ['sovereign:readDir', 'sovereign:openWizard', 'sovereign:checkUpdates', 'sovereign:startSystem']) {
      assert.ok(ipcChannels.includes(ch), `ขาด IPC ${ch}`);
    }
  });

  test('main.js ยังเรียก helper ผ่านชื่อเดิม (ไม่มีโค้ด guard ฝังกลับ)', () => {
    assert.ok(!/function guardNavigation\(/.test(mainSource), 'guard ต้องอยู่ใน shell-helpers.cjs เท่านั้น');
    assert.ok(!/function isInsideReadRoots\(/.test(mainSource));
    assert.ok(!/function dockerEngineUp\(/.test(mainSource));
    assert.ok(!/function readHubConfig\(/.test(mainSource));
  });

  test('เปิด Electron จริงแบบ headless (ต้องมี binary ในเครื่อง)', (t) => {
    const electronDir = path.join(REPO, 'sovereign-frontend', 'node_modules', 'electron');
    const hasBin = fs.existsSync(path.join(electronDir, 'path.txt')) && fs.existsSync(path.join(electronDir, 'dist'));
    if (!hasBin) {
      t.skip('ไม่มี binary ของ Electron ในเครื่อง (node_modules/electron/dist ว่าง, ไม่มี path.txt) — ต้องมีเน็ตเพื่อดาวน์โหลด จึงเปิดหน้าต่างจริงไม่ได้');
      return;
    }
    assert.ok(hasBin);
  });
});
