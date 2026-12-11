#!/usr/bin/env node
// tools/graphics/proof.mjs
// ด่านพิสูจน์กราฟิกบน "ตัวแพ็กที่รันอยู่" — วัด 3 ระดับ × 2 ธีม + กฎ V8/V9/V11/V13/V16
// แล้วคืน JSON ฉบับเดียวที่ตรวจซ้ำได้ (ตัวตัดสินอยู่ tools/graphics/proof-matrix.mjs)
//
// ใช้ CDP (WebSocket ในตัว Node 22+) ไม่เพิ่ม dependency และไม่ต้องติดตั้งเบราว์เซอร์ใหม่
// ต้องมีแอปที่เปิด remote debugging อยู่ก่อน — ใส่ flag กันหน้าต่างถูก throttle ด้วย
//   Sovereign-OS-1.3.11-portable.exe --remote-debugging-port=9247 --disable-gpu-compositing ^
//     --disable-backgrounding-occluded-windows --disable-renderer-backgrounding ^
//     --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion
//
// ตัวอย่าง (คำสั่งเดียว = ได้รายงาน 6 เซลล์ + verdict V8/V9/V11/V13/V16)
//   node tools/graphics/proof.mjs --session=.freebuff/proof-session.json
//   node tools/graphics/proof.mjs --check=docs/evidence/graphics-proof.json   # ตรวจรายงานเก่า ไม่ต้องเปิดแอป
//
// กติกา: รายงานที่ได้ต้องไม่ถูกแก้มือ · ด่านบังคับ prefers-reduced-motion = no-preference เอง
// (ไม่พึ่งสถานะ Windows) และบันทึกจำนวน frame ของ rAF เพื่อพิสูจน์ว่าหน้าต่างไม่ถูกพัก
// ทุกครั้งที่ค่าข้ามการวัด จะบันทึกว่าข้าม ไม่ปล่อยผ่านเงียบ ๆ
import fs from 'node:fs';
import path from 'node:path';
import { PROOF_VERSION, RULES, STATES, checkProof, cellVerdicts, isAppOrigin, summarize } from './proof-matrix.mjs';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const USAGE = `graphics-proof — ด่านพิสูจน์กราฟิกของตัวแพ็กเดสก์ท็อป (GRAPHICS-PROOF-001/002)

ใช้: node tools/graphics/proof.mjs [options]

  --cdp=<url>        ที่อยู่ CDP ของแอป (ค่าเริ่มต้น http://127.0.0.1:9247)
  --origin=<url>     origin ของแอป (ค่าเริ่มต้น app://localhost)
  --session=<file>   ไฟล์ JSON {username,password,apiUrl} สำหรับล็อกอินบัญชีทดสอบชั่วคราว
  --out=<file>       ที่เขียนรายงาน JSON (ค่าเริ่มต้น docs/evidence/graphics-proof.json)
  --shots=<dir>      เก็บภาพหน้าจอของแต่ละสถานะ (ไม่ใส่ = ไม่เก็บ)
  --wait=<ms>        เวลารอโหลดแต่ละหน้า (ค่าเริ่มต้น 25000)
  --print            พิมพ์ JSON ทั้งฉบับออกหน้าจอ
  --no-assert        เขียนรายงานแต่ไม่คืน exit 1 เมื่อไม่ผ่าน
  --check=<file>     ตรวจรายงานที่บันทึกไว้แล้ว (ไม่ต่อกับแอป) — ผ่าน exit 0 / ไม่ผ่าน exit 1
  --stamp=<file>     ไฟล์ build-stamp.json ของตัวแพ็กที่วัด (ค่าเริ่มต้นหาใน dist-bundle/out)
  --skip-stamp       (เฉพาะ run-proof) ข้ามด่านตราประทับเมื่อวัดแอปเก่าโดยตั้งใจ
  --help             แสดงข้อความนี้

exit: 0 = ผ่าน · 1 = ไม่ผ่าน · 2 = ต่อกับแอปไม่ได้/ตั้งค่าไม่ครบ`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (v) => String(v == null ? '' : v).replace(/\s+/g, '');

