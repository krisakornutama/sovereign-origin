// ─────────────────────────────────────────────────────────────
// update-verify — ด่านตัดสินว่า "ไฟล์อัปเดตที่เพิ่งดาวน์โหลด" ติดตั้งได้หรือไม่
//
// ทำไมต้องมี (ATTEST-012): เดิมตัวอัปเดตเชื่อ SHA-256 ที่เดินทางมาช่องทางเดียวกับไฟล์
// (HUB manifest / GitHub digest / SHA256SUMS) ⇒ คนที่คุมช่องทาง (หรือ MITM ที่มี cert ถูก)
// เปลี่ยนทั้งไฟล์และแฮชให้ตรงกันได้ ตั้งแต่นี้ "ลายเซ็น Ed25519 ที่ pin fingerprint ไว้"
// คือด่านจริง ส่วนแฮชมีหน้าที่เพียงผูกไฟล์ที่ดาวน์โหลดกับใบรับรองที่เซ็นแล้ว
//
// ตัวตรวจตัวจริงอยู่ที่ tools/attest/document.mjs (ใช้ร่วมกับ CLI/CI) — คัดลอกเข้า
// resources/tools/attest/ ตอนแพ็ก (tools/build-desktop.mjs) ⇒ ไม่มีสูตรซ้ำ
// ถ้าโหลดตัวตรวจไม่ได้/ใบรับรองผิดรูป = ปฏิเสธเสมอ (fail-closed)
// ─────────────────────────────────────────────────────────────
const fs = require('fs');
const path = require('path');
const { sha256File, parseAssetUrl, fetchReleaseAttestation } = require('./verify-asset');

const PIN_FILE = path.join(__dirname, 'attest-pin.json');
const FINGERPRINT_RE = /^[0-9a-f]{32}$/;

/** ตัวตรวจที่ใช้ร่วมกับ CLI — dev: <repo>/tools, แพ็กแล้ว: resources/tools (path เดียวกันจาก __dirname) */
function loadVerifier(verifierPath) {
  return require(verifierPath || path.join(__dirname, '..', '..', 'tools', 'attest', 'document.mjs'));
}

/** pin ของกุญแจ release — override ได้เฉพาะรุ่นที่ยังไม่แพ็ก (dev/test) ตามที่ main.js ส่งมา */
function readPin(override) {
  let raw = override;
  if (typeof raw === 'string') raw = JSON.parse(raw);
  if (!raw) raw = JSON.parse(fs.readFileSync(PIN_FILE, 'utf8'));
  const fingerprint = String(raw.fingerprint || '').toLowerCase();
  if (!FINGERPRINT_RE.test(fingerprint)) throw new Error('fingerprint ของกุญแจ release ผิดรูป');
  return { fingerprint, minVersion: raw.minVersion == null ? null : String(raw.minVersion) };
}

function fail(reason, message, extra = {}) {
  return { ok: false, reason, message, version: null, fingerprint: null, build: null, ...extra };
}

/**
 * ตรวจใบรับรองกับไฟล์จริง: ลายเซ็น + fingerprint ที่ pin + ชื่อ/ขนาด/แฮช + เวอร์ชัน
 * รับ actualSha256/actualSize ได้ (ผู้เรียกแฮชมาแล้ว) เพื่อไม่ต้องอ่านไฟล์หลายรอบ
 */
