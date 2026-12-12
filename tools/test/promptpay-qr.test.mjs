#!/usr/bin/env node
/* ── PromptPay QR: payload + ภาพ QR จาก pricing.json (C2-PAY-001) ─────────────
   ที่มา: `buildPromptPayPayload` มีอยู่แล้วแต่ไม่มีใครเรียก และหน้าเว็บไม่มี QR เลย
   เครื่องมือนี้คือทางเดียวที่สร้าง QR — ยอดต้องมาจาก pricing.json (กัน QR ที่ยอดไม่ตรงราคา)

   ใช้:
     node tools/payments/promptpay-qr.mjs --tier home --target 0812345678 --out portfolio/qr/home.svg
     node tools/payments/promptpay-qr.mjs --amount 1990 --target 0812345678
   เป้า (target) มาจาก --target หรือ env PROMPTPAY_TARGET (เบอร์ 0xxxxxxxxx หรือเลขบัตร 13 หลัก)
   ไม่มีเป้า = exit 1 และไม่เขียนไฟล์ใด ๆ (fail-closed)
*/
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const CLI = path.join(REPO, 'tools', 'payments', 'promptpay-qr.mjs');
const PRICING = JSON.parse(fs.readFileSync(path.join(REPO, 'portfolio', 'pricing.json'), 'utf8'));

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sovereign-promptpay-'));
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* windows lock */ } });

function run(args, extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  delete env.PROMPTPAY_TARGET;
  Object.assign(env, extraEnv);
  return spawnSync(process.execPath, [CLI, ...args], { cwd: REPO, encoding: 'utf8', windowsHide: true, env });
}

/** CRC16-CCITT (XMODEM) — คำนวณเองในเทสต์ ไม่ใช้โค้ดของเครื่องมือ */
function crc16(data) {
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc & 0xffff;
}

/** อ่าน tag ของ EMVCo: id(2) + len(2) + value */
function readTag(payload, id) {
  let i = 0;
  while (i + 4 <= payload.length) {
    const tag = payload.slice(i, i + 2);
    const len = Number(payload.slice(i + 2, i + 4));
    if (!Number.isFinite(len)) return null;
    const value = payload.slice(i + 4, i + 4 + len);
    if (tag === id) return value;
    i += 4 + len;
  }
  return null;
}

describe('promptpay-qr — สร้าง QR จาก pricing.json', () => {
  test('--tier home: payload มียอด = ราคาบาทของ pricing.json และ CRC ถูก', (t) => {
    if (!fs.existsSync(CLI)) { assert.fail('ไม่พบ tools/payments/promptpay-qr.mjs'); return; }
    const out = path.join(TMP, 'home.svg');
    const r = run(['--tier', 'home', '--target', '0812345678', '--out', out]);
    t.diagnostic(r.stderr);
    assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);

    assert.ok(fs.existsSync(out), 'ต้องเขียนไฟล์ SVG');
    assert.match(fs.readFileSync(out, 'utf8'), /<svg[\s>]/, 'ไฟล์ที่ได้ต้องเป็น SVG');

    const sidecar = JSON.parse(fs.readFileSync(out + '.json', 'utf8'));
    const tier = PRICING.tiers.find((x) => x.id === 'home');
    assert.equal(Number(readTag(sidecar.payload, '54')), tier.thb, `ยอดใน QR ต้องเท่าราคา pricing.json (${tier.thb})`);
    const merchant = readTag(sidecar.payload, '29');
    assert.ok(merchant.includes('A000000677010112'), 'tag 29 ต้องมี AID ของ PromptPay');
    assert.ok(merchant.includes('66812345678'), 'tag 29 ต้องมีเป้าแบบ 66XXXXXXXXX (0812345678 → 66812345678)');
    assert.equal(readTag(sidecar.payload, '53'), '764', 'สกุลเงินต้องเป็น THB');

    const body = sidecar.payload.slice(0, -4);
    const crc = sidecar.payload.slice(-4);
    assert.equal(crc, crc16(body).toString(16).toUpperCase().padStart(4, '0'), 'CRC tag 63 ต้องถูก');
  });

  test('--amount ตรง ๆ ก็ได้ และไม่เขียนไฟล์เมื่อไม่ส่ง --out', (t) => {
    if (!fs.existsSync(CLI)) { assert.fail('ไม่พบ tools/payments/promptpay-qr.mjs'); return; }
    const r = run(['--amount', '1590', '--target', '0812345678']);
    t.diagnostic(r.stderr);
    assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);
    const line = r.stdout.split('\n').find((l) => l.startsWith('payload='));
    assert.ok(line, 'ต้องพิมพ์ payload ออก stdout');
    assert.equal(Number(readTag(line.slice('payload='.length), '54')), 1590);
  });

  test('เป้าจาก env PROMPTPAY_TARGET ใช้ได้', (t) => {
    if (!fs.existsSync(CLI)) { assert.fail('ไม่พบ tools/payments/promptpay-qr.mjs'); return; }
    const r = run(['--amount', '1990'], { PROMPTPAY_TARGET: '0812345678' });
    t.diagnostic(r.stderr);
    assert.equal(r.status, 0, `exit ${r.status}: ${r.stderr}`);
  });

  test('ไม่มีเป้า = exit 1 และไม่เขียนไฟล์', () => {
    if (!fs.existsSync(CLI)) { assert.fail('ไม่พบ tools/payments/promptpay-qr.mjs'); return; }
    const out = path.join(TMP, 'nope.svg');
    const r = run(['--amount', '1990', '--out', out]);
    assert.equal(r.status, 1, 'ไม่มี target ต้อง exit 1');
    assert.equal(fs.existsSync(out), false, 'ต้องไม่เขียนไฟล์เมื่อไม่มีเป้า');
    assert.match(r.stderr, /PROMPTPAY_TARGET|target/, 'ต้องบอกว่าต้องตั้งเป้าอย่างไร');
  });

  test('เป้าผิดรูป = exit 1 (ไม่เดา)', () => {
    if (!fs.existsSync(CLI)) { assert.fail('ไม่พบ tools/payments/promptpay-qr.mjs'); return; }
    const r = run(['--amount', '1990', '--target', '4440626505']);
    assert.equal(r.status, 1, 'เลขบัญชี 10 หลักที่ไม่ขึ้นต้นด้วย 0 ใช้เป็น PromptPay proxy ไม่ได้');
  });

  test('--tier ที่ไม่มีใน pricing.json = exit 1', () => {
    if (!fs.existsSync(CLI)) { assert.fail('ไม่พบ tools/payments/promptpay-qr.mjs'); return; }
    const r = run(['--tier', 'enterprise', '--target', '0812345678']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /tier/i);
  });
});