function parseArgs(argv) {
  const args = {
    cdp: 'http://127.0.0.1:9247',
    origin: 'app://localhost',
    out: path.join(ROOT, 'docs/evidence/graphics-proof.json'),
    shots: null,
    session: null,
    wait: 25000,
    print: false,
    noAssert: false,
    check: null,
    stamp: null,
    help: false,
  };
  for (const raw of argv) {
    if (raw === '--help' || raw === '-h') {
      args.help = true;
      continue;
    }
    if (raw === '--print') {
      args.print = true;
      continue;
    }
    if (raw === '--no-assert') {
      args.noAssert = true;
      continue;
    }
    if (!raw.startsWith('--')) throw new Error(`ไม่รู้จักอาร์กิวเมนต์: ${raw}`);
    const eq = raw.indexOf('=');
    if (eq < 0) throw new Error(`ต้องใส่ค่าแบบ --key=value: ${raw}`);
    const key = raw.slice(2, eq);
    const value = raw.slice(eq + 1);
    if (key === 'cdp') args.cdp = value;
    else if (key === 'origin') args.origin = value.replace(/\/+$/, '');
    else if (key === 'out') args.out = path.resolve(value);
    else if (key === 'shots') args.shots = path.resolve(value);
    else if (key === 'session') args.session = path.resolve(value);
    else if (key === 'wait') args.wait = Number(value);
    else if (key === 'check') args.check = path.resolve(value);
    else if (key === 'stamp') args.stamp = path.resolve(value);
    else throw new Error(`ไม่รู้จักตัวเลือก: --${key}`);
  }
  return args;
}

// ── สคริปต์ที่รันในหน้าเว็บ ────────────────────────────────────────────────
const FORCE_VISIBLE = `(() => {
  try {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  } catch (e) { /* บางดีบักเกอร์ล็อกไว้ — วัดตามสถานะจริง */ }
  document.dispatchEvent(new Event('visibilitychange'));
  return 'forced-visible';
})()`;

const MEASURE = `(() => {
  const de = document.documentElement;
  const head = document.querySelector('.page-head');
  const cs = head ? getComputedStyle(head, '::before') : null;
  const bg = cs ? cs.backgroundImage : '';
  return {
    href: location.href,
    graphics: de.dataset.graphics || null,
    theme: de.dataset.theme || null,
    fx: de.getAttribute('data-fx-motion'),
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    uState: (() => { const m = document.querySelector('[data-shader-motion]'); return m ? m.getAttribute('data-shader-motion') : null; })(),
    uSpeed: (() => { const m = document.querySelector('[data-shader-motion]'); return m ? m.getAttribute('data-shader-motion-speed') : null; })(),
    uQuality: de.dataset.graphics || null,
    headBefore: {
      display: cs ? cs.display : null,
      opacity: cs ? cs.opacity : null,
      animationName: cs ? cs.animationName : null,
      animationPlayState: cs ? cs.animationPlayState : null,
      backgroundImage: bg.slice(0, 240),
      hasGradient: /linear-gradient/.test(bg),
      backgroundPosition: cs ? cs.backgroundPosition : null,
    },
    hasMain: !!document.querySelector('main'),
    hasSidebar: !!document.querySelector('aside'),
    canvases: document.querySelectorAll('canvas').length,
  };
})()`;

