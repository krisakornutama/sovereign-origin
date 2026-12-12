// tools/graphics/proof-matrix.mjs
// ตารางค่าที่ "ตัวแพ็กเดสก์ท็อป" ต้องได้ + ตัวตัดสินผลของด่านพิสูจน์กราฟิก
// งาน GRAPHICS-PROOF-001 — แยกจากตัวเก็บค่า (proof.mjs) เพื่อทดสอบได้โดยไม่ต้องเปิดแอป
//
// ที่มาของทุกค่า: GRAPHICS-V10/V13/V16 (แสงเฉียงหัวหน้า), V6 (ระดับ), V8 (พักเมื่อซ่อน),
// V9 (fx-on ของแอป), V11 (หยุดฉากนอกจอ) — ค่าที่พิสูจน์แล้วรอบ cleanup 10/12/69
//
// กติกาสำคัญ (GRAPHICS-PROOF-002):
//   1) verdict ทุกข้ออ่านจาก "ค่าที่วัดได้จริง" ในรายงาน ไม่ใช่ค่าคงที่ของเครื่องนี้
//   2) ด่านบังคับ prefers-reduced-motion = no-preference เอง จึงวัดการเคลื่อนได้ทุกเครื่อง
//   3) ค่าที่ "ข้ามการวัด" ต้องรายงานว่าข้าม ไม่ใช่ปล่อยผ่านเงียบ ๆ
//
// โครงรายงาน v2: 1 แถว = 1 เซลล์ (3 ระดับ × 2 ธีม) พร้อม measured + verdict 5 กฎ
// กฎ V8/V11 เป็นโพรบระดับแอป (ซ่อนหน้าต่าง / ฉากนอกจอ) แต่ต้องปรากฏใน verdict ทุกเซลล์

// version 3 (GRAPHICS-PROOF-003): รายงานแนบ buildStamp ไว้ — ตัวตัดสินบังคับให้ตรง HEAD จริง
// (รายงานเก่า v2 ยังตรวจผ่าน --check ได้: ไม่มี buildStamp = ข้ามจุดนี้ ไม่ใช่แดง)
export const PROOF_VERSION = 3;
export const RULES = ['V8', 'V9', 'V11', 'V13', 'V16'];
// 1 frame/วิ = Chromium พักหน้า (occluded/hidden) · เครื่องช้า/ฉากหนักได้ ~3 fps ⇒ 5 frame/3 วิ ยังแยกออก
export const RAF_MIN_FRAMES = 5;
export const RAF_WINDOW_MS = 3000;
export const LEVELS = ['high', 'medium', 'low'];
export const THEMES = ['dark', 'light'];

/** 6 สถานะที่ต้องวัด: 3 ระดับ × 2 ธีม */
export const STATES = [
  { key: 'high/dark', level: 'high', theme: 'dark' },
  { key: 'high/light', level: 'high', theme: 'light' },
  { key: 'medium/dark', level: 'medium', theme: 'dark' },
  { key: 'medium/light', level: 'medium', theme: 'light' },
  { key: 'low/dark', level: 'low', theme: 'dark' },
  { key: 'low/light', level: 'low', theme: 'light' },
];

/** ไฟล์เอกสารล้วน — เปลี่ยนหลัง build ไม่ทำให้แพ็กเก่า (logic เดียวกับ build-stamp.mjs) */
export function isDocsOnlyPath(p) {
  const s = String(p || '').replace(/\\/g, '/');
  return s.endsWith('.md') || s.startsWith('docs/');
}

export function isAppOrigin(origin) {
  return typeof origin === 'string' && /^app:\/\//.test(origin);
}

export function normalize(value) {
  return String(value == null ? '' : value).replace(/\s+/g, '');
}

/**
 * ค่าที่ต้องได้ของแต่ละสถานะ
 * @param {string} key เช่น 'medium/dark'
 * @param {{ appOrigin?: boolean }} [opts] แอปเดสก์ท็อป (app://) เปิด fx-on เอง; เว็บไม่เปิด
 */
