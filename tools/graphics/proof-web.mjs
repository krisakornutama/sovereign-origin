#!/usr/bin/env node
// tools/graphics/proof-web.mjs — ด่านพิสูจน์กราฟิกโหมดเว็บ (GRAPHICS-REPROVE-002)
// วัด 3 ระดับ x 2 ธีม + กฎ V8/V9/V11/V13/V16 บนเว็บที่กำลังรัน (http://127.0.0.1:3000)
// ใช้ตัวตัดสินตัวเดียวกับด่านแพ็ก Electron (proof-matrix.mjs: checkProof/cellVerdicts)
// และ Playwright/CDP ที่มีอยู่เท่านั้น ไม่เพิ่ม dependency
//
// ข้อเท็จจริงเว็บ: fxMotion.ts เปิด data-fx-motion เฉพาะ origin app: เว็บ http จึงไม่มี
// data-fx-motion (null) และแสงเฉียงหัวหน้า opacity:0 ตามกฎ not-fx — matrix คาดแบบนี้
// เมื่อ appOrigin:false (V9=null, แอนิเมชัน none, หัวหน้าไม่แสดง) ห้ามแกล้งตั้งค่าเอง
// prefers-reduced-motion บนเว็บเคารพ OS จึงบังคับเองทั้ง no-preference และ reduce
//
// ใช้: npm run verify:graphics:web
//      node tools/graphics/proof-web.mjs [--base=http://127.0.0.1:3000] [--session=<file>] [--out=<file>]
//      node tools/graphics/proof-web.mjs --check=docs/evidence/graphics-proof-web.json
// exit: 0=ผ่าน 1=ไม่ผ่าน 2=เปิดเบราว์เซอร์/ต่อเว็บไม่ได้
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { PROOF_VERSION, RULES, STATES, checkProof, cellVerdicts, summarize } from './proof-matrix.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const requireFromFrontend = createRequire(path.join(ROOT, 'sovereign-frontend', 'package.json'));
const { chromium } = requireFromFrontend('playwright-core');

const USAGE = `graphics-proof-web — ด่านพิสูจน์กราฟิกโหมดเว็บ (GRAPHICS-REPROVE-002)
ใช้: npm run verify:graphics:web
      node tools/graphics/proof-web.mjs [options]
  --base=<url>       origin ของเว็บ (ค่าเริ่มต้น http://127.0.0.1:3000)
  --session=<file>   ไฟล์ JSON {username,password,apiUrl} บัญชีทดสอบชั่วคราว
  --out=<file>       รายงาน JSON (ค่าเริ่มต้น docs/evidence/graphics-proof-web.json)
  --wait=<ms>        เวลารอโหลดแต่ละหน้า (ค่าเริ่มต้น 30000)
  --print            พิมพ์ JSON ทั้งฉบับ
  --check=<file>     ตรวจรายงานเก่า (ไม่เปิดเบราว์เซอร์) — 'reduce' / "no-preference" ผ่าน reducedMotion emulation
  --keep-session     ไม่ลบบัญชีทดสอบตอนจบ
  --help             แสดงข้อความนี้
exit: 0=ผ่าน 1=ไม่ผ่าน 2=เปิดเบราว์เซอร์/ต่อเว็บไม่ได้`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, '');

function parseArgs(argv) {
  const args = { base: 'http://127.0.0.1:3000', out: path.join(ROOT, 'docs/evidence/graphics-proof-web.json'), session: null, wait: 30000, print: false, check: null, keepSession: false, help: false };
  for (const raw of argv) {
    if (raw === '--help' || raw === '-h') { args.help = true; continue; }
    if (raw === '--print') { args.print = true; continue; }
    if (raw === '--keep-session') { args.keepSession = true; continue; }
    if (!raw.startsWith('--')) throw new Error(`ไม่รู้จักอาร์กิวเมนต์: ${raw}`);
    const eq = raw.indexOf('=');
    if (eq < 0) throw new Error(`ต้องใส่ --key=value: ${raw}`);
    const key = raw.slice(2, eq); const value = raw.slice(eq + 1);
    if (key === 'base') args.base = value.replace(/\/+$/, '');
    else if (key === 'out') args.out = path.resolve(value);
    else if (key === 'session') args.session = path.resolve(value);
    else if (key === 'wait') args.wait = Number(value);
    else if (key === 'check') args.check = path.resolve(value);
    else throw new Error(`ไม่รู้จักตัวเลือก: --${key}`);
  }
  return args;
}

