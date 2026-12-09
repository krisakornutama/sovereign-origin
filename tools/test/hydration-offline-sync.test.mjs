// ─────────────────────────────────────────────────────────────
// tools/test/hydration-offline-sync.test.mjs
// React hydration #425 บน /healing, /changelog, /mbti
// สาเหตุที่พิสูจน์แล้ว (dev stack): NetworkIndicatorBadge ใน PageHeader
//   server render "ออฟไลน์" แต่ client first render "ออนไลน์"
// เพราะ useOfflineSync ตรวจ `typeof navigator === 'undefined' ? true : navigator.onLine`
// บน Node SSR มี navigator แต่ onLine === undefined → false (ออฟไลน์)
// ใน browser onLine === true → ออนไลน์ → text mismatch → #425
// หน้าที่มี `!isHydrated` gate (history/dashboard/inventory) ไม่โดน เพราะ
// PageHeader ไม่ถูก render ในรอบ hydration เลย — 3 หน้าที่ไม่มี gate จึงพัง
//
// ข้อตกลงที่เทสต์นี้จับไว้: ค่าเริ่มต้นต้องเท่ากับที่ SSR render ได้เสมอ
// (false) และค_anchor จริงจาก navigator.onLine ถูก set หลัง mount เท่านั้น
// (pattern เดียวกับ history: init ค่าคงที่ + useEffect หลัง hydration)
// ─────────────────────────────────────────────────────────────
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

describe('useOfflineSync: hydration-safe initial state (React #425 guard)', () => {
  const src = read('sovereign-frontend/src/hooks/useOfflineSync.ts');

  test('initial useState ต้องไม่พึ่ง navigator.onLine โดยตรง', () => {
    const initMatch = src.match(/const \[isOnline,\s*setIsOnline\] = useState\(([\s\S]*?)\)\s*;/);
    assert.ok(initMatch, 'หา useState ของ isOnline ไม่เจอ');
    const initExpr = initMatch[1];
    assert.ok(
      !/navigator\s*\.\s*onLine/.test(initExpr),
      'ค่าเริ่มต้นห้ามอ่าน navigator.onLine ใน render รอบแรก (SSR กับ browser ค่าต่างกัน → hydration mismatch)',
    );
    // ค่าเริ่มต้นต้องตรงกับที่ server render ได้: typeof navigator!=='undefined' แต่ onLine undefined → `networkState(false)` = 'offline'
    assert.match(initExpr, /false/, 'ค่าเริ่มต้นต้องเป็น false ให้ตรงกับ SSR (ออฟไลน์) เสมอ');
  });

  test('ต้อง sync ค่าจริงจาก navigator.onLine หลัง mount (ใน useEffect)', () => {
    assert.match(src, /setIsOnline\(/, 'ต้องมีการ set ค่าจริงหลัง mount');
    const effectBody = src.match(/useEffect\(\(\) => \{([\s\S]*?)\n  \}, \[\]\);/);
    assert.ok(effectBody, 'หา mount effect ไม่เจอ');
    assert.match(
      effectBody[1],
      /navigator\s*\.\s*onLine/,
      'effect หลัง mount ต้องอ่าน navigator.onLine จริง',
    );
  });

  test('PageHeader ยังใช้ badge เดิม (ห้ามแก้พฤติกรรมอื่น)', () => {
    const header = read('sovereign-frontend/src/components/ui/PageHeader.tsx');
    assert.match(header, /NetworkIndicatorBadge/, 'ต้องยังแสดง NetworkIndicatorBadge');
    assert.match(header, /useOfflineSync\(\)/, 'ต้องยังใช้ useOfflineSync');
  });
});
