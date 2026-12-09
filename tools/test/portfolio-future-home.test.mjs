import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const home = fs.readFileSync(path.join(root, 'portfolio/index.html'), 'utf8');

test('หน้าแรกใหม่ใช้ไฟล์อนาคตและลิงก์ซื้อจริง', () => {
  assert.match(home, /href="future-home\.css"/);
  assert.match(home, /src="future-home\.js"/);
  assert.match(home, /src="future-scene\.js"/);
  assert.match(home, /src="future-extras\.js"/);
  assert.match(home, /href="buy\.html"/);
  assert.match(home, /href="pay\.html"/);
  assert.ok((home.match(/href="buy\.html"/g) || []).length >= 3);
});

test('ราคาจริงตรง buy.html และไม่มีข้อความตัวอย่างเหลือ', () => {
  for (const p of ['$59', '$199', '$599']) assert.ok(home.includes(p), p);
  assert.ok(!home.includes('ไม่ใช่เว็บจริง'));
  assert.ok(!home.includes('ตัวอย่างออกแบบ'));
  assert.ok(!home.includes('css/style.css'));
  assert.ok(!home.includes('js/main.js'));
});

test('หัวข้อหลักและส่วนลองเล่นอยู่ครบ', () => {
  assert.match(home, /ขาย รับเงิน ทำบัญชี/);
  assert.match(home, /id="try"/);
  assert.match(home, /id="posGrid"/);
  assert.match(home, /id="posTotal"/);
  assert.match(home, /ชำระเงิน PromptPay/);
});

test('ไฟล์ JS ที่หน้าแรกใช้มีอยู่จริงและ parse ได้ระดับ module', async () => {
  const { execFileSync } = await import('node:child_process');
  for (const f of ['future-home.js', 'future-extras.js']) {
    execFileSync(process.execPath, ['--check', path.join(root, 'portfolio', f)], { stdio: 'pipe' });
  }
  const scene = fs.readFileSync(path.join(root, 'portfolio/future-scene.js'), 'utf8');
  execFileSync(process.execPath, ['--input-type=module', '--check'], { input: scene, stdio: 'pipe' });
  for (const f of ['future-home.css', 'future-scene.js', 'future-extras.js']) {
    assert.ok(fs.existsSync(path.join(root, 'portfolio', f)), f);
  }
});

test('ทุก id ที่ future-home.js ใช้ยกเว้นตัวที่ guard ไว้ ต้องอยู่ใน HTML', () => {
  const js = fs.readFileSync(path.join(root, 'portfolio/future-home.js'), 'utf8');
  const guarded = ['billing', 'promo', 'cols'];
  const ids = [...js.matchAll(/\$\('#([A-Za-z0-9_-]+)'\)/g)].map(m => m[1]);
  for (const id of new Set(ids)) {
    if (guarded.includes(id)) continue;
    assert.ok(home.includes(`id="${id}"`), `missing id ${id}`);
  }
});

test('ส่วนเกี่ยวกับเราและเส้นพัฒนามีข้อมูลจริงและลิงก์ตรวจได้', () => {
  assert.match(home, /id="about"/);
  assert.match(home, /13 ส\.ค\. 2026/);
  assert.match(home, /1,489/);
  assert.match(home, /กฤษกรณ์ อุตมะ/);
  assert.match(home, /href="me\.html"/);
  assert.match(home, /ส\.ค\. 2026/);
  assert.match(home, /ธ\.ค\. 2026/);
});

test('ตัวเลือกงวดภาษีและฟอนต์ไทย looped อยู่ครบ (ด่าน Audit site)', () => {
  assert.match(home, /id="periodSel"/);
  assert.match(home, /id="stampPeriod"/);
  assert.match(home, /id="amtNet"/);
  const css = fs.readFileSync(path.join(root,'portfolio/future-home.css'),'utf8');
  assert.match(css, /IBM Plex Sans Thai Looped/);
  const extras = fs.readFileSync(path.join(root,'portfolio/future-extras.js'),'utf8');
  assert.match(extras, /stampPeriod/);
});

test('ด่าน Audit site: ฟอนต์ Noto looped โหลดในหน้าแรกและ audit รอข้อความนิ่ง', () => {
  assert.match(home, /family=Noto\+Sans\+Thai\+Looped/);
  const audit = fs.readFileSync(path.join(root, 'portfolio/scripts/audit.js'), 'utf8');
  assert.match(audit, /รอเฟรมเรอยีลเดอร์/);
});