async function verifyAttestation(options) {
  const { doc, dest, assetName, version, currentVersion, pin, verifierPath } = options;
  if (!pin || !FINGERPRINT_RE.test(String(pin.fingerprint || ''))) {
    return fail('pin-invalid', 'ไฟล์ pin กุญแจของแอปเสียหรือหาย — ติดตั้งไม่ได้');
  }
  let verifier;
  try {
    verifier = loadVerifier(verifierPath);
  } catch (error) {
    return fail('verifier-missing', 'ไม่พบโมดูลตรวจใบรับรองในชุดแอป (' + error.message + ')');
  }
  let checked;
  try {
    checked = verifier.verifyDocument(doc, {
      fingerprint: pin.fingerprint,
      ...(pin.minVersion ? { minVersion: pin.minVersion } : {}),
    });
  } catch (error) {
    return fail('invalid-document', 'อ่านใบรับรองไม่ได้: ' + error.message);
  }
  if (!checked.ok) {
    return fail('invalid-document', 'ใบรับรองไม่ผ่านการตรวจ: ' + checked.problems.slice(0, 3).join(' · '));
  }

  // ── ผูกใบรับรองกับ "ไฟล์นี้" ไม่ใช่แค่ใบที่เซ็นถูก ──
  const entry = (Array.isArray(doc.artifacts) ? doc.artifacts : []).find(
    (item) => item && item.name === assetName
  );
  if (!entry) return fail('asset-not-attested', 'ใบรับรองไม่ได้ลงนามไฟล์นี้ (' + assetName + ')');
  if (!Number.isFinite(Number(entry.size)) || !/^[0-9a-f]{64}$/.test(String(entry.sha256))) {
    return fail('invalid-document', 'ใบรับรองระบุขนาด/แฮชของไฟล์ผิดรูป');
  }
  try {
    const size = options.actualSize ?? fs.statSync(dest).size;
    if (size !== Number(entry.size)) {
      return fail('size-mismatch', 'ขนาดไฟล์ไม่ตรงกับใบรับรอง (ได้ ' + size + ' ไบต์ คาด ' + entry.size + ')');
    }
  } catch (error) {
    return fail('unreadable', 'อ่านไฟล์ที่ดาวน์โหลดไม่ได้ (' + error.message + ')');
  }
  try {
    const actual = options.actualSha256 ?? (await sha256File(dest));
    if (String(actual).toLowerCase() !== String(entry.sha256)) {
      return fail('hash-mismatch', 'แฮชของไฟล์ไม่ตรงกับใบรับรอง (ไฟล์เสียหายหรือถูกสลับ)');
    }
  } catch (error) {
    return fail('unreadable', 'อ่านไฟล์ที่ดาวน์โหลดไม่ได้ (' + error.message + ')');
  }

  // ── เวอร์ชัน: ใบรับรองต้องพูดถึงรุ่นเดียวกับที่ manifest ประกาศ และต้องใหม่กว่าที่ติดตั้งอยู่ ──
  const signedVersion = checked.version;
  if (!signedVersion) return fail('no-signed-version', 'ใบรับรองไม่ได้ระบุเวอร์ชันของไฟล์');
  if (!version || verifier.compareVersions(signedVersion, version) !== 0) {
    return fail(
      'version-mismatch',
      'manifest ประกาศเวอร์ชัน ' + String(version) + ' แต่ใบรับรองเป็น ' + signedVersion
    );
  }
  if (verifier.compareVersions(signedVersion, currentVersion) !== 1) {
    return fail(
      'not-an-upgrade',
      'ไฟล์ที่เซ็นเป็นเวอร์ชัน ' + signedVersion + ' ซึ่งไม่ใหม่กว่าที่ติดตั้งอยู่ (' + currentVersion + ')'
    );
  }
  return {
    ok: true,
    reason: null,
    message: 'ใบรับรองผ่าน',
    version: signedVersion,
    fingerprint: checked.fingerprint,
    build: checked.build,
  };
}

/**
 * ทางเข้าของตัวอัปเดต: HUB ส่งใบรับรองมากับ manifest · GitHub ดึง sovereign-attest.json จาก release
 * ไม่มีใบรับรอง/ดึงไม่ได้ = ปฏิเสธ (ไม่ถอยไปเชื่อแฮชจากช่องทางเดียวกัน)
 */
async function verifyUpdateDownload(options) {
  const { u, dest, version, currentVersion, pinOverride, verifierPath } = options;
  const fetchAttestation = options.fetchAttestation || fetchReleaseAttestation;
  let pin;
  try {
    pin = readPin(pinOverride);
  } catch (error) {
    return fail('pin-invalid', 'ไฟล์ pin กุญแจของแอปเสียหรือหาย (' + error.message + ')');
  }
  let doc = u && u.attestation;
  if (!doc) {
    if (!u || u.source !== 'github' || !u.assetUrl) {
      return fail('no-attestation', 'การอัปเดตนี้ไม่มีใบรับรอง — ยกเลิกเพื่อความปลอดภัย');
    }
    try {
      doc = await fetchAttestation(u.assetUrl);
    } catch (error) {
      return fail('no-attestation', 'ดึงใบรับรองของ release ไม่ได้ (' + error.message + ')');
    }
    if (!doc) return fail('no-attestation', 'release นี้ไม่มีใบรับรอง sovereign-attest.json');
  }
  const assetName = String(
    (u && u.assetName) || (parseAssetUrl(u && u.assetUrl) || {}).name || ''
  );
  if (!assetName) return fail('asset-not-attested', 'ไม่รู้ชื่อไฟล์ที่ต้องตรวจใบรับรอง');
  return verifyAttestation({
    doc,
    dest,
    assetName,
    version,
    currentVersion,
    pin,
    verifierPath,
    actualSha256: options.actualSha256,
    actualSize: options.actualSize,
  });
}

module.exports = { PIN_FILE, readPin, verifyAttestation, verifyUpdateDownload };
