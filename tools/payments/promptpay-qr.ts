// tools/payments/promptpay-qr.ts — สร้าง PromptPay payload + ภาพ QR จากราคาจริงใน pricing.json
//
// ที่มา: C2-PAY-001 — `buildPromptPayPayload` มีอยู่แต่ไม่มีใครเรียก และหน้าเว็บไม่มี QR เลย
// ร้านนี้ขายด้วย "โอน/PromptPay → ไลเซนส์ที่เซ็นเอง" เป็นทางหลัก ⇒ QR ต้องสร้างจากราคาเดียวกับ pricing.json
// (ไม่ใช่พิมพ์ยอดมือ) และต้องไม่เพิ่ม dependency: `qrcode` มีอยู่ใน sovereign-os/core-api แล้ว
//
// ใช้:
//   node tools/payments/promptpay-qr.mjs --tier home --target 0812345678 --out portfolio/qr/home.svg
//   node tools/payments/promptpay-qr.mjs --amount 1590 --target 0812345678
// เป้า (target) = เบอร์มือถือ 0xxxxxxxxx หรือเลขบัตรประชาชน 13 หลัก · รับจาก --target หรือ env PROMPTPAY_TARGET
// fail-closed: ไม่มีเป้า / เป้าผิดรูป / tier ไม่มีจริง = exit 1 และไม่เขียนไฟล์ใด ๆ
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPromptPayPayload, normalizePromptPayTarget, formatThbAmount } from '../../sovereign-os/core-api/src/services/promptpay';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..', '..');
const CORE_API = path.join(ROOT, 'sovereign-os', 'core-api');
const requireFromCoreApi = createRequire(path.join(CORE_API, 'package.json'));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const QRCode = requireFromCoreApi('qrcode') as {
  toString(text: string, opts: Record<string, unknown>): Promise<string>;
};

function fail(message: string): never {
  process.stderr.write(`✗ ${message}\n`);
  process.exit(1);
}

function parseArgs(argv: string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = 'true';
    }
  }
  return flags;
}

function usage(): never {
  process.stderr.write(
    [
      'PromptPay QR — ยอดต้องมาจาก pricing.json หรือ --amount ที่ระบุเอง',
      '',
      '  --tier home|business|pro   ใช้ราคาบาทของแพ็กเกจนั้นจาก portfolio/pricing.json',
      '  --amount <บาท>             ระบุยอดเอง (ใช้ร่วมกับ --tier ไม่ได้)',
      '  --target <เบอร์/เลขบัตร>    เบอร์ 0xxxxxxxxx หรือเลขบัตร 13 หลัก (หรือ env PROMPTPAY_TARGET)',
      '  --name "<ชื่อผู้รับ>"       ค่าเริ่มต้น SOVEREIGN (หรือ env PROMPTPAY_NAME)',
      '  --out <ไฟล์.svg>           เขียนภาพ QR + ไฟล์ .json คู่กัน (ไม่ระบุ = พิมพ์ payload ออก stdout)',
      '',
      'exit: 0 = สร้างได้ · 1 = ไม่ผ่าน (ไม่เขียนไฟล์)',
      '',
    ].join('\n')
  );
  process.exit(1);
}

async function main(): Promise<void> {
  const flags = parseArgs(process.argv.slice(2));
  if (flags.help === 'true' || flags.h === 'true') usage();

  const pricingPath = path.join(ROOT, 'portfolio', 'pricing.json');
  const pricing = JSON.parse(fs.readFileSync(pricingPath, 'utf8')) as {
    tiers: { id: string; name: string; thb: number }[];
  };

  let amountThb: number;
  if (flags.tier) {
    if (flags.amount) fail('ใช้ --tier กับ --amount พร้อมกันไม่ได้ — เลือกอย่างเดียว');
    const tier = pricing.tiers.find((t) => t.id === flags.tier);
    if (!tier) fail(`ไม่พบ tier "${flags.tier}" ใน portfolio/pricing.json (มี: ${pricing.tiers.map((t) => t.id).join(', ')})`);
    amountThb = Number(tier.thb);
  } else if (flags.amount) {
    amountThb = Number(flags.amount);
  } else {
    usage();
    return;
  }
  if (!Number.isFinite(amountThb) || amountThb <= 0) fail('--amount ต้องเป็นจำนวนบวก (บาท)');

  const rawTarget = flags.target || process.env.PROMPTPAY_TARGET || '';
  if (!rawTarget.trim()) {
    fail('ไม่มีเป้า PromptPay — ใส่ --target หรือตั้ง PROMPTPAY_TARGET (เบอร์มือถือ 0xxxxxxxxx หรือเลขบัตร 13 หลัก)');
  }
  const normalized = normalizePromptPayTarget(rawTarget);
  if (!normalized) {
    fail(`เป้า "${rawTarget}" ใช้เป็น PromptPay ไม่ได้ — ต้องเป็นเบอร์ 0xxxxxxxxx หรือเลขบัตรประชาชน 13 หลัก (เลขบัญชีธนาคารใช้ไม่ได้)`);
  }

  const payload = buildPromptPayPayload({
    target: rawTarget,
    amountThb,
    name: flags.name || process.env.PROMPTPAY_NAME || 'SOVEREIGN',
  });
  if (!payload) fail('สร้าง payload ไม่สำเร็จ (ตรวจเป้าอีกครั้ง)');

  const out = flags.out && flags.out !== 'true' ? path.resolve(ROOT, flags.out) : '';
  if (out) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const svg = await QRCode.toString(payload, { type: 'svg', margin: 1, width: 320 });
    fs.writeFileSync(out, svg, 'utf8');
    fs.writeFileSync(
      `${out}.json`,
      JSON.stringify({ provider: 'promptpay', tier: flags.tier || null, amountThb, target: normalized, payload }, null, 2) + '\n',
      'utf8'
    );
    process.stdout.write(`file=${path.relative(ROOT, out).replace(/\\/g, '/')}\n`);
  }
  process.stdout.write(`amount=${formatThbAmount(amountThb)}\n`);
  process.stdout.write(`payload=${payload}\n`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