const MEASURE = `(() => {
  const de = document.documentElement;
  const head = document.querySelector('.page-head');
  const cs = head ? getComputedStyle(head, '::before') : null;
  const bg = cs ? cs.backgroundImage : '';
  return {
    graphics: de.dataset.graphics || null, theme: de.dataset.theme || null,
    fx: de.getAttribute('data-fx-motion'),
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    headBefore: {
      display: cs ? cs.display : null, opacity: cs ? cs.opacity : null,
      animationName: cs ? cs.animationName : null,
      animationPlayState: cs ? cs.animationPlayState : null,
      backgroundImage: bg.slice(0, 240), hasGradient: /linear-gradient/.test(bg),
      backgroundPosition: cs ? cs.backgroundPosition : null,
    },
    hasMain: !!document.querySelector('main'), hasSidebar: !!document.querySelector('aside'),
    canvases: document.querySelectorAll('canvas').length,
  };
})()`;

const CSS_PROBE = `(() => {
  const sels = []; let keyframes = false;
  const walk = (rules) => { for (const r of rules || []) { if (r.selectorText) sels.push(r.selectorText); if (r.name === 'fx-v10-diag') keyframes = true; if (r.cssRules) walk(r.cssRules); } };
  for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch (e) {} }
  const text = sels.map((s) => s.replace(/["']/g, '').replace(/::/g, ':').replace(/\\s+/g, ' ').trim()).join('\\n');
  const has = (re) => re.test(text);
  return { rules: sels.length, keyframes,
    highHead: has(/html\\[data-graphics=high\\] [^,\\n]*\\.page-head:before/),
    mediumHead: has(/html\\[data-graphics=medium\\] [^,\\n]*\\.page-head:before/),
    lightHigh: has(/html\\[data-theme=light\\]\\[data-graphics=high\\] [^,\\n]*\\.page-head:before/),
    notFxOnGuard: has(/html:not\\(\\[data-fx-motion=on\\]\\) [^,\\n]*\\.page-head:before/) };
})()`;

const FORCE_VISIBLE = `(() => {
  try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); } catch (e) {}
  document.dispatchEvent(new Event('visibilitychange')); return 'forced-visible';
})()`;

const READ_MOTION_PANEL = `(() => {
  const el = document.querySelector('[data-shader-motion]');
  if (!el) return null;
  const row = (id) => { const r = document.querySelector('[data-motion-gate="' + id + '"]'); return r ? r.getAttribute('data-gate-value') : null; };
  const summary = document.querySelector('[data-shader-motion-summary]');
  const rect = el.getBoundingClientRect();
  return { state: el.getAttribute('data-shader-motion'), rectTop: Math.round(rect.top), hidden: document.hidden,
    reasons: (el.getAttribute('data-shader-motion-reasons') || '').split(',').filter(Boolean),
    speed: el.getAttribute('data-shader-motion-speed'),
    summary: summary ? summary.textContent.trim().slice(0, 160) : null,
    gates: { reduced: row('reduced'), battery: row('battery'), offscreen: row('offscreen'), quality: row('quality'), hidden: row('hidden') } };
})()`;