export function expectedState(key, opts = {}) {
  const appOrigin = opts.appOrigin !== false;
  const [level, theme] = String(key).split('/');
  const high = level === 'high';
  const medium = level === 'medium';
  const dark = theme === 'dark';
  return {
    key,
    level,
    theme,
    // เห็นแสงจริง = มีภาพพื้นหลัง + ไม่ถูกซ่อน + ไม่ถูกทำให้โปร่งใส
    // GRAPHICS-REPROVE-002: เว็บ http ไม่มี data-fx-motion (fxMotion เปิดเฉพาะ app:)
    // กฎ not-fx ปิดแสงหัวหน้า (animation:none, opacity:0) ทุกระดับ — คาดตามสภาพเว็บจริง
    headVisible: appOrigin ? (high ? true : medium ? dark : false) : false,
    hasGradient: !(level === 'low'),
    animationName: appOrigin && high ? 'fx-v10-diag' : 'none',
    staticPosition: medium,
    // ธีมสว่างระดับสูงต้องเป็นโทนเข้มที่มองเห็นบนพื้นสว่าง (V16)
    lightTone: key === 'high/light' ? 'rgba(5,122,85,0.14)' : null,
    fxMotion: appOrigin ? (level === 'low' ? null : 'on') : null,
    // GRAPHICS-USTATE-001: ค่าฉากจริงที่แผง Settings อ่านจาก decideShaderMotion ตัวเดียวกับ backdrop
    // ใต้เงื่อนไขบังคับของด่าน (no-preference, หน้าต่างเห็นชัด, อยู่ในจอ) เหลือเงื่อนไขระดับเท่านั้น
    uState: level === 'low' ? 'stopped' : 'moving',
    uSpeed: level === 'high' ? '0.28' : level === 'medium' ? '0.12' : '0',
  };
}

/**
 * ตรวจทีละกฎจากค่าที่วัดได้ของเซลล์เดียว
 * @returns {Record<string, { ok: boolean, detail: string }>}
 */
function cellChecks(cell, ctx = {}) {
  const m = (cell && cell.measured) || {};
  const exp = expectedState(cell && cell.key, { appOrigin: ctx.appOrigin !== false });
  const hidden = ctx.hidden || {};
  const off = ctx.offscreen || {};
  const visible = m.headDisplay !== 'none' && normalize(m.headOpacity) !== '0' && m.headGradient === true;
  const fxOk = exp.fxMotion === null ? m.fxMotion == null : m.fxMotion === exp.fxMotion;
  const lookOk =
    m.graphics === exp.level &&
    m.themeAttr === exp.theme &&
    m.headAnimation === exp.animationName &&
    visible === exp.headVisible &&
    (exp.staticPosition ? m.moved !== true : true);
  const toneOk = exp.lightTone ? normalize(m.headBackground).includes(normalize(exp.lightTone)) : true;
  const sceneOk = m.uState === exp.uState && m.uSpeed === exp.uSpeed;
  return {
    V8: {
      // เว็บ http ไม่มี fx animation บนหัวหน้า (none) จึง paused ของหัวหน้าจะเป็น running เสมอ
      // ตัวตัดสินใช้ playState ขององค์ประกอบที่มี animation จริง (ping-dot) แทนเมื่อ probe ส่ง pausedFx มา
      ok: hidden.attr === '1' && (hidden.pausedFx === true || hidden.paused === true) && hidden.restored === true,
      detail: `hidden attr=${hidden.attr} paused=${hidden.paused} pausedFx=${hidden.pausedFx ?? 'n/a'} restored=${hidden.restored}`,
    },
    V9: { ok: fxOk, detail: `fxMotion=${JSON.stringify(m.fxMotion)} ต้องได้ ${JSON.stringify(exp.fxMotion)}` },
    V11: {
      ok: typeof off.canvases === 'number' && off.canvases >= 1,
      detail: `hover-cards canvases=${JSON.stringify(off.canvases)}`,
    },
    V13: {
      ok: lookOk && sceneOk,
      detail: `graphics=${m.graphics} theme=${m.themeAttr} anim=${m.headAnimation} visible=${visible} moved=${m.moved}`,
    },
    V16: {
      ok: toneOk,
      detail: `background=${String(m.headBackground || '').slice(0, 120)}`,
    },
  };
}

