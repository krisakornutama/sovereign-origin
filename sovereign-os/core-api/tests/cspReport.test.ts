// SEC-AUDIT-001 — ตัวรับรายงาน CSP ต้อง normalize ได้และไม่ throw กับของแปลก
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCspReport, MAX_CSP_FIELD } from '../src/modules/system/csp-report.routes';

test('รูปแบบ CSP2 (csp-report) อ่านครบ', () => {
  const r = parseCspReport({
    'csp-report': {
      'document-uri': 'https://x.test/page',
      'violated-directive': 'script-src',
      'blocked-uri': 'https://evil.test/x.js',
      'source-file': 'https://x.test/a.js',
    },
  });
  assert.equal(r.documentUri, 'https://x.test/page');
  assert.equal(r.violatedDirective, 'script-src');
  assert.equal(r.blockedUri, 'https://evil.test/x.js');
  assert.equal(r.sourceFile, 'https://x.test/a.js');
});

test('รูปแบบ Report-To (array + body) อ่านได้', () => {
  const r = parseCspReport([{ type: 'csp-violation', body: { documentURL: 'https://y.test/', effectiveDirective: 'img-src' } }]);
  assert.equal(r.documentUri, 'https://y.test/');
  assert.equal(r.effectiveDirective, 'img-src');
});

test('ค่าแปลก/null ยาวเกิน ต้องไม่ throw และถูกตัดที่เพดาน', () => {
  for (const body of [null, undefined, 42, 'text', {}, { 'csp-report': 'nope' }, []]) {
    const r = parseCspReport(body);
    assert.equal(r.documentUri, null);
  }
  const long = 'a'.repeat(MAX_CSP_FIELD + 500);
  const r = parseCspReport({ 'csp-report': { 'document-uri': long } });
  assert.equal(r.documentUri!.length, MAX_CSP_FIELD);
});
