#!/usr/bin/env node
/* ── ด่านราคา QR: pricing-check ต้องจับ QR ที่ยอดไม่ตรง pricing.json (C2-PAY-001) ──
   ที่มา: แผน C2 ข้อ 2 — "tools/order/pricing-check.mjs: ถ้ามี QR ที่ commit ไว้ ยอดใน payload
   ต้องตรง pricing.json" แต่ตอนนั้นยังไม่ได้ทำ ⇒ QR ที่ยอดผิดจะผ่านเงียบ ๆ
   เทสต์นี้สร้างไฟล์ QR ปลอมในโฟลเดอร์ชั่วคราว (CRC ถูกแต่ยอดผิด) แล้วเรียก pricing-check
   ด้วย --qr-dir — ไม่แตะ portfolio/ จริง และลบไฟล์ทิ้งเมื่อจบ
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
const CLI = path.join(REPO, 'tools', 'order', 'pricing-check.mjs');
const PRICING = JSON.parse(fs.readFileSync(path.join(REPO, 'portfolio', 'pricing.json'), 'utf8'));

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'sovereign-qr-gate-'));
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* windows lock */ } });

function crc16(data) {
  let crc = 0xffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc & 0xffff;
}

function tag(id, value) {
  return id + String(value.length).padStart(2, '0') + value;
}

/** payload ที่ CRC ถูกต้อง — ใช้ยอดที่โจทย์กำหนด เพื่อทดสอบว่า "ยอด" คือสิ่งที่ด่านจับ */
function payloadWithAmount(amount) {
  const m = tag('02', 'A000000677010112') + tag('03', '66812345678');
  const body =
    tag('00', '01') +
    tag('01', '12') +
    tag('29', m) +
    tag('52', '0000') +
    tag('53', '764') +
    tag('54', String(amount)) +
    tag('58', 'TH') +
    tag('59', 'SOVEREIGN') +
    tag('60', 'BANGKOK') +
    tag('61', '10100');
  return body + '6304' + crc16(body + '6304').toString(16).toUpperCase().padStart(4, '0');
}

function writeQr(dir, file, data) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function run(dir) {
  return spawnSync(process.execPath, [CLI, '--qr-dir', dir], { cwd: REPO, encoding: 'utf8', windowsHide: true });
}

describe('pricing-check: ด่านราคาของ QR ที่ commit ไว้', () => {
  test('ยังไม่มี QR ที่ commit = ไม่แดง แต่ต้องรายงานชัด', () => {
    const dir = path.join(TMP, 'empty');
    fs.mkdirSync(dir, { recursive: true });
    const r = run(dir);
    assert.equal(r.status, 0, `ยังไม่มีไฟล์ต้องไม่ล้ม (exit ${r.status}): ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /ยังไม่มี QR ที่ commit/, 'ต้องบอกตรง ๆ ว่ายังไม่มี QR');
  });

  test('โฟลเดอร์ยังไม่มีจริง (default path) ก็ต้องไม่พัง', () => {
    const r = spawnSync(process.execPath, [CLI, '--qr-dir', path.join(TMP, 'does-not-exist')], {
      cwd: REPO, encoding: 'utf8', windowsHide: true,
    });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /ยังไม่มี QR ที่ commit/);
  });

  test('QR ยอดตรงราคา = ผ่าน', () => {
    const dir = path.join(TMP, 'ok');
    const home = PRICING.tiers.find((t) => t.id === 'home');
    writeQr(dir, 'home.svg.json', { provider: 'promptpay', tier: 'home', amountThb: home.thb, payload: payloadWithAmount(home.thb) });
    const r = run(dir);
    assert.equal(r.status, 0, `ยอดตรงต้องผ่าน: ${r.stdout}${r.stderr}`);
  });

  test('QR ยอดผิด (CRC ถูก) = แดง พร้อมบอกยอดที่เจอ vs ที่ควรเป็น', () => {
    const dir = path.join(TMP, 'wrong-amount');
    const home = PRICING.tiers.find((t) => t.id === 'home');
    const wrong = home.thb - 400;
    writeQr(dir, 'home.svg.json', { provider: 'promptpay', tier: 'home', amountThb: wrong, payload: payloadWithAmount(wrong) });
    const r = run(dir);
    assert.equal(r.status, 1, 'ยอดไม่ตรงต้อง exit 1');
    const out = `${r.stdout}${r.stderr}`;
    assert.ok(out.includes(String(wrong)), `ต้องบอกยอดที่เจอ (${wrong}): ${out}`);
    assert.ok(out.includes(String(home.thb)), `ต้องบอกยอดที่ควรเป็น (${home.thb}): ${out}`);
  });

  test('QR ที่ decode ไม่ได้ = แดง', () => {
    const dir = path.join(TMP, 'bad-payload');
    writeQr(dir, 'home.svg.json', { provider: 'promptpay', tier: 'home', payload: '0002016304FFFF' });
    const r = run(dir);
    assert.equal(r.status, 1, 'payload เสียต้อง exit 1');
    assert.match(`${r.stdout}${r.stderr}`, /decode|อ่านยอด|tag 54/i);
  });

  test('QR ไม่ระบุ tier = แดง (ไม่มีอะไรเทียบราคา)', () => {
    const dir = path.join(TMP, 'no-tier');
    writeQr(dir, 'mystery.svg.json', { provider: 'promptpay', payload: payloadWithAmount(1990) });
    const r = run(dir);
    assert.equal(r.status, 1, 'ไม่ระบุ tier ต้อง exit 1');
  });

  test('tier ที่ไม่มีใน pricing.json = แดง', () => {
    const dir = path.join(TMP, 'bad-tier');
    writeQr(dir, 'x.svg.json', { provider: 'promptpay', tier: 'enterprise', payload: payloadWithAmount(1990) });
    const r = run(dir);
    assert.equal(r.status, 1);
  });
});
