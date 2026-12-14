// SEC-AUDIT-001 — deps-gate ต้องจับของใหม่และเคารพ baseline ที่หมดอายุ
import test from 'node:test';
import assert from 'node:assert/strict';
import { findNewAdvisories } from '../deps-gate.mjs';

const report = {
  vulnerabilities: {
    ws: { severity: 'high', via: ['ws: DoS'], fixAvailable: true },
    minimatch: { severity: 'high', via: [{ title: 'ReDoS' }], fixAvailable: false },
    foo: { severity: 'moderate', via: ['x'], fixAvailable: true },
  },
};

test('ไม่มี baseline = จับทุก high/critical (ไม่จับ moderate)', () => {
  const found = findNewAdvisories(report, []);
  assert.deepEqual(found.map((f) => f.name).sort(), ['minimatch', 'ws']);
  assert.equal(found[0].severity, 'high');
});

test('baseline ที่ยังไม่หมดอายุ = ยกเว้น', () => {
  const found = findNewAdvisories(report, [{ name: 'WS', expires: '2099-01-01' }]);
  assert.deepEqual(found.map((f) => f.name), ['minimatch']);
});

test('baseline ที่หมดอายุแล้ว = ไม่ยกเว้น', () => {
  const found = findNewAdvisories(report, [{ name: 'ws', expires: '2000-01-01' }], Date.parse('2026-12-11'));
  assert.ok(found.some((f) => f.name === 'ws'));
});

test('รายงานว่าง = ไม่มีอะไรต้อง fail', () => {
  assert.deepEqual(findNewAdvisories({}, []), []);
  assert.deepEqual(findNewAdvisories(null, []), []);
});
