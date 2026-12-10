// tools/graphics/build-stamp.mjs
// ตราประทับต้นทาง (build stamp) ของตัวแพ็กเดสก์ท็อป — ไฟล์ resources/out/build-stamp.json
// ในตัวแพ็ก บอกว่าแพ็กนี้ build จาก commit ไหน และตอน build tree สะอาดหรือไม่
// ด่านกราฟิกใช้ตรานี้หยุดทันทีถ้าจะวัด "แอปเก่า" ทั้งที่โค้ดใหม่กว่าอยู่ใน HEAD
// (บทเรียนรอบ GRAPHICS-PACKAGE-001: dist-electron เก่ากว่าโค้ดที่เพิ่งแก้ — วัดผิดตัวแล้วสรุปผิด)
import fs from 'node:fs';
import path from 'node:path';

/** ไฟล์เอกสารล้วน — เปลี่ยนพวกนี้หลัง build ไม่ทำให้แพ็กเก่า (เนื้อหาในแพ็กไม่เกี่ยว) */
export function isDocsOnlyPath(p) {
  const s = String(p || '').replace(/\\/g, '/');
  return s.endsWith('.md') || s.startsWith('docs/');
}

export function isSha(s) {
  return /^[0-9a-f]{40}$/i.test(String(s || ''));
}

/** ที่อยู่ของไฟล์ตราในตัวแพ็ก: <exeDir>/resources/out/build-stamp.json */
export function stampPathForExe(exe) {
  return path.join(path.dirname(String(exe)), 'resources', 'out', 'build-stamp.json');
}

/** อ่านตราจากตัวแพ็ก — อ่านไม่ได้คืน null (ตัวตัดสินตีเป็นแดงแบบ fail-closed) */
export function readStamp(exe) {
  try {
    return JSON.parse(fs.readFileSync(stampPathForExe(exe), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * ตัดสินว่าตราประทับยังไว้ใจได้ไหม
 * ผ่านเมื่อ: commit เป็น sha จริง · build ตอน tree สะอาด · และ commit ตรง HEAD
 * (หรือ HEAD ขยับไปเฉพาะไฟล์เอกสารหลัง build)
 * @param {{commit?: string, dirty?: boolean}|null} stamp ตราที่อ่านจากแพ็ก
 * @param {string} headCommit HEAD ปัจจุบันของ repo
 * @param {string[]} [changedFiles] ไฟล์ที่เปลี่ยนระหว่าง stamp.commit..HEAD
 * @returns {{ ok: boolean, reasons: string[] }}
 */
export function checkStamp(stamp, headCommit, changedFiles) {
  const reasons = [];
  if (!stamp || typeof stamp !== 'object') {
    reasons.push('ไม่มี build-stamp ในตัวแพ็ก (ไฟล์หาย/อ่านไม่ได้) — แพ็กนี้ build ก่อนมีด่านตราประทับ');
  } else {
    if (!isSha(stamp.commit)) reasons.push('build-stamp.commit ไม่ใช่ commit sha 40 หลัก');
    if (stamp.dirty === true) reasons.push('build ตอน working tree สกปรก (dirty) — ของในแพ็กอาจไม่ตรงกับ commit ไหนเลย');
    else if (stamp.dirty !== false) reasons.push('build-stamp.dirty ไม่ใช่ค่า true/false');
  }
  if (!isSha(headCommit)) reasons.push('HEAD ปัจจุบันไม่ใช่ commit sha 40 หลัก (อ่าน git ไม่ได้?)');

  if (stamp && isSha(stamp.commit) && isSha(headCommit) && stamp.commit.toLowerCase() !== headCommit.toLowerCase()) {
    // fail-closed: commit ต่างกันแต่ไม่รู้ว่าเปลี่ยนอะไร (null/ว่าง) = พิสูจน์ไม่ได้ว่า docs-only
    if (!Array.isArray(changedFiles) || changedFiles.length === 0) {
      reasons.push(`แพ็กมาจาก commit ${stamp.commit.slice(0, 7)} แต่ HEAD คือ ${headCommit.slice(0, 7)} และตรวจรายชื่อไฟล์ที่เปลี่ยนไม่ได้`);
    }
    const changed = Array.isArray(changedFiles) ? changedFiles : [];
    const codeChanged = changed.filter((f) => !isDocsOnlyPath(f));
    if (codeChanged.length > 0) {
      reasons.push(
        `แพ็กมาจาก commit ${stamp.commit.slice(0, 7)} แต่ HEAD คือ ${headCommit.slice(0, 7)} และมีไฟล์โค้ดเปลี่ยนแล้ว: ${codeChanged.slice(0, 5).join(', ')}${codeChanged.length > 5 ? ` (+อีก ${codeChanged.length - 5})` : ''}`,
      );
    }
  }
  return { ok: reasons.length === 0, reasons };
}
