// ────────────────────────────────────────────────────────────────────────────
// Stripe = opt-in (C2-PAY-001)
//
// ร้านนี้ขายด้วย "โอน/PromptPay → ไลเซนส์ที่เซ็นเอง" เป็นทางหลัก
// Stripe/บัตรเป็นทางเลือก ⇒ ค่าเริ่มต้นต้องปิด และต้องมีสวิตช์เดียวที่เปิดได้
// เทสต์นี้ล็อกข้อเท็จจริง 3 ข้อ:
//   1) transport จริงโยน error ถ้าไม่ส่ง enabled:true ตรง ๆ
//   2) config อ่านเฉพาะ STRIPE_LIVE_ENABLED (ค่าเริ่มต้น false)
//   3) ไม่มีโค้ดที่ไหนอ่าน process.env.STRIPE_ENABLED เป็นสวิตช์ (กับดักชื่อคล้าย)
// ────────────────────────────────────────────────────────────────────────────
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLiveStripeTransport, LiveStripeTransportDisabledError } from '../src/services/stripe-checkout';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, '..', 'src');

type TransportOpts = Parameters<typeof createLiveStripeTransport>[0];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

describe('Stripe live transport — opt-in เท่านั้น', () => {
  test('enabled ไม่ใช่ true = โยน LiveStripeTransportDisabledError', () => {
    for (const enabled of [false, undefined]) {
      assert.throws(
        () => createLiveStripeTransport({ enabled, secretKey: 'sk_test_dummy' } as TransportOpts),
        LiveStripeTransportDisabledError,
        `enabled=${String(enabled)} ต้องถูกปฏิเสธ`
      );
    }
  });

  test('enabled:true แต่ไม่มี secretKey = TypeError (ไม่ยิงเน็ต)', () => {
    assert.throws(() => createLiveStripeTransport({ enabled: true, secretKey: '  ' } as TransportOpts), TypeError);
  });

  test('config เปิดด้วย STRIPE_LIVE_ENABLED เท่านั้น และค่าเริ่มต้นคือ false', () => {
    const configSrc = fs.readFileSync(path.join(SRC, 'config', 'index.ts'), 'utf8');
    assert.match(
      configSrc,
      /STRIPE_LIVE_ENABLED\s*\|\|\s*'false'\)\s*===\s*'true'/,
      'liveEnabled ต้องอ่าน STRIPE_LIVE_ENABLED และ default false'
    );
    assert.ok(configSrc.includes('liveEnabled:'), 'config ต้องมีฟิลด์ liveEnabled');
  });

  test('ไม่มีโค้ดไหนอ่าน process.env.STRIPE_ENABLED เป็นสวิตช์', () => {
    const offenders = walk(SRC)
      .filter((f) => /process\.env\.STRIPE_ENABLED/.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f));
    assert.deepEqual(offenders, [], `พบการอ่าน STRIPE_ENABLED (ไม่มีผลจริง): ${offenders.join(', ')}`);
  });

  test('ทุกจุดที่สร้าง live transport ต้องส่ง enabled มาจาก config', () => {
    const callers = walk(SRC).filter((f) => /createLiveStripeTransport\(/.test(fs.readFileSync(f, 'utf8')) && !f.endsWith('stripe-checkout.ts'));
    for (const f of callers) {
      const text = fs.readFileSync(f, 'utf8');
      const at = text.indexOf('createLiveStripeTransport(');
      const snippet = text.slice(at, at + 400);
      assert.match(snippet, /enabled:\s*config\.stripe\.liveEnabled/, `${path.relative(SRC, f)} ต้องส่ง enabled: config.stripe.liveEnabled`);
    }
  });
});
