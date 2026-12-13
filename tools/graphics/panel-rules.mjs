// panel-rules.mjs — กติกาตัดสินของแผง "ทำไมแสงไม่ขยับ" (GRAPHICS-MOTION-002)
//
// แยกออกจาก panel-check.mjs เพื่อให้เทสต์ใน tools/test เรียกได้โดยไม่เปิดเบราว์เซอร์
// และเพื่อให้ "ด่านแดงเมื่อค่าจริงไม่ตรง" พิสูจน์ได้ด้วย fixture เดียวกัน:
//   evaluateRuns(runs) คืน { ok, checks, failures } โดย failures บอก row ที่ผิด
//   พร้อม observed/expected — ไม่มีทางผ่านเงียบเมื่อค่าที่วัดได้ไม่ตรงกับที่คาด
//
// runs = { normal, reduced } โดยแต่ละรอบมี
//   mediaMatches  — ค่าจริงของ matchMedia('(prefers-reduced-motion: reduce)')
//   verdict       — data-motion-verdict ของแผง (clear|blocked)
//   reasons       — data-shader-motion-reasons (comma list หรือ 'none')
//   summary       — ข้อความสรุปที่แผงแสดง
//   rows          — [{ id, value, source, threshold }]

export const PANEL_ROWS = ['reduced', 'battery', 'offscreen', 'quality', 'hidden'];
const REQUIRED_ROWS = PANEL_ROWS.filter((id) => id !== 'reduced');

const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

function check(id, pass, observed, expected) {
  return { id, pass, observed, expected };
}

/** เหตุผลของรอบหนึ่งเป็น array; 'none' = ไม่มีเงื่อนไขหยุด */
export function reasonList(run) {
  const raw = String(run?.reasons ?? '');
  return raw === '' || raw === 'none' ? [] : raw.split(',').filter(Boolean);
}

export function evaluateRuns(runs) {
  const normal = runs?.normal || {};
  const reduced = runs?.reduced || {};
  const rowsOf = (run) => (Array.isArray(run?.rows) ? run.rows : []);
  const missing = (pick) => PANEL_ROWS.filter((id) => !pick(rowsOf(reduced).find((r) => r.id === id)));

  const missingSource = missing((row) => row && row.source);
  const missingThreshold = missing((row) => row && row.threshold);
  const normalReasons = reasonList(normal);
  const reducedReasons = reasonList(reduced);

  // แถวที่ไม่ใช่ reduced ต้องเท่ากันทั้งสองรอบ — ถ้าเปลี่ยนตาม media query แปลว่าแผงอ่านค่าผิดที่
  const unstable = REQUIRED_ROWS.filter((id) => {
    const a = rowsOf(normal).find((r) => r.id === id)?.value;
    const b = rowsOf(reduced).find((r) => r.id === id)?.value;
    return a !== b;
  });

  const checks = [
    check('normal-media', normal.mediaMatches === false, normal.mediaMatches, false),
    check('reduced-media', reduced.mediaMatches === true, reduced.mediaMatches, true),
    check('reduced-reason', reducedReasons.includes('reduced-motion'), reducedReasons, ['reduced-motion']),
    check('summary-differs', Boolean(normal.summary) && normal.summary !== reduced.summary, normal.summary === reduced.summary ? 'same' : 'different', 'different'),
    check('rows-source', missingSource.length === 0, missingSource, `source on ${PANEL_ROWS.join(',')}`),
    check('rows-threshold', missingThreshold.length === 0, missingThreshold, `threshold on ${PANEL_ROWS.join(',')}`),
    check('verdict-normal', normal.verdict === (normalReasons.length === 0 ? 'clear' : 'blocked'), normal.verdict, normalReasons.length === 0 ? 'clear' : 'blocked'),
    check('verdict-reduced', reduced.verdict === 'blocked', reduced.verdict, 'blocked'),
    check('rows-stable', unstable.length === 0, unstable, `same value in both runs for ${REQUIRED_ROWS.join(',')}`),
  ];

  const failures = checks
    .filter((c) => !c.pass)
    .map((c) => ({ row: c.id, observed: c.observed, expected: c.expected, message: `FAIL row=${c.id} observed=${show(c.observed)} expected=${show(c.expected)}` }));

  return { ok: failures.length === 0, checks, failures };
}