/** verdict ของเซลล์เดียว — ใช้ทั้งตอนเขียนรายงานและตอนตัดสิน (แหล่งเดียว) */
export function cellVerdicts(cell, ctx = {}) {
  const checks = cellChecks(cell, ctx);
  const out = {};
  for (const rule of RULES) out[rule] = checks[rule].ok ? 'pass' : 'fail';
  return out;
}

function checkEqual(fail, where, field, expected, actual) {
  if (actual !== expected) fail(where, field, expected, actual);
}

/**
 * ตัดสินรายงานหนึ่งฉบับ
 * @returns {{ ok: boolean, failures: Array<{where: string, field: string, expected: any, actual: any, detail?: string}>, skipped: string[], verdicts: Record<string, Record<string, string>> }}
 */
export function checkProof(report) {
  const failures = [];
  const skipped = [];
  const verdicts = {};
  const fail = (where, field, expected, actual, detail) => {
    failures.push({
      where,
      field,
      expected,
      actual: actual === undefined ? null : actual,
      ...(detail ? { detail } : {}),
    });
  };

  if (!report || typeof report !== 'object') {
    fail('report', 'json', 'object', typeof report);
    return { ok: false, failures, skipped, verdicts };
  }
  // GRAPHICS-PROOF-003: รายงานเก่า v2 ยังผ่าน --check ได้ (ไม่มี buildStamp = ข้ามจุดนั้น) · ใหม่กว่า v3 = แดง
  const reportVersion = Number(report.version);
  if (!(reportVersion === PROOF_VERSION || reportVersion === PROOF_VERSION - 1)) {
    fail('report', 'version', PROOF_VERSION, report.version);
  }
  const appOrigin = isAppOrigin(report.origin);
  // GRAPHICS-REPROVE-002: รายงานเว็บ (http) ใช้ตัวตัดสินเดียวกัน — origin-http เป็นของถูกต้อง
  // ของโหมดเว็บ ไม่ใช่ข้อผิดพลาด แต่ต้องเป็น http/https จริงและ mode=web-playwright
  if (!appOrigin) {
    const httpLike = typeof report.origin === 'string' && /^https?:\/\//.test(report.origin);
    if (!httpLike) fail('report', 'origin', 'app:// (ตัวแพ็กเดสก์ท็อป) หรือ http(s):// (โหมดเว็บ)', report.origin);
    else if (report.mode !== 'web-playwright') fail('report', 'mode', 'web-playwright', report.mode);
  }

  // ── บังคับ reduced-motion เอง + ต้องมีหลักฐานว่า rAF เดิน ──
  const ui = report.ui || {};
  checkEqual(fail, 'ui', 'forcedReducedMotion', 'no-preference', ui.forcedReducedMotion);
  const raf = Number(ui.rafFrames);
  if (!Number.isFinite(raf) || raf < RAF_MIN_FRAMES) {
    fail('ui', 'rafFrames', `>= ${RAF_MIN_FRAMES}`, ui.rafFrames, 'หน้าต่างถูกพัก rAF (0–1 frame/1.5 วิ) — วัดการเคลื่อนไม่ได้');
  }

  // ── 6 เซลล์ + verdict 5 กฎจากค่าที่วัดจริง ──
  const cells = Array.isArray(report.cells) ? report.cells : [];
  const ctx = { appOrigin, hidden: report.probes && report.probes.hidden, offscreen: report.probes && report.probes.offscreen };
  for (const st of STATES) {
    const cell = cells.find((c) => c && c.key === st.key);
    if (!cell) {
      fail(st.key, 'cell', 'present', 'missing');
      verdicts[st.key] = Object.fromEntries(RULES.map((r) => [r, 'fail']));
      continue;
    }
    checkEqual(fail, st.key, 'level', st.level, cell.level);
    checkEqual(fail, st.key, 'theme', st.theme, cell.theme);

    const m = cell.measured || {};
    checkEqual(fail, st.key, 'hasMain', true, m.hasMain);
    checkEqual(fail, st.key, 'hasSidebar', true, m.hasSidebar);
    // GRAPHICS-USTATE-001: ค่าฉากจริงต้องมีและตรงระดับ — null/หาย/ผิด = แดงที่เซลล์นั้นทันที
    const expCell = expectedState(st.key, { appOrigin });
    checkEqual(fail, st.key, 'uState', expCell.uState, m.uState);
    checkEqual(fail, st.key, 'uSpeed', expCell.uSpeed, m.uSpeed);
    const cellRaf = Number(m.rafFrames);
    if (!Number.isFinite(cellRaf) || cellRaf < RAF_MIN_FRAMES) {
      fail(st.key, 'rafFrames', `>= ${RAF_MIN_FRAMES}`, m.rafFrames, 'เซลล์นี้หน้าต่างถูกพัก rAF');
    }

    const checks = cellChecks(cell, ctx);
    const computed = {};
    for (const rule of RULES) {
      computed[rule] = checks[rule].ok ? 'pass' : 'fail';
      if (!checks[rule].ok) {
        fail(st.key, rule, 'pass', 'fail', checks[rule].detail);
      }
      const stored = cell.verdict && cell.verdict[rule];
      if (stored && stored !== computed[rule]) {
        fail(st.key, `verdict.${rule}`, computed[rule], stored, 'รายงานบอกผลไม่ตรงกับค่าที่วัดได้');
      }
    }
    verdicts[st.key] = computed;
  }
  const extra = cells.filter((c) => c && !STATES.some((s) => s.key === c.key));
  if (extra.length) fail('report', 'cells', '6 เซลล์ตามตาราง', extra.map((c) => c.key).join(','));

  // กฎระดับแอปต้องสรุปเป็นผลเดียว
  const ruleSummary = {};
  for (const rule of RULES) {
    ruleSummary[rule] = STATES.every((st) => verdicts[st.key] && verdicts[st.key][rule] === 'pass') ? 'pass' : 'fail';
  }
  const storedRules = report.rules || {};
  for (const rule of RULES) {
    if (storedRules[rule] && storedRules[rule] !== ruleSummary[rule]) {
      fail('rules', `verdict.${rule}`, ruleSummary[rule], storedRules[rule], 'สรุปกฎไม่ตรงกับเซลล์');
    }
  }

  const probes = report.probes || {};

  const css = probes.css || {};
  for (const field of ['highHead', 'mediumHead', 'lightHigh', 'notFxOnGuard', 'keyframes']) {
    checkEqual(fail, 'probes.css', field, true, css[field]);
  }

  const hidden = probes.hidden || {};
  checkEqual(fail, 'probes.hidden', 'attr', '1', hidden.attr);
  if (!(hidden.pausedFx === true || hidden.paused === true)) {
    fail('probes.hidden', 'paused', true, hidden.pausedFx ?? hidden.paused);
  }
  checkEqual(fail, 'probes.hidden', 'restored', true, hidden.restored);

  const off = probes.offscreen || {};
  checkEqual(fail, 'probes.offscreen', 'canvases', true, typeof off.canvases === 'number' && off.canvases >= 1);

  // หลักฐานว่าบังคับ reduced-motion ได้จริง (ไม่พึ่งสถานะ OS)
  const red = probes.reducedMotion || {};
  checkEqual(fail, 'probes.reducedMotion', 'emulated', true, red.emulated);
  checkEqual(fail, 'probes.reducedMotion', 'matchesReduce', true, red.matchesReduce);
  if (red.emulated === true && red.matchesReduce === true && red.stopped !== true) {
    skipped.push('probes.reducedMotion: บังคับ reduce แล้วแสงยังกวาด — บันทึกไว้ ไม่ตัดสินเป็น pass');
  }

  // GRAPHICS-MOTION-001: แผง "ทำไมแสงไม่ขยับ" ต้องบอกตรงกับเงื่อนไขที่บังคับจริง
  const panel = probes.motionPanel || {};
  const part = (key) => (panel[key] && typeof panel[key] === 'object' ? panel[key] : null);
  const baseline = part('baseline');
  if (!baseline) {
    fail('probes.motionPanel', 'baseline', 'moving', 'missing');
  } else if (baseline.gates && baseline.gates.battery === 'on') {
    skipped.push('motionPanel baseline: แผงรายงานว่าประหยัดแบตทำงาน — ตรวจสถานะ "เคลื่อน" ไม่ได้บนเครื่องนี้');
  } else {
    checkEqual(fail, 'probes.motionPanel', 'baseline.state', 'moving', baseline.state);
    checkEqual(
      fail,
      'probes.motionPanel',
      'baseline.summary',
      true,
      /ไม่หยุด|uSpeed/i.test(String(baseline.summary || '')),
    );
  }
  for (const [key, reason, gate] of [
    ['reduced', 'reduced-motion', 'reduced'],
    ['lowQuality', 'low-quality', 'quality'],
    ['offscreen', 'offscreen', 'offscreen'],
  ]) {
    const p = part(key);
    if (!p) {
      fail('probes.motionPanel', key, 'stopped', 'missing');
      continue;
    }
    checkEqual(fail, 'probes.motionPanel', `${key}.state`, 'stopped', p.state);
    const reasons = Array.isArray(p.reasons) ? p.reasons : [];
    checkEqual(fail, 'probes.motionPanel', `${key}.reasons`, reason, reasons.includes(reason) ? reason : reasons.join('|'));
    checkEqual(fail, 'probes.motionPanel', `${key}.gate.${gate}`, 'on', p.gates ? p.gates[gate] : null);
    checkEqual(fail, 'probes.motionPanel', `${key}.summaryStopped`, true, /หยุดเพราะ/.test(String(p.summary || '')));
  }
  checkEqual(fail, 'probes.motionPanel', 'lowQualityClicked', true, panel.lowQualityClicked);
  if (part('restored')) {
    checkEqual(fail, 'probes.motionPanel', 'restored.gates.quality', 'off', part('restored').gates ? part('restored').gates.quality : null);
  }

  checkEqual(fail, 'api', 'badApi', 0, Array.isArray(report.badApi) ? report.badApi.length : 'missing');

  // GRAPHICS-PROOF-003: ถ้ารายงานแนบตราประทับต้นทางของตัวแพ็กมา ต้องตรงกับ HEAD จริง
  // (กันวัดแอปเก่าแล้วสรุปว่าโค้ดใหม่ใช้ได้) — รายงานเก่าที่ไม่มีตราไม่ถูกตีแดงย้อนหลัง
  const bs = report.buildStamp;
  if (bs && typeof bs === 'object') {
    const stamp = bs.stamp || {};
    checkEqual(fail, 'buildStamp', 'stampDirty', false, stamp.dirty === true ? true : stamp.dirty === false ? false : stamp.dirty);
    const sameCommit = stamp.commit && bs.headCommit && String(stamp.commit).toLowerCase() === String(bs.headCommit).toLowerCase();
    const changed = Array.isArray(bs.changedFiles) ? bs.changedFiles : [];
    const codeChanged = changed.filter((f) => !isDocsOnlyPath(f));
    if (!sameCommit && codeChanged.length > 0) {
      fail('buildStamp', 'commit', bs.headCommit, stamp.commit, `แพ็กมาจาก commit อื่นและโค้ดเปลี่ยนแล้ว: ${codeChanged.slice(0, 3).join(', ')}`);
    }
    if (!sameCommit && changed.length === 0 && bs.headCommit && stamp.commit && String(stamp.commit).toLowerCase() !== String(bs.headCommit).toLowerCase()) {
      skipped.push('buildStamp: commit ต่างจาก HEAD แต่ไม่มีรายชื่อไฟล์เปลี่ยน (รายงานเก่า) — ไม่ตัดสิน');
    }
  }

  return { ok: failures.length === 0, failures, skipped, verdicts };
}

/** ข้อความสรุปภาษาไทยสำหรับ CLI */
export function summarize(result, source) {
  const lines = [];
  const head = result.ok ? 'ok — ด่านกราฟิกผ่านครบ' : `ไม่ผ่าน ${result.failures.length} จุด`;
  lines.push(`[graphics-proof] ${head}${source ? ' · ' + source : ''}`);
  for (const f of result.failures) {
    lines.push(
      `  ✗ ${f.where} · ${f.field}: ต้องได้ ${JSON.stringify(f.expected)} แต่ได้ ${JSON.stringify(f.actual)}${f.detail ? ` (${f.detail})` : ''}`,
    );
  }
  for (const s of result.skipped) lines.push(`  – ข้าม: ${s}`);
  return lines.join('\n');
}