// ตรวจ CSS ที่ถูกแพ็กจริง (กันบทเรียน minifier ตัด prefix ของ selector)
const CSS_PROBE = `(() => {
  const sels = [];
  let keyframes = false;
  const walk = (rules) => {
    for (const r of rules || []) {
      if (r.selectorText) sels.push(r.selectorText);
      if (r.name === 'fx-v10-diag') keyframes = true;
      if (r.cssRules) walk(r.cssRules);
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules); } catch (e) { /* sheet ข้ามโดเมน — ข้าม */ }
  }
  const text = sels
    .map((s) => s.replace(/["']/g, '').replace(/::/g, ':').replace(/\\s+/g, ' ').trim())
    .join('\\n');
  const has = (re) => re.test(text);
  return {
    rules: sels.length,
    keyframes,
    highHead: has(/html\\[data-graphics=high\\] [^,\\n]*\\.page-head:before/),
    mediumHead: has(/html\\[data-graphics=medium\\] [^,\\n]*\\.page-head:before/),
    lightHigh: has(/html\\[data-theme=light\\]\\[data-graphics=high\\] [^,\\n]*\\.page-head:before/),
    notFxOnGuard: has(/html:not\\(\\[data-fx-motion=on\\]\\) [^,\\n]*\\.page-head:before/),
  };
})()`;

// ── CDP ─────────────────────────────────────────────────────────────────
async function connect(cdp) {
  const base = cdp.replace(/\/+$/, '');
  let list;
  try {
    const res = await fetch(`${base}/json/list`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    list = await res.json();
  } catch (e) {
    throw new Error(`ต่อ CDP ${base} ไม่ได้ (${e.message}) — เปิดแอปด้วย --remote-debugging-port ก่อน`);
  }
  const page = list.find((t) => t.type === 'page' && !/^devtools:/.test(t.url || ''));
  if (!page) throw new Error('ไม่พบหน้าเว็บใน CDP — เปิดแอปให้ถึงหน้าแรกก่อน');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  const pending = new Map();
  const events = [];
  let nextId = 0;
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', () => rej(new Error('เปิด WebSocket ของ CDP ไม่ได้')));
  });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.rej(new Error(JSON.stringify(msg.error)));
      else p.res(msg.result);
    } else if (msg.method) {
      events.push(msg);
    }
  });
  const send = (method, params = {}) => {
    const id = ++nextId;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => pending.set(id, { res, rej }));
  };
  const evalJs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(String(JSON.stringify(r.exceptionDetails)).slice(0, 400));
    return r.result ? r.result.value : undefined;
  };
  const shot = async (file) => {
    const png = await send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(png.data, 'base64'));
  };
  const apiErrors = () =>
    events
      .filter((e) => e.method === 'Network.responseReceived')
      .map((e) => e.params.response)
      .filter((r) => /\/api\//.test(r.url) && r.status >= 400)
      .map((r) => ({ url: r.url, status: r.status }));
  return { send, evalJs, shot, apiErrors, close: () => ws.close() };
}

async function waitFor(fn, timeoutMs, label) {
  const end = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(400);
  }
  throw new Error(`รอ "${label}" ไม่ทันภายใน ${timeoutMs} ms`);
}

async function login(client, sessionPath) {
  if (!fs.existsSync(sessionPath)) throw new Error(`ไม่พบไฟล์เซสชัน: ${sessionPath}`);
  const s = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
  if (!s.username || !s.password) throw new Error('ไฟล์เซสชันต้องมี username และ password');
  const apiUrl = String(s.apiUrl || 'http://localhost:3001').replace(/\/+$/, '');
  const res = await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: s.username, password: s.password }),
  });
  if (!res.ok) throw new Error(`ล็อกอินไม่สำเร็จ: HTTP ${res.status}`);
  const body = await res.json();
  const token = body.token || body.access_token || (body.data && body.data.token);
  if (!token) throw new Error('ผลล็อกอินไม่มี token');
  const user = body.user || (body.data && body.data.user) || null;
  const auth = JSON.stringify({
    state: { token, isAuthenticated: true, user, mfaRequired: false, mustChangePassword: false },
    version: 0,
  });
  await client.evalJs(`(() => {
    localStorage.setItem('sovereign-auth', ${JSON.stringify(auth)});
    localStorage.setItem('sovereign-api-url', ${JSON.stringify(apiUrl)});
    localStorage.removeItem('sovereign-fx-motion');
    localStorage.removeItem('sovereign-perf-accepted');
    sessionStorage.removeItem('sovereign-perf-hint-dismissed');
    return 'logged-in';
  })()`);
}

