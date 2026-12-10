// tools/graphics/proof-matrix.mjs
// ตารางค่าที่ "ตัวแพ็กเดสก์ท็อป" ต้องได้ + ตัวตัดสินผลของด่านพิสูจน์กราฟิก
// งาน GRAPHICS-PROOF-001 — แยกจากตัวเก็บค่า (proof.mjs) เพื่อทดสอบได้โดยไม่ต้องเปิดแอป
//
// ที่มาของทุกค่า: GRAPHICS-V10/V13/V16 (แสงเฉียงหัวหน้า), V6 (ระดับ), V8 (พักเมื่อซ่อน),
// V9 (fx-on ของแอป), V11 (หยุดฉากนอกจอ) — ค่าที่พิสูจน์แล้วรอบ cleanup 10/12/69
//
// กติกาสำคัญ: ค่าที่ "ข้ามการวัด" ต้องรายงานว่าข้าม ไม่ใช่ปล่อยผ่านเงียบ ๆ
// (เครื่องนี้เปิด Windows reduced-motion จึงวัดการกวาดของแสงตรง ๆ ไม่ได้ทุกครั้ง)

export const PROOF_VERSION = 1;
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
    headVisible: high ? true : medium ? dark : false,
    hasGradient: !(level === 'low'),
    animationName: high ? 'fx-v10-diag' : 'none',
    staticPosition: medium,
    // ธีมสว่างระดับสูงต้องเป็นโทนเข้มที่มองเห็นบนพื้นสว่าง (V16)
    lightTone: key === 'high/light' ? 'rgba(5,122,85,0.14)' : null,
    fxMotion: appOrigin ? (level === 'low' ? null : 'on') : null,
  };
}

function checkEqual(fail, where, field, expected, actual) {
  if (actual !== expected) fail(where, field, expected, actual);
}

/**
 * ตัดสินรายงานหนึ่งฉบับ
 * @returns {{ ok: boolean, failures: Array<{where: string, field: string, expected: any, actual: any}>, skipped: string[] }}
 */
export function checkProof(report) {
  const failures = [];
  const skipped = [];
  const fail = (where, field, expected, actual) => {
    failures.push({ where, field, expected, actual: actual === undefined ? null : actual });
  };

  if (!report || typeof report !== 'object') {
    fail('report', 'json', 'object', typeof report);
    return { ok: false, failures, skipped };
  }
  checkEqual(fail, 'report', 'version', PROOF_VERSION, report.version);
  const appOrigin = isAppOrigin(report.origin);
  if (!appOrigin) fail('report', 'origin', 'app:// (ตัวแพ็กเดสก์ท็อป)', report.origin);

  const reduced = report.reducedMotion === true;
  if (reduced) {
    skipped.push('motion: เครื่องเปิด prefers-reduced-motion — ไม่วัดการกวาดของแสง (ค่าอื่นยังตรวจครบ)');
  }

  const states = report.states && typeof report.states === 'object' ? report.states : {};
  for (const st of STATES) {
    const act = states[st.key];
    if (!act) {
      fail(st.key, 'state', 'present', 'missing');
      continue;
    }
    const exp = expectedState(st.key, { appOrigin });
    checkEqual(fail, st.key, 'graphics', exp.level, act.graphics);
    checkEqual(fail, st.key, 'themeAttr', exp.theme, act.themeAttr === undefined ? act.theme : act.themeAttr);
    checkEqual(fail, st.key, 'fxMotion', exp.fxMotion, act.fxMotion);

    const head = act.headBefore || {};
    const visible = head.display !== 'none' && normalize(head.opacity) !== '0' && head.hasGradient === true;
    checkEqual(fail, st.key, 'headVisible', exp.headVisible, visible);
    checkEqual(fail, st.key, 'hasGradient', exp.hasGradient, head.hasGradient === true);
    checkEqual(fail, st.key, 'animationName', exp.animationName, head.animationName);

    if (exp.staticPosition) {
      checkEqual(fail, st.key, 'motion.moved', false, act.motion ? act.motion.moved : 'missing');
    }

    if (exp.lightTone) {
      const hasTone = normalize(head.backgroundImage).includes(normalize(exp.lightTone));
      checkEqual(fail, st.key, 'lightTone', exp.lightTone, hasTone ? exp.lightTone : String(head.backgroundImage || '').slice(0, 120));
    }

    checkEqual(fail, st.key, 'hasMain', true, act.hasMain);
    checkEqual(fail, st.key, 'hasSidebar', true, act.hasSidebar);

    if (st.level === 'high') {
      const motion = act.motion || {};
      if (reduced || motion.skipped) {
        skipped.push(`motion ${st.key}: ไม่วัดการกวาด (${motion.skipped || 'prefers-reduced-motion'})`);
      } else {
        checkEqual(fail, st.key, 'motion.moved', true, motion.moved);
      }
    }
  }

  const probes = report.probes || {};
  const css = probes.css || {};
  for (const field of ['highHead', 'mediumHead', 'lightHigh', 'notFxOnGuard', 'keyframes']) {
    checkEqual(fail, 'probes.css', field, true, css[field]);
  }

  const hidden = probes.hidden || {};
  checkEqual(fail, 'probes.hidden', 'attr', '1', hidden.attr);
  checkEqual(fail, 'probes.hidden', 'paused', true, hidden.paused);
  checkEqual(fail, 'probes.hidden', 'restored', true, hidden.restored);

  const off = probes.offscreen || {};
  checkEqual(fail, 'probes.offscreen', 'canvases', true, typeof off.canvases === 'number' && off.canvases >= 1);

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

  return { ok: failures.length === 0, failures, skipped };
}

/** ข้อความสรุปภาษาไทยสำหรับ CLI */
export function summarize(result, source) {
  const lines = [];
  const head = result.ok ? 'ok — ด่านกราฟิกผ่านครบ' : `ไม่ผ่าน ${result.failures.length} จุด`;
  lines.push(`[graphics-proof] ${head}${source ? ' · ' + source : ''}`);
  for (const f of result.failures) {
    lines.push(`  ✗ ${f.where} · ${f.field}: ต้องได้ ${JSON.stringify(f.expected)} แต่ได้ ${JSON.stringify(f.actual)}`);
  }
  for (const s of result.skipped) lines.push(`  – ข้าม: ${s}`);
  return lines.join('\n');
}
