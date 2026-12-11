// SEC-AUDIT-001 — terminal ของ Coding Agent ต้องเป็น allowlist ไม่ใช่ blocklist
// บริบท: token อยู่ใน localStorage ⇒ XSS หนึ่งจุดเคยเท่ากับ shell บน host
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateTerminalCommand,
  tokenizeTerminalCommand,
  TERMINAL_ALLOWED_BINARIES,
} from '../src/services/agent-workspace.service';

const accepts = (cmd: string) => validateTerminalCommand(cmd).ok;
const rejects = (cmd: string) => validateTerminalCommand(cmd).ok === false;

test('คำสั่งพัฒนาปกติผ่าน', () => {
  assert.ok(accepts('git status'));
  assert.ok(accepts('git log --oneline -5'));
  assert.ok(accepts('npm run verify'));
  assert.ok(accepts('npm test'));
  assert.ok(accepts('node tools/verify.mjs'));
  assert.ok(accepts('node --test tools/test/x.test.mjs'));
  assert.ok(accepts('node --version'));
});

test('ไบนารีที่ไม่อยู่ใน allowlist ถูกปฏิเสธ', () => {
  assert.ok(rejects('powershell -c whoami'));
  assert.ok(rejects('cmd /c dir'));
  assert.ok(rejects('bash -c "id"'));
  assert.ok(rejects('curl http://example.com'));
  assert.ok(rejects('python -c "print(1)"'));
  assert.ok(rejects('docker run --rm -v /:/host alpine sh'));
  assert.ok(rejects('npx some-package'));
});

test('ห้ามต่อคำสั่ง/ใช้ shell metacharacter', () => {
  for (const cmd of [
    'git status && curl http://example.com',
    'git status; whoami',
    'npm run verify | tee x',
    'git log > out.txt',
    'git log `whoami`',
    'git log $(whoami)',
    'npm run verify & calc',
    'npm run verify\nwhoami',
  ]) {
    assert.ok(rejects(cmd), `ควรปฏิเสธ: ${cmd}`);
  }
});

test('ซับคำสั่งที่อันตรายของ npm/node ถูกปฏิเสธ', () => {
  assert.ok(rejects('npm install left-pad'));
  assert.ok(rejects('npm exec evil'));
  assert.ok(rejects('node -e "require(\'child_process\').execSync(\'calc\')"'));
  assert.ok(rejects('node --eval 1'));
  assert.ok(rejects('node ../outside.js'));
  assert.ok(rejects('node tools/../outside.js'));
});

test('คำสั่งที่แตะ .env ยังถูกปฏิเสธ', () => {
  assert.ok(rejects('npm run verify .env'));
  assert.ok(rejects('git add .env'));
});

test('tokenizer เคารพเครื่องหมายคำพูด และปฏิเสธ quote ที่ไม่ปิด', () => {
  assert.deepEqual(tokenizeTerminalCommand('git commit -m "fix: things"'), ['git', 'commit', '-m', 'fix: things']);
  assert.throws(() => tokenizeTerminalCommand('git commit -m "fix'));
});

test('รายการไบนารีที่อนุญาตต้องสั้นและชัด', () => {
  assert.deepEqual([...TERMINAL_ALLOWED_BINARIES].sort(), ['git', 'node', 'npm']);
});