async function probeHidden(client) {
  const out = { attr: null, paused: null, restored: null };
  await client.evalJs(`(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    return 'forced-hidden';
  })()`);
  await sleep(700);
  const hidden = await client.evalJs(`(() => {
    const head = document.querySelector('.page-head');
    const cs = head ? getComputedStyle(head, '::before') : null;
    return {
      attr: document.documentElement.getAttribute('data-app-hidden'),
      playState: cs ? cs.animationPlayState : null,
    };
  })()`);
  out.attr = hidden.attr;
  out.paused = hidden.playState === 'paused';

  await client.evalJs(`(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    return 'forced-visible';
  })()`);
  await sleep(700);
  out.restored = await client.evalJs(`document.documentElement.getAttribute('data-app-hidden') === null`);
  return out;
}

async function probeOffscreen(client, origin, waitMs) {
  await client.send('Page.navigate', { url: `${origin}/hover-cards/` });
  await waitFor(async () => (await client.evalJs(`document.querySelectorAll('canvas').length`)) > 0, waitMs, 'canvas ของ /hover-cards/');
  await sleep(1200);
  const v = await client.evalJs(`(() => ({
    canvases: document.querySelectorAll('canvas').length,
    reducedAttr: document.querySelector('[data-reduced-motion]')?.getAttribute('data-reduced-motion') ?? null,
  }))()`);
  return { page: '/hover-cards/', canvases: v.canvases, reducedAttr: v.reducedAttr };
}

// ── GRAPHICS-MOTION-001: แผง "ทำไมแสงไม่ขยับ" ต้องบอกตรงกับเงื่อนไขที่บังคับจริง ──
const READ_MOTION_PANEL = `(() => {
  const el = document.querySelector('[data-shader-motion]');
  const row = (id) => {
    const r = document.querySelector('[data-motion-gate="' + id + '"]');
    return r ? r.getAttribute('data-gate-value') : null;
  };
  const summary = document.querySelector('[data-shader-motion-summary]');
  const rect = el.getBoundingClientRect();
  return {
    state: el.getAttribute('data-shader-motion'),
    rectTop: Math.round(rect.top),
    hidden: document.hidden,
    reasons: (el.getAttribute('data-shader-motion-reasons') || '').split(',').filter(Boolean),
    speed: el.getAttribute('data-shader-motion-speed'),
    summary: summary ? summary.textContent.trim().slice(0, 160) : null,
    gates: { reduced: row('reduced'), battery: row('battery'), offscreen: row('offscreen'), quality: row('quality'), hidden: row('hidden') },
  };
})()`;

/** เลื่อนแผงเข้าจอจริง แล้วยืนยันด้วย rectTop (หน้า Settings สูง — scrollIntoView ครั้งเดียวไม่พอ) */
async function centerMotionPanel(client) {
  let top = null;
  for (let i = 0; i < 6; i++) {
    top = await client.evalJs(
      `(() => {
        const el = document.querySelector('[data-shader-motion]');
        if (!el) return null;
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        if (Math.abs(r.top) > 600) window.scrollTo(0, Math.max(0, window.scrollY + r.top - 400));
        return Math.round(el.getBoundingClientRect().top);
      })()`,
    );
    await sleep(500);
    const now = await client.evalJs(
      `(() => { const el = document.querySelector('[data-shader-motion]'); return el ? Math.round(el.getBoundingClientRect().top) : null; })()`,
    );
    if (now !== null) top = now;
    if (top !== null && Math.abs(top) < 500) return top;
  }
  return top;
}

