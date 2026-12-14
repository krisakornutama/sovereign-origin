// SEC-AUDIT-001 — ด่านกันค่า default ที่เปิดกว้างใน infra
// ทุกข้อเคยเป็นของจริงใน repo: CORS '*', container รันเป็น root, npm install ที่ไม่ตาม lock
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

const COMPOSE = 'sovereign-os/infra/docker-compose.yml';
const COMPOSE_PROD = 'sovereign-os/infra/docker-compose.prod.yml';
const DOCKERFILE_PROD = 'sovereign-os/core-api/Dockerfile.prod';

test('CORS_ORIGIN ต้องไม่มี default เป็น * ทั้งสอง compose', () => {
  for (const file of [COMPOSE, COMPOSE_PROD]) {
    const src = read(file);
    assert.ok(!/CORS_ORIGIN:\s*\$\{CORS_ORIGIN:-(\*|-\*)/.test(src), `${file}: CORS_ORIGIN ยัง default เป็น *`);
    assert.match(src, /CORS_ORIGIN:\s*\$\{CORS_ORIGIN:-https?:\/\//, `${file}: ต้องมี default ที่เป็น origin จริง`);
  }
});

test('compose prod ต้องรัน NODE_ENV=production', () => {
  assert.match(read(COMPOSE_PROD), /NODE_ENV:\s*production/);
});

test('Dockerfile prod ต้องไม่รันเป็น root', () => {
  const src = read(DOCKERFILE_PROD);
  assert.match(src, /^USER\s+node\s*$/m, 'Dockerfile.prod ไม่มี USER node');
});

test('image ทุกตัวต้อง pin ด้วย digest (กัน :latest เปลี่ยนของใต้ตัว)', () => {
  const pin = /@sha256:[0-9a-f]{64}/;
  for (const file of [COMPOSE, COMPOSE_PROD]) {
    const lines = read(file).split('\n').filter((l) => /^\s*image:/.test(l));
    assert.ok(lines.length > 0, `${file}: ไม่พบ image:`);
    for (const line of lines) {
      assert.match(line, pin, `${file}: image ไม่ได้ pin ด้วย digest → ${line.trim()}`);
    }
  }
  for (const file of ['sovereign-os/core-api/Dockerfile.prod', 'sovereign-frontend/Dockerfile.prod']) {
    const froms = read(file).split('\n').filter((l) => /^FROM\s/.test(l));
    assert.ok(froms.length > 0, `${file}: ไม่พบ FROM`);
    for (const line of froms) {
      assert.match(line, pin, `${file}: base image ไม่ได้ pin ด้วย digest → ${line}`);
    }
  }
});

test('Dockerfile prod ต้องใช้ npm ci และไม่มี fallback ไป npm install', () => {
  const src = read(DOCKERFILE_PROD);
  assert.match(src, /RUN npm ci --no-audit --no-fund/);
  assert.ok(!/\|\|\s*npm install/.test(src), 'Dockerfile.prod ยังมี fallback `|| npm install`');
});
