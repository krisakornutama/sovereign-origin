// run-with-signals.mjs — ตัวรัน node --test ที่ไม่ทิ้งสาเหตุตายของโปรเซสลูก
//
// ทำไมต้องมี: spec reporter (ค่าเริ่มต้น) ทิ้ง exitCode/signal ของ child ที่ตายเงียบ
// => เหลือแค่ 'test failed' ระดับไฟล์ + บรรทัด 1 ไม่มี assertion ใดอธิบายได้
// (เคสจริงเครื่องนี้: auditSearchBounds ตายทั้งไฟล์ 2 รอบใต้โหลด verify, รันเดี่ยวและ
//  รันชุดเต็มตรง ๆ ผ่าน 3/3 รอบ — ไฟล์ที่ตายสลับกันไปเรื่อย ๆ ทุกไฟล์ที่รันต่อจากไฟล์อื่น)
// สาเหตุเหนือชั้นที่พิสูจน์แล้ว: V8 GC crash ใน Node 24.15.0 (nodejs/node#62393,
// leaptiering BaselineOutOfLinePrologue อ่านค่าตัวเลขเล็กเป็น heap pointer ตอน MarkCompact;
// บน Windows คือ nodejs/node#65756 exitCode 0xC0000005) — แก้ที่ตัวรันเทสต์ไม่ใช่ไฟล์เทสต์:
//   (1) --no-sparkplug: ไม่เข้า builtin ที่พังเลย (ใส่เฉพาะเทสต์ ไม่แตะ start/dev)
//       ถอด flag นี้ออกได้เมื่อ V8 fix (nodejs/node#65753) ลง 24.x release แล้ว
//       — มีเทสต์คุมตำแหน่ง flag ไว้ (tools/test/no-sparkplug-pin.test.mjs)
//   (2) อ่าน test:complete (details.error.exitCode/signal/cause) แล้วพิมพ์ชื่อไฟล์ที่ตาย
//       ทั้งตอนเกิดและซ้ำเป็นบรรทัดสุดท้าย (CI อ่านผ่าน tail จะไม่พลาด)
//       — ถ้า child ตายอีกด้วย flag นี้เปิดอยู่ = บั๊กคนละตัว รายงานจะบอก signal เอง
//
// กติกา: ตัวนี้ต้องไม่เปลี่ยนผลตัดสิน — exit code คำนวณจาก pass/fail ของ runner ตรง ๆ
//        (stream ไม่มี exitCode property ให้อ่าน) และข้อความ spec เดิมพิมพ์เหมือนเดิม
//        (แค่เพิ่มบล็อกท้ายเมื่อมี child ตาย) · test เป็น .ts ต้องรันผ่าน tsx เท่านั้น
import { run } from 'node:test';
import { spec } from 'node:test/reporters';
import { globSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** อ่านอีเวนต์ test:complete แบบ data ตรง ๆ (run() stream ส่ง event.data) */
export function isDeadChild(completeData) {
  const err = completeData?.details?.error;
  if (!err) return null;
  const cause = String(err.cause ?? err.message ?? '');
  const crashed = err.exitCode != null || err.signal != null;
  if (crashed && cause === 'test failed') {
    return { name: completeData.name ?? '(unknown file)', exitCode: err.exitCode ?? null, signal: err.signal ?? null };
  }
  return null;
}

export function deadChildLines(dead) {
  if (!dead?.length) return [];
  const lines = [`‼ dead child process${dead.length > 1 ? 'es' : ''} in this run (child died without reporting — not an assertion failure):`];
  for (const d of dead) {
    const why = d.signal
      ? `killed by ${d.signal}`
      : `exited with code ${d.exitCode}${d.exitCode === 3221225477 || d.exitCode === -1073741819 ? ' (0xC0000005 access violation)' : ''}`;
    lines.push(`- ${d.name}: the process was ${why} without reporting a failure`);
  }
  return lines;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const files = globSync('tests/*.test.ts').sort();
  const stream = run({
    files,
    concurrency: 1,
    execArgv: ['--no-sparkplug'],
  });
  const dead = [];
  let sawFailure = false;
  stream.on('test:complete', (data) => {
    const d = isDeadChild(data);
    if (d) {
      dead.push(d);
      for (const l of deadChildLines([d])) process.stdout.write(`${l}\n`);
    }
    if (data?.details?.error) sawFailure = true;
  });
  stream.compose(spec).pipe(process.stdout);
  await new Promise((resolve) => stream.on('end', resolve));
  if (dead.length) {
    for (const l of deadChildLines(dead)) process.stdout.write(`${l}\n`);
  }
  process.exitCode = sawFailure ? 1 : 0;
}