async function probeMotionPanel(client, origin, waitMs, shotsDir) {
  await client.send('Page.navigate', { url: `${origin}/settings/` });
  await waitFor(
    async () => !!(await client.evalJs(`!!document.querySelector('[data-shader-motion]')`)),
    waitMs,
    'แผง "ทำไมแสงไม่ขยับ" ในหน้า Settings',
  );
  const read = () => client.evalJs(READ_MOTION_PANEL);
  const out = { page: '/settings/' };

  // 0) การวัดเริ่มจากระดับสูงเสมอ (รอบ matrix จบที่ระดับต่ำ/ธีมสว่าง)
  await client.evalJs(
    `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'สูง'); if (b) b.click(); return 'high'; })()`,
  );
  await centerMotionPanel(client);
  await client.evalJs(FORCE_VISIBLE);
  await sleep(900);

  // 1) บังคับ "ไม่ลดการเคลื่อนไหว" เพื่อดูสถานะเคลื่อนจริง (เครื่องนี้อาจเปิด reduce ไว้)
  await client.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  await centerMotionPanel(client);
  await client.evalJs(FORCE_VISIBLE);
  await sleep(1500);
  out.baseline = await read();

  // 2) บังคับ reduced-motion → แผงต้องบอกว่าหยุดเพราะ reduced-motion
  await client.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await sleep(900);
  out.reduced = await read();
  // หลักฐานภาพ: แผงบอกเหตุผลตอนถูกบังคับ reduced-motion
  if (shotsDir) {
    await client.shot(path.join(shotsDir, 'settings-motion-reduced.png'));
    out.shots = { ...(out.shots || {}), reduced: 'settings-motion-reduced.png' };
  }

  // 3) เลือกระดับ "ต่ำ" ผ่านปุ่มจริงในหน้า Settings → แผงต้องบอกว่าหยุดเพราะระดับต่ำ
  await client.send('Emulation.setEmulatedMedia', { features: [] });
  await sleep(600);
  out.lowQualityClicked = await client.evalJs(
    `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'ต่ำ'); if (!b) return false; b.click(); return true; })()`,
  );
  await sleep(900);
  out.lowQuality = await read();

  // 4) เลื่อนแผงออกนอกจอ → แผงต้องบอกว่าหยุดเพราะอยู่นอกจอ
  await client.evalJs(
    `(() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText.trim() === 'สูง'); if (b) b.click(); return 'high'; })()`,
  );
  await sleep(600);
  // เลื่อนขึ้นบนสุด: แผงอยู่ท้ายหน้า (ในโซนทั่วไป) ⇒ ห่างจากจอเกิน 200px = นอกจอแน่นอน
  await client.evalJs(`window.scrollTo(0, 0); 'scroll-top'`);
  await sleep(1500);
  out.offscreen = await read();

  // 5) กลับมาที่เดิม: เลื่อนแผงเข้ากลางจอ + ระดับสูง
  await centerMotionPanel(client);
  await sleep(900);
  out.restored = await read();

  // หลักฐานภาพ: แผงบอก "ไม่หยุด — กำลังเคลื่อน" (บังคับ no-preference เฉพาะตอนถ่าย)
  if (shotsDir) {
    await client.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
    });
    await client.evalJs(FORCE_VISIBLE);
    await sleep(900);
    await client.shot(path.join(shotsDir, 'settings-motion-moving.png'));
    out.shots = { ...(out.shots || {}), moving: 'settings-motion-moving.png' };
    await client.send('Emulation.setEmulatedMedia', { features: [] });
  }
  return out;
}

// ── วัด rAF จริง: หน้าต่างต้องไม่ถูกพัก จึงจะวัดการเคลื่อนได้ ───────────────
const RAF_FRAMES = `new Promise((res) => {
  let n = 0;
  const t0 = performance.now();
  const window_ms = 3000;
  const timer = setTimeout(() => res({ frames: n, elapsed: Math.round(performance.now() - t0), timedOut: true }), window_ms + 2000);
  const tick = () => {
    n++;
    const dt = performance.now() - t0;
    if (dt >= window_ms) { clearTimeout(timer); res({ frames: n, elapsed: Math.round(dt) }); }
    else requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})`;

