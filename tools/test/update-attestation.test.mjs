// tools/test/update-attestation.test.mjs — ATTEST-012
//
// ช่องว่างที่เทสต์นี้ล็อก: ตัวอัปเดตเดิมเชื่อ SHA-256 ที่เดินทางมาช่องทางเดียวกับไฟล์
// (HUB manifest หรือ GitHub digest/SHA256SUMS) ⇒ คนที่คุมช่องทางเปลี่ยนทั้งไฟล์และแฮชให้ตรงกันได้
// ตั้งแต่นี้ "ลายเซ็น Ed25519 ที่ pin กุญแจไว้" คือด่านจริง และแฮชเป็นเพียงการผูกไฟล์กับใบรับรอง
//
// ทุกMutation ต้อง "แดง" ก่อนแก้ แล้วจึงเขียว — รัน:
//   node --test tools/test/update-attestation.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  canonicalJson,
  publicKeyFingerprint,
  receiptId,
} from '../attest/document.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const uv = require(path.join(ROOT, 'sovereign-frontend', 'electron', 'update-verify.js'));

const TAG = 'v1.3.12';
const ASSET = 'Sovereign-OS-1.3.12-portable.exe';
const BODY = Buffer.from('MZ-fake-portable-installer-bytes');

function signer() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  return {
    publicKey: publicPem,
    fingerprint: publicKeyFingerprint(publicPem),
    signBody: (body) => crypto.sign(null, Buffer.from(canonicalJson(body), 'utf8'), privateKey).toString('base64'),
  };
}

/** ใบรับรองรูปเดียวกับที่ tools/attest-release.mjs --sign เขียน */
function makeDoc({ key = signer(), tag = TAG, body = BODY, name = ASSET, minVersion = tag, tamper } = {}) {
  const sha256 = crypto.createHash('sha256').update(body).digest('hex');
  const receiptBody = {
    v: 1,
    action: 'artifact.shipped',
    actor: 'release:' + tag,
    artifact: { name, sha256, size: body.length },
    at: 1_700_000_000_000,
    prev: null,
    meta: { tag, minVersion },
  };
  const receipt = {
    v: 1,
    id: receiptId(receiptBody),
    keyId: 'release',
    publicKey: key.publicKey,
    body: receiptBody,
    sig: key.signBody(receiptBody),
  };
  if (tamper) tamper(receipt);
  return {
    v: 1,
    fingerprint: key.fingerprint,
    keyId: 'release',
    artifacts: [{ name, sha256, size: body.length, receiptId: receipt.id }],
    receipts: [receipt],
    minVersion,
  };
}

function pinFor(key) {
  return { fingerprint: key.fingerprint, minVersion: null };
}

function tempFile(bytes = BODY) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sov-att-'));
  const file = path.join(dir, ASSET);
  fs.writeFileSync(file, bytes);
  return file;
}

function hubUpdate(doc, overrides = {}) {
  return {
    source: 'hub',
    attestation: doc,
    assetName: ASSET,
    latest: TAG.replace(/^v/, ''),
    ...overrides,
  };
}

async function verify(doc, opts = {}) {
  const key = opts.key || signer();
  return uv.verifyUpdateDownload({
    u: hubUpdate(doc, opts.u),
    dest: opts.dest || tempFile(opts.fileBody || BODY),
    version: opts.version || TAG,
    currentVersion: opts.currentVersion || '1.1.1',
    pinOverride: opts.pin || pinFor(key),
  });
}

