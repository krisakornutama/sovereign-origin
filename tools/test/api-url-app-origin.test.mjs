// เทสต์คุมการแปลง URL ของชั้น API ฝั่ง frontend (red-first)
// เคสจริง: แอป desktop โหลดผ่าน app://localhost — path สั้น '/api/...' ไม่ถูกเติม base
// ทำให้คำขอไปที่ app://localhost/api/... แล้ว 404 (หน้าภาษีธุรกิจ, invites)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const helperPath = path.join(root, 'sovereign-frontend/src/lib/apiUrlResolve.ts');
const fetchPath = path.join(root, 'sovereign-frontend/src/lib/apiFetch.ts');

const { resolveApiUrl } = await import(pathToFileURL(helperPath).href);

const APP = { apiUrl: 'http://localhost:3001', origin: 'app://localhost' };
const WEB = { apiUrl: 'http://localhost:3001', origin: 'http://localhost:3000' };
const PUBLIC = { apiUrl: 'https://sovereignoriginshop.dpdns.org', origin: 'https://sovereignoriginshop.dpdns.org' };

test('app:// origin: path สั้น /api/... ถูกเติม base ของ backend', () => {
  assert.equal(resolveApiUrl('/api/business/mine', APP), 'http://localhost:3001/api/business/mine');
});

test('app:// origin: path ภาษีและ invites ไป backend จริง', () => {
  assert.equal(
    resolveApiUrl('/api/business/abc/tax?month=2026-12', APP),
    'http://localhost:3001/api/business/abc/tax?month=2026-12',
  );
  assert.equal(resolveApiUrl('/api/users/invites', APP), 'http://localhost:3001/api/users/invites');
});

test('app:// origin: base ที่มี / ปิดท้ายไม่ทำให้เกิด //', () => {
  assert.equal(
    resolveApiUrl('/api/health', { apiUrl: 'http://localhost:3001/', origin: 'app://localhost' }),
    'http://localhost:3001/api/health',
  );
});

test('origin ทึบ (null) ถือว่าไม่ใช่ http — เติม base', () => {
  assert.equal(resolveApiUrl('/api/health', { apiUrl: 'http://localhost:3001', origin: 'null' }), 'http://localhost:3001/api/health');
});

test('http origin (dev :3000) คง path สั้นไว้เหมือนเดิม ให้ rewrite ทำงาน', () => {
  assert.equal(resolveApiUrl('/api/business/mine', WEB), '/api/business/mine');
});

test('โดเมนสาธารณะ (https) คง path สั้นไว้เหมือนเดิม', () => {
  assert.equal(resolveApiUrl('/api/business/mine', PUBLIC), '/api/business/mine');
});

test('URL เต็ม http ยังแทน origin เดิมด้วย base เหมือนเดิม', () => {
  assert.equal(resolveApiUrl('http://localhost:3001/api/x', APP), 'http://localhost:3001/api/x');
  assert.equal(resolveApiUrl('http://127.0.0.1:9999/api/x', APP), 'http://localhost:3001/api/x');
});

test('path ที่ไม่ใช่ /api/ ไม่ถูกแตะ', () => {
  assert.equal(resolveApiUrl('/dashboard', APP), '/dashboard');
  assert.equal(resolveApiUrl('data:text/plain,hi', APP), 'data:text/plain,hi');
});

test('authFetch ใช้ตัวแปลงกลาง (ไม่ใช่ patch รายหน้า)', () => {
  const src = fs.readFileSync(fetchPath, 'utf8');
  assert.match(src, /resolveApiUrl/, 'apiFetch ต้องเรียก resolveApiUrl');
  assert.match(src, /from '\.\/apiUrlResolve'/, 'apiFetch ต้อง import จาก apiUrlResolve');
});