/** นับ frame จริง 3 ครั้ง เอาค่ามากสุด — เครื่องช้าอาจได้ frame น้อยกว่าปกติ แต่ต้องไม่ใช่การถูกพัก */
async function measureRafFrames(client) {
  let best = 0;
  for (let i = 0; i < 3; i++) {
    const r = await client.evalJs(RAF_FRAMES);
    const n = r ? Number(r.frames) || 0 : 0;
    if (n > best) best = n;
    if (best >= 8) break;
  }
  return best;
}

// บังคับ prefers-reduced-motion = reduce เอง แล้ววัดว่าแสงหยุดจริง (หลักฐานว่าคุมได้ ไม่พึ่ง OS)
async function probeReduced(client, origin, waitMs) {
  const out = { emulated: true, matchesReduce: null, stopped: null, movedBefore: null, headAnimation: null };
  await client.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  await client.evalJs(`(() => {
    localStorage.setItem('sovereign-graphics-quality', 'high');
    localStorage.setItem('sovereign-theme', 'dark');
    return 'high-dark';
  })()`);
  await client.send('Page.navigate', { url: `${origin}/dashboard/` });
  await waitFor(async () => !!(await client.evalJs(`!!document.querySelector('.page-head')`)), waitMs, 'หัวหน้าแดชบอร์ด (ก่อนบังคับ reduce)');
  await client.evalJs(FORCE_VISIBLE);
  await sleep(1200);
  const b1 = await client.evalJs(MEASURE);
  await sleep(1200);
  const b2 = await client.evalJs(MEASURE);
  out.movedBefore = norm(b1.headBefore.backgroundPosition) !== norm(b2.headBefore.backgroundPosition);

  await client.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  await sleep(900);
  out.matchesReduce = await client.evalJs(`matchMedia('(prefers-reduced-motion: reduce)').matches`);
  const r1 = await client.evalJs(MEASURE);
  await sleep(1200);
  const r2 = await client.evalJs(MEASURE);
  out.headAnimation = r1.headBefore.animationName;
  out.stopped = norm(r1.headBefore.backgroundPosition) === norm(r2.headBefore.backgroundPosition);

  // คืนค่าที่ด่านใช้ (ไม่พึ่งสถานะ OS)
  await client.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
  });
  return out;
}


// ── GRAPHICS-USTATE-001: อ่านค่าฉากจริงรายเซลล์จากแผง "ทำไมแสงไม่ขยับ" ในหน้า Settings ──
// แผงใช้สูตร decideShaderMotion เดียวกับ backdrop จริง (shaderMotion.ts) จึงเป็นค่าฉากจริง
// ไม่ใช่ค่าตัวแทนจากแอนิเมชันหัวหน้า — ตั้งระดับ/ธีมตามเซลล์ เลื่อนแผงเข้าจอ แล้วอ่านธาตุจริง
async function readScenePanelCells(client, origin, waitMs) {
  const out = {};
  await client.send('Page.navigate', { url: `${origin}/settings/` });
  await waitFor(
    async () => !!(await client.evalJs(`!!document.querySelector('[data-shader-motion]')`)),
    waitMs,
    'แผง "ทำไมแสงไม่ขยับ" ในหน้า Settings (อ่านค่าฉากรายเซลล์)',
  );
  for (const st of STATES) {
    await client.evalJs(`(() => {
      localStorage.setItem('sovereign-graphics-quality', ${JSON.stringify(st.level)});
      localStorage.setItem('sovereign-theme', ${JSON.stringify(st.theme)});
      return 'scene-${st.key}';
    })()`);
    await client.send('Page.navigate', { url: `${origin}/settings/` });
    await waitFor(
      async () => !!(await client.evalJs(`!!document.querySelector('[data-shader-motion]')`)),
      waitMs,
      `แผง Settings เซลล์ ${st.key}`,
    );
    await client.evalJs(FORCE_VISIBLE);
    await centerMotionPanel(client);
    await sleep(900);
    out[st.key] = await client.evalJs(`(() => {
      const el = document.querySelector('[data-shader-motion]');
      if (!el) return { uState: null, uSpeed: null, uReasons: null, panelTop: null };
      return {
        uState: el.getAttribute('data-shader-motion'),
        uSpeed: el.getAttribute('data-shader-motion-speed'),
        uReasons: el.getAttribute('data-shader-motion-reasons'),
        panelTop: Math.round(el.getBoundingClientRect().top),
      };
    })()`);
  }
  return out;
}