// ─────────────────────────────────────────────────────────────
describe('pin ของกุญแจ release', () => {
  test('ไฟล์ pin ตรงกับกุญแจที่ commit ไว้ (กันคนแก้ข้างเดียว)', () => {
    const pem = fs.readFileSync(path.join(ROOT, 'docs/keys/attest-release.pub.pem'), 'utf8');
    const expected = publicKeyFingerprint(pem);
    const pin = uv.readPin(null);
    assert.equal(pin.fingerprint, expected, 'attest-pin.json ไม่ตรงกับ docs/keys/attest-release.pub.pem');
    assert.match(pin.fingerprint, /^[0-9a-f]{32}$/, 'fingerprint ต้องเป็น hex 32 ตัว');
  });

  test('pin หาย/ผิดรูป = fail-closed (ไม่เดากุญแจให้)', async () => {
    const r = await uv.verifyUpdateDownload({
      u: hubUpdate(makeDoc()),
      dest: tempFile(),
      version: TAG,
      currentVersion: '1.1.1',
      pinOverride: { fingerprint: 'not-a-fingerprint' },
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'pin-invalid');
  });
});

// ─────────────────────────────────────────────────────────────
describe('ใบรับรองที่ถูกต้อง = อนุมัติ', () => {
  test('ลายเซ็น + fingerprint + แฮช + เวอร์ชัน ตรงครบ', async () => {
    const key = signer();
    const doc = makeDoc({ key });
    const r = await verify(doc, { key });
    assert.equal(r.ok, true, 'ต้องผ่าน: ' + JSON.stringify(r));
    assert.equal(r.version, TAG);
    assert.equal(r.fingerprint, key.fingerprint);
    assert.equal(r.reason, null);
  });

  test('ไม่ต้องมี network — HUB ส่งใบรับรองมากับ manifest', async () => {
    const key = signer();
    let called = 0;
    const r = await uv.verifyUpdateDownload({
      u: hubUpdate(makeDoc({ key })),
      dest: tempFile(),
      version: TAG,
      currentVersion: '1.1.1',
      pinOverride: pinFor(key),
      fetchAttestation: async () => { called++; return null; },
    });
    assert.equal(r.ok, true);
    assert.equal(called, 0, 'เส้น HUB ต้องไม่ยิงเน็ตเพื่อเอาใบรับรอง');
  });

  test('เส้น GitHub: ดึง sovereign-attest.json จาก release แล้วตรวจเหมือนกัน', async () => {
    const key = signer();
    const doc = makeDoc({ key });
    const assetUrl = 'https://github.com/o/r/releases/download/v1.3.12/' + ASSET;
    const r = await uv.verifyUpdateDownload({
      u: { source: 'github', assetName: ASSET, assetUrl },
      dest: tempFile(),
      version: TAG,
      currentVersion: '1.1.1',
      pinOverride: pinFor(key),
      fetchAttestation: async () => doc,
    });
    assert.equal(r.ok, true, JSON.stringify(r));
  });
});

// ─────────────────────────────────────────────────────────────
describe('การโจมตีที่ต้องถูกปฏิเสธ', () => {
  test('กุญแจปลอมที่เซ็นเอกสารทั้งใบเอง = fingerprint ไม่ตรง pin', async () => {
    const attacker = signer();
    const doc = makeDoc({ key: attacker }); // เอกสาร self-consistent ทั้งใบ
    const r = await verify(doc, { key: signer() }); // แต่ pin เป็นกุญแจจริง
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'invalid-document');
    assert.match(r.message, /fingerprint/);
  });

  test('ไฟล์ถูกสลับหลังเซ็น = แฮชไม่ตรง', async () => {
    const key = signer();
    const doc = makeDoc({ key });
    const r = await verify(doc, { key, fileBody: Buffer.alloc(BODY.length, 0x41) });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'hash-mismatch');
    assert.match(r.message, /แฮช/);
  });

  test('ขนาดไม่ตรง = ปฏิเสธก่อนอ่านเนื้อไฟล์ทั้งก้อน', async () => {
    const key = signer();
    const doc = makeDoc({ key });
    const r = await uv.verifyAttestation({
      doc,
      pin: pinFor(key),
      assetName: ASSET,
      version: TAG,
      currentVersion: '1.1.1',
      actualSha256: doc.artifacts[0].sha256,
      actualSize: doc.artifacts[0].size + 1,
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'size-mismatch');
  });

  test('ใบรับรองไม่ได้พูดถึงไฟล์นี้ = ไม่ติดตั้ง', async () => {
    const key = signer();
    const doc = makeDoc({ key, name: 'other-app.exe' });
    const r = await verify(doc, { key });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'asset-not-attested');
  });

  test('แก้ลายเซ็นในใบ = ตรวจไม่ผ่าน', async () => {
    const key = signer();
    const doc = makeDoc({
      key,
      tamper: (receipt) => { receipt.sig = Buffer.alloc(64, 7).toString('base64'); },
    });
    const r = await verify(doc, { key });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'invalid-document');
  });

  test('manifest อ้างเวอร์ชันสูงกว่าไบต์ที่เซ็น = ไม่ติดตั้ง', async () => {
    const key = signer();
    const doc = makeDoc({ key, tag: 'v1.3.12' });
    const r = await verify(doc, { key, version: 'v9.9.9' });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'version-mismatch');
  });

  test('ไบต์ที่เซ็นถูกต้องแต่ไม่ใหม่กว่าที่ติดตั้ง = ปฏิเสธ (กัน rollback)', async () => {
    const key = signer();
    const doc = makeDoc({ key, tag: 'v1.1.1' });
    const r = await verify(doc, { key, version: 'v1.1.1', currentVersion: '1.1.1' });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not-an-upgrade');
  });
});

// ─────────────────────────────────────────────────────────────
describe('fail-closed เมื่อไม่มีใบรับรอง', () => {
  test('HUB manifest ไม่มีใบรับรอง = ปฏิเสธ (ไม่ถอยไปเชื่อแฮช)', async () => {
    const r = await uv.verifyUpdateDownload({
      u: { source: 'hub', assetName: ASSET, latest: '1.3.12' },
      dest: tempFile(),
      version: TAG,
      currentVersion: '1.1.1',
      pinOverride: pinFor(signer()),
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'no-attestation');
    assert.match(r.message, /ใบรับรอง/);
  });

  test('GitHub release ไม่มี sovereign-attest.json = ปฏิเสธ', async () => {
    const key = signer();
    const r = await uv.verifyUpdateDownload({
      u: {
        source: 'github',
        assetName: ASSET,
        assetUrl: 'https://github.com/o/r/releases/download/v1.3.12/' + ASSET,
      },
      dest: tempFile(),
      version: TAG,
      currentVersion: '1.1.1',
      pinOverride: pinFor(key),
      fetchAttestation: async () => { throw new Error('HTTP 404'); },
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'no-attestation');
  });

  test('ตรวจใบรับรองไม่ได้ (โมดูลตรวจหาย) = ปฏิเสธ ไม่ใช่ปล่อยผ่าน', async () => {
    const key = signer();
    const doc = makeDoc({ key });
    const r = await uv.verifyUpdateDownload({
      u: hubUpdate(doc),
      dest: tempFile(),
      version: TAG,
      currentVersion: '1.1.1',
      pinOverride: pinFor(key),
      verifierPath: path.join(os.tmpdir(), 'missing-verifier-' + Date.now() + '.mjs'),
    });
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'verifier-missing');
  });
});