async function waitFor(fn, timeoutMs, label) {
  const end = Date.now() + timeoutMs; let last = null;
  while (Date.now() < end) { try { last = await fn(); } catch { last = null; } if (last) return last; await sleep(400); }
  throw new Error(`รอ "${label}" ไม่ทันภายใน ${timeoutMs} ms`);
}
async function rafBest(page) {
  let best = 0;
  for (let i = 0; i < 3; i += 1) {
    const n = await page.evaluate(() => new Promise((res) => {
      let c = 0; const t0 = performance.now();
      const timer = setTimeout(() => res(c), 5000);
      const tick = () => { c += 1; if (performance.now() - t0 >= 3000) { clearTimeout(timer); res(c); } else requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    })).catch(() => 0);
    best = Math.max(best, Number(n) || 0);
    if (best >= 8) break;
  }
  return best;
}
async function centerPanel(page) {
  let top = null;
  for (let i = 0; i < 6; i += 1) {
    top = await page.evaluate(`(() => { const el = document.querySelector('[data-shader-motion]'); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); if (Math.abs(r.top) > 600) window.scrollTo(0, Math.max(0, window.scrollY + r.top - 400)); return Math.round(el.getBoundingClientRect().top); })()`);
    await sleep(500);
    const now = await page.evaluate(`(() => { const el = document.querySelector('[data-shader-motion]'); return el ? Math.round(el.getBoundingClientRect().top) : null; })()`);
    if (now !== null) top = now;
    if (top !== null && Math.abs(top) < 500) return top;
  }
  return top;
}
async function gotoPanel(page, base, waitMs) {
  await page.goto(`${base}/settings/`, { waitUntil: 'domcontentloaded', timeout: waitMs });
  await waitFor(async () => page.evaluate(`!!document.querySelector('[data-shader-motion]')`), waitMs, 'แผงใน Settings');
}
function httpOk(url) {
  return new Promise((resolve) => { const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode < 500); }); req.setTimeout(5000, () => { req.destroy(); resolve(false); }); req.on('error', () => resolve(false)); });
}
async function ensureSession(args) {
  const sessionFile = args.session || path.join(ROOT, '.freebuff', 'proof-session.json');
  if (fs.existsSync(sessionFile)) {
    try {
      const s = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
      const apiUrl = String(s.apiUrl || 'http://127.0.0.1:3001').replace(/\/+$/, '');
      const res = await fetch(`${apiUrl}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: s.username, password: s.password }) });
      if (res.ok) return { file: sessionFile, created: false, session: s };
    } catch {}
  }
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/graphics/proof-account.mjs')], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
  if (r.status !== 0) throw new Error(`สร้างบัญชีทดสอบไม่สำเร็จ exit=${r.status} ${String(r.stderr || r.stdout || '').slice(0, 400)}`);
  return { file: sessionFile, created: true, session: JSON.parse(fs.readFileSync(sessionFile, 'utf8')) };
}
async function login(page, session) {
  const apiUrl = String(session.apiUrl || 'http://127.0.0.1:3001').replace(/\/+$/, '');
  const res = await fetch(`${apiUrl}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: session.username, password: session.password }) });
  if (!res.ok) throw new Error(`ล็อกอินไม่สำเร็จ: HTTP ${res.status}`);
  const body = await res.json();
  const token = body.token || body.accessToken || (body.data && body.data.token) || null;
  if (!token) throw new Error('ผลล็อกอินไม่มี token');
  const user = body.user || (body.data && body.data.user) || null;
  const auth = JSON.stringify({ state: { token, isAuthenticated: true, user, mfaRequired: false, mustChangePassword: false }, version: 0 });
  const effectiveApi = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(page.url()) ? new URL(page.url()).origin : apiUrl;
  await page.evaluate((d) => { localStorage.setItem('sovereign-auth', d.auth); localStorage.setItem('sovereign-api-url', d.apiUrl); localStorage.removeItem('sovereign-fx-motion'); localStorage.removeItem('sovereign-perf-accepted'); sessionStorage.removeItem('sovereign-perf-hint-dismissed'); }, { auth, apiUrl: effectiveApi });
}
function cleanupAccount() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/graphics/proof-cleanup.mjs')], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
  return r.status === 0;
}
async function probeHidden(page) {
  const out = { attr: null, paused: null, pausedFx: null, fxPlayState: null, fxAnimation: null, restored: null };
  await page.evaluate(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); return 'forced-hidden'; })()`);
  await sleep(700);
  const hidden = await page.evaluate(`(() => { const head = document.querySelector('.page-head'); const cs = head ? getComputedStyle(head, '::before') : null; const fx = document.querySelector('.ping-dot, .live-dot, .fx-scan, .hud-brackets'); const fcs = fx ? getComputedStyle(fx, '::after') : null; const fcs2 = fx ? getComputedStyle(fx) : null; const pick = fcs && fcs.animationName && fcs.animationName !== 'none' ? fcs : fcs2; return { attr: document.documentElement.getAttribute('data-app-hidden'), playState: cs ? cs.animationPlayState : null, fxPlayState: pick ? pick.animationPlayState : null, fxAnimation: pick ? pick.animationName : null }; })()`);
  out.attr = hidden.attr; out.paused = hidden.playState === 'paused'; out.fxPlayState = hidden.fxPlayState; out.fxAnimation = hidden.fxAnimation; out.pausedFx = hidden.fxPlayState === 'paused';
  await page.evaluate(FORCE_VISIBLE); await sleep(700);
  out.restored = await page.evaluate(`document.documentElement.getAttribute('data-app-hidden') === null`);
  return out;
}
async function probeOffscreen(page, base, waitMs) {
  await page.goto(`${base}/hover-cards/`, { waitUntil: 'domcontentloaded', timeout: waitMs });
  await waitFor(async () => page.evaluate(`document.querySelectorAll('canvas').length`), waitMs, 'canvas ของ /hover-cards/').catch(() => null);
  await sleep(1200);
  const v = await page.evaluate(`(() => ({ canvases: document.querySelectorAll('canvas').length, reducedAttr: document.querySelector('[data-reduced-motion]')?.getAttribute('data-reduced-motion') ?? null }))()`);
  return { page: '/hover-cards/', canvases: v.canvases, reducedAttr: v.reducedAttr };
}
async function probeMotionPanel(page, base, waitMs) {
  await gotoPanel(page, base, waitMs);
  const read = () => page.evaluate(READ_MOTION_PANEL);
  const out = { page: '/settings/' };
  await page.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'สูง'); if (b) b.click(); return 'high'; })()`);
  await centerPanel(page); await page.evaluate(FORCE_VISIBLE); await sleep(900);
  out.machine = await page.evaluate(`(() => { const mq = matchMedia('(prefers-reduced-motion: reduce)'); const el = document.querySelector('[data-shader-motion]'); const br = document.querySelector('[data-motion-gate="battery"]'); return { systemReducedMotion: mq.matches, documentHidden: document.hidden, visibilityState: document.visibilityState, panelState: el ? el.getAttribute('data-shader-motion') : null, panelReasons: el ? (el.getAttribute('data-shader-motion-reasons') || '').split(',').filter(Boolean) : null, batteryGate: br ? br.getAttribute('data-gate-value') : null, batteryDetail: br ? br.textContent.trim().slice(0, 160) : null }; })()`);
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await centerPanel(page); await page.evaluate(FORCE_VISIBLE); await sleep(1500);
  out.baseline = await read();
  await page.emulateMedia({ reducedMotion: 'reduce' }); await sleep(900);
  out.reduced = await read();
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await sleep(600);
  out.lowQualityClicked = await page.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'ต่ำ'); if (!b) return false; b.click(); return true; })()`);
  await sleep(900); out.lowQuality = await read();
  await page.evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'สูง'); if (b) b.click(); return 'high'; })()`);
  await sleep(600); await page.evaluate(`window.scrollTo(0, 0); 'scroll-top'`); await sleep(1500);
  out.offscreen = await read();
  await centerPanel(page); await sleep(900); out.restored = await read();
  return out;
}
async function probeReduced(page, base, waitMs) {
  const out = { emulated: true, matchesReduce: null, stopped: null, movedBefore: null, headAnimation: null };
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => { localStorage.setItem('sovereign-graphics-quality', 'high'); localStorage.setItem('sovereign-theme', 'dark'); });
  await page.goto(`${base}/dashboard/`, { waitUntil: 'domcontentloaded', timeout: waitMs });
  await waitFor(async () => page.evaluate(`!!document.querySelector('.page-head')`), waitMs, 'หัวหน้าแดชบอร์ด');
  await page.evaluate(FORCE_VISIBLE); await sleep(1200);
  const b1 = await page.evaluate(MEASURE); await sleep(1200); const b2 = await page.evaluate(MEASURE);
  out.movedBefore = norm(b1.headBefore.backgroundPosition) !== norm(b2.headBefore.backgroundPosition);
  await page.emulateMedia({ reducedMotion: 'reduce' }); await sleep(900);
  out.matchesReduce = await page.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  const r1 = await page.evaluate(MEASURE); await sleep(1200); const r2 = await page.evaluate(MEASURE);
  out.headAnimation = r1.headBefore.animationName;
  out.stopped = norm(r1.headBefore.backgroundPosition) === norm(r2.headBefore.backgroundPosition);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  return out;
}
async function collect(args) {
  if (!(await httpOk(`${args.base}/`))) throw new Error(`ต่อเว็บ ${args.base} ไม่ได้`);
  const ensured = await ensureSession(args);
  const report = { version: PROOF_VERSION, origin: args.base, mode: 'web-playwright', generatedAt: new Date().toISOString(), buildStamp: null, ui: { systemReducedMotion: null, forcedReducedMotion: 'no-preference', rafFrames: null, windowVisible: null }, cells: [], rules: {}, probes: {}, badApi: [] };
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
    const context = await browser.newContext({ viewport: { width: 1560, height: 900 }, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    const badApi = [];
    page.on('response', (res) => { try { const u = res.url(); if (/\/api\//.test(u) && res.status() >= 400) badApi.push({ url: u, status: res.status() }); } catch {} });
    await page.goto(`${args.base}/`, { waitUntil: 'domcontentloaded', timeout: args.wait }); await sleep(2500);
    await login(page, ensured.session);
    report.ui.systemReducedMotion = await page.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`).catch(() => null);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    report.ui.windowVisible = await page.evaluate(`document.visibilityState === 'visible'`).catch(() => null);
    for (const st of STATES) {
      await page.evaluate((c) => { localStorage.setItem('sovereign-graphics-quality', c.level); localStorage.setItem('sovereign-theme', c.theme); }, { level: st.level, theme: st.theme });
      await page.goto(`${args.base}/dashboard/`, { waitUntil: 'domcontentloaded', timeout: args.wait });
      await waitFor(async () => page.evaluate(`!!document.querySelector('.page-head')`), args.wait, `หัวหน้าแดชบอร์ด ${st.key}`);
      await page.evaluate(FORCE_VISIBLE).catch(() => {}); await page.bringToFront().catch(() => {}); await sleep(1200);
      const rafFrames = await rafBest(page);
      const first = await page.evaluate(MEASURE); await sleep(1400); const second = await page.evaluate(MEASURE);
      const head = first.headBefore;
      report.cells.push({ key: st.key, level: st.level, theme: st.theme, measured: {
        graphics: first.graphics, themeAttr: first.theme, fxMotion: first.fx, uState: null, uSpeed: null, uQuality: first.graphics,
        headDisplay: head.display, headOpacity: head.opacity, headAnimation: head.animationName, headPlayState: head.animationPlayState,
        headGradient: head.hasGradient, headBackground: head.backgroundImage, headPosition: head.backgroundPosition,
        p1: head.backgroundPosition, p2: second.headBefore.backgroundPosition,
        moved: norm(head.backgroundPosition) !== norm(second.headBefore.backgroundPosition),
        rafFrames, hasMain: first.hasMain, hasSidebar: first.hasSidebar,
      } });
      if (st.key === 'high/dark') { report.probes.css = await page.evaluate(CSS_PROBE); report.probes.hidden = await probeHidden(page); }
    }
    const sceneCells = {};
    for (const st of STATES) {
      await page.evaluate((c) => { localStorage.setItem('sovereign-graphics-quality', c.level); localStorage.setItem('sovereign-theme', c.theme); }, { level: st.level, theme: st.theme });
      await gotoPanel(page, args.base, args.wait);
      await page.evaluate(FORCE_VISIBLE).catch(() => {}); await centerPanel(page); await sleep(900);
      sceneCells[st.key] = await page.evaluate(`(() => { const el = document.querySelector('[data-shader-motion]'); if (!el) return { uState: null, uSpeed: null, uReasons: null, panelTop: null }; return { uState: el.getAttribute('data-shader-motion'), uSpeed: el.getAttribute('data-shader-motion-speed'), uReasons: el.getAttribute('data-shader-motion-reasons'), panelTop: Math.round(el.getBoundingClientRect().top) }; })()`);
    }
    report.probes.sceneCells = sceneCells;
    for (const cell of report.cells) { const s = sceneCells[cell.key] || {}; cell.measured.uState = s.uState ?? null; cell.measured.uSpeed = s.uSpeed ?? null; cell.measured.uReasons = s.uReasons ?? null; }
    report.ui.rafFrames = report.cells.length ? Math.min(...report.cells.map((c) => Number(c.measured.rafFrames) || 0)) : 0;
    report.probes.offscreen = await probeOffscreen(page, args.base, args.wait);
    report.probes.reducedMotion = await probeReduced(page, args.base, args.wait);
    report.probes.motionPanel = await probeMotionPanel(page, args.base, args.wait);
    const ctx = { appOrigin: false, hidden: report.probes.hidden, offscreen: report.probes.offscreen };
    for (const cell of report.cells) cell.verdict = cellVerdicts(cell, ctx);
    for (const rule of RULES) report.rules[rule] = report.cells.every((c) => c.verdict[rule] === 'pass') ? 'pass' : 'fail';
    await page.evaluate(() => { localStorage.setItem('sovereign-graphics-quality', 'high'); localStorage.setItem('sovereign-theme', 'dark'); }).catch(() => {});
    await page.goto(`${args.base}/dashboard/`, { waitUntil: 'domcontentloaded' }).catch(() => {}); await sleep(1500);
    report.badApi = badApi.filter((b) => !/401|403/.test(String(b.status)));
    await context.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (ensured.created && !args.keepSession) cleanupAccount(); else if (ensured.created) report.sessionKept = true;
  }
  return report;
}
async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); console.log(USAGE); process.exit(2); }
  if (args.help) { console.log(USAGE); process.exit(0); }
  if (args.check) {
    try { const report = JSON.parse(fs.readFileSync(args.check, 'utf8')); const result = checkProof(report); console.log(summarize(result, path.relative(ROOT, args.check))); process.exit(result.ok ? 0 : 1); }
    catch (e) { console.error(`[graphics-proof-web] อ่านรายงานไม่ได้: ${e.message}`); process.exit(2); }
  }
  let report;
  try { report = await collect(args); } catch (e) { console.error(`[graphics-proof-web] ${e.message}`); process.exit(2); }
  const result = checkProof(report); report.result = result;
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(report, null, 2));
  console.log(summarize(result, path.relative(ROOT, args.out)));
  if (args.print) console.log(JSON.stringify(report, null, 2));
  process.exit(result.ok ? 0 : 1);
}
main().catch((e) => { console.error(`[graphics-proof-web] ${e.message}`); process.exit(2); });