// ── เก็บค่าจริง ───────────────────────────────────────────────────────────
async function collect(args) {
  const client = await connect(args.cdp);
  const report = {
    version: PROOF_VERSION,
    origin: args.origin,
    cdp: args.cdp,
    generatedAt: new Date().toISOString(),
    mode: 'forced-motion',
    // GRAPHICS-PROOF-003: ตราประทับต้นทางของตัวที่วัด — ตัวตัดสินบังคับให้ตรง HEAD
    buildStamp: (() => {
      const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' });
      const headCommit = head.status === 0 ? String(head.stdout || '').trim() : null;
      // หาไฟล์ตรา: ตัวรันส่ง --stamp=<ไฟล์> ให้ตรงตัวแพ็กที่วัด · ไม่มี = ลองที่ตั้งมาตรฐาน
      const stamp = (() => {
        const candidates = [
          ...(args.stamp ? [args.stamp] : []),
          path.join(ROOT, 'sovereign-frontend', 'dist-bundle', 'win-unpacked', 'resources', 'out', 'build-stamp.json'),
          path.join(ROOT, 'sovereign-frontend', 'out', 'build-stamp.json'),
        ];
        for (const f of candidates) {
          try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* หาต่อ */ }
        }
        return null;
      })();
      let changedFiles = [];
      if (stamp && headCommit && stamp.commit && String(stamp.commit).toLowerCase() !== headCommit.toLowerCase()) {
        const diff = spawnSync('git', ['diff', '--name-only', `${stamp.commit}..${headCommit}`], { cwd: ROOT, encoding: 'utf8' });
        if (diff.status === 0) changedFiles = String(diff.stdout || '').split('\n').filter(Boolean);
      }
      return { stamp, headCommit, changedFiles };
    })(),
    ui: { systemReducedMotion: null, forcedReducedMotion: null, rafFrames: null, windowVisible: null },
    cells: [],
    rules: {},
    probes: {},
    badApi: [],
  };
  try {
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1560,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await client.send('Page.navigate', { url: `${args.origin}/` });
    await sleep(3000);
    if (args.session) await login(client, args.session);

    // อ่านสถานะ OS ไว้รายงานเท่านั้น — ด่านบังคับค่าที่วัดเองด้านล่าง
    report.ui.systemReducedMotion = await client.evalJs(`matchMedia('(prefers-reduced-motion: reduce)').matches`);

    // กันหน้าต่างถูกพัก: ยกขึ้นหน้า + โฟกัสเทียม + บังคับ no-preference
    await client.send('Page.bringToFront');
    await client.send('Page.setWebLifecycleState', { state: 'active' });
    await client.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await client.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
    });
    report.ui.forcedReducedMotion = 'no-preference';
    report.ui.windowVisible = await client.evalJs(`document.visibilityState === 'visible'`);

    for (const st of STATES) {
      await client.evalJs(`(() => {
        localStorage.setItem('sovereign-graphics-quality', ${JSON.stringify(st.level)});
        localStorage.setItem('sovereign-theme', ${JSON.stringify(st.theme)});
        return 'set-${st.key}';
      })()`);
      await client.send('Page.navigate', { url: `${args.origin}/dashboard/` });
      await waitFor(
        async () => !!(await client.evalJs(`!!document.querySelector('.page-head')`)),
        args.wait,
        `หัวหน้าแดชบอร์ด ${st.key}`,
      );
      await client.evalJs(FORCE_VISIBLE);
      await client.send('Page.bringToFront');
      await sleep(1200);
      const rafFrames = await measureRafFrames(client);
      const first = await client.evalJs(MEASURE);
      await sleep(1400);
      const second = await client.evalJs(MEASURE);

      const head = first.headBefore;
      report.cells.push({
        key: st.key,
        level: st.level,
        theme: st.theme,
        measured: {
          graphics: first.graphics,
          themeAttr: first.theme,
          fxMotion: first.fx,
          uState: first.uState,
          uSpeed: first.uSpeed,
          uQuality: first.uQuality,
          headDisplay: head.display,
          headOpacity: head.opacity,
          headAnimation: head.animationName,
          headPlayState: head.animationPlayState,
          headGradient: head.hasGradient,
          headBackground: head.backgroundImage,
          headPosition: head.backgroundPosition,
          p1: head.backgroundPosition,
          p2: second.headBefore.backgroundPosition,
          moved: norm(head.backgroundPosition) !== norm(second.headBefore.backgroundPosition),
          rafFrames,
          hasMain: first.hasMain,
          hasSidebar: first.hasSidebar,
        },
      });

      if (args.shots) await client.shot(path.join(args.shots, `proof-${st.level}-${st.theme}.png`));

      if (st.key === 'high/dark') {
        report.probes.css = await client.evalJs(CSS_PROBE);
        report.probes.hidden = await probeHidden(client);
      }
    }

    // GRAPHICS-USTATE-001: ค่าฉากจริงรายเซลล์จากแผง Settings (null บน dashboard เดิมไม่ตัดสินแล้ว)
    const sceneCells = await readScenePanelCells(client, args.origin, args.wait);
    report.probes.sceneCells = sceneCells;
    for (const cell of report.cells) {
      const scene = sceneCells[cell.key] || {};
      cell.measured.uState = scene.uState ?? null;
      cell.measured.uSpeed = scene.uSpeed ?? null;
      cell.measured.uReasons = scene.uReasons ?? null;
    }
    report.ui.rafFrames = Math.min(...report.cells.map((c) => Number(c.measured.rafFrames) || 0));
    report.probes.offscreen = await probeOffscreen(client, args.origin, args.wait);
    report.probes.reducedMotion = await probeReduced(client, args.origin, args.wait);
    report.probes.motionPanel = await probeMotionPanel(client, args.origin, args.wait, args.shots);

    // verdict ทุกข้อมาจากค่าที่วัดได้จริง (ฟังก์ชันเดียวกับตัวตัดสิน)
    const ctx = { appOrigin: isAppOrigin(args.origin), hidden: report.probes.hidden, offscreen: report.probes.offscreen };
    for (const cell of report.cells) cell.verdict = cellVerdicts(cell, ctx);
    for (const rule of RULES) {
      report.rules[rule] = report.cells.every((c) => c.verdict[rule] === 'pass') ? 'pass' : 'fail';
    }

    // คืนแอปเป็นค่าปกติ (สูง + มืด) ให้เจ้าของใช้ต่อได้ทันที
    await client.evalJs(`(() => {
      localStorage.setItem('sovereign-graphics-quality', 'high');
      localStorage.setItem('sovereign-theme', 'dark');
      return 'restore-high-dark';
    })()`);
    await client.send('Page.navigate', { url: `${args.origin}/dashboard/` });
    await sleep(2500);

    report.badApi = client.apiErrors();
  } finally {
    client.close();
  }
  return report;
}

// ── main ─────────────────────────────────────────────────────────────────
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
    return 0;
  }
  if (args.check) {
    const report = JSON.parse(fs.readFileSync(args.check, 'utf8'));
    const result = checkProof(report);
    console.log(summarize(result, path.relative(ROOT, args.check)));
    return result.ok ? 0 : 1;
  }

  const report = await collect(args);
  const result = checkProof(report);
  report.result = result;
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(report, null, 2));
  console.log(summarize(result, path.relative(ROOT, args.out)));
  if (args.print) console.log(JSON.stringify(report, null, 2));
  return args.noAssert || result.ok ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(`[graphics-proof] ${err.message}`);
    process.exit(2);
  });
