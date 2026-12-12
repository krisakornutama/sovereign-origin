// C1 — SBOM ต้องสร้างซ้ำได้ (commit ได้) และไม่ลบข้อมูล dependency
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSbom, renderSbom } from '../sbom.mjs';

const raw = (over = {}) => ({
  $schema: 'http://cyclonedx.org/schema/bom-1.5.schema.json',
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: 'urn:uuid:' + (over.serial || '11111111-1111-4111-a111-111111111111'),
  version: 1,
  metadata: {
    timestamp: over.timestamp || '2026-12-11T00:00:00.000Z',
    tools: [{ vendor: 'npm', name: 'cli', version: over.npm || '11.12.1' }],
    component: { 'bom-ref': 'x@1.0.0', type: 'library', name: 'x', version: '1.0.0' },
  },
  components: over.components || [
    { type: 'library', name: 'zeta', version: '2.0.0', purl: 'pkg:npm/zeta@2.0.0' },
    { type: 'library', name: 'alpha', version: '1.0.0', purl: 'pkg:npm/alpha@1.0.0' },
  ],
  dependencies: over.dependencies || [
    { ref: 'x@1.0.0', dependsOn: ['zeta@2.0.0', 'alpha@1.0.0'] },
  ],
});

test('ตัดค่าที่เปลี่ยนทุกครั้ง (serialNumber/timestamp/tools)', () => {
  const out = normalizeSbom(raw());
  assert.ok(!('timestamp' in out.metadata), 'ต้องตัด metadata.timestamp');
  assert.ok(!('tools' in out.metadata), 'ต้องตัด metadata.tools');
  assert.match(out.serialNumber, /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(out.serialNumber, raw().serialNumber, 'serial ต้อง derive จากเนื้อหา ไม่ใช่ค่าที่รับมา');
});

test('รันซ้ำด้วย timestamp/serial ต่างกัน = ผลเหมือนกันทุกไบต์', () => {
  const a = renderSbom(raw({ serial: '22222222-2222-4222-a222-222222222222', timestamp: '2020-01-01T00:00:00.000Z', npm: '10.0.0' }));
  const b = renderSbom(raw({ serial: '33333333-3333-4333-a333-333333333333', timestamp: '2030-06-06T06:06:06.000Z', npm: '12.1.0' }));
  assert.equal(a, b);
});

test('เรียง components และ dependencies ให้คงที่', () => {
  const out = normalizeSbom(raw());
  assert.deepEqual(out.components.map((c) => c.name), ['alpha', 'zeta']);
  assert.deepEqual(out.dependencies[0].dependsOn, ['alpha@1.0.0', 'zeta@2.0.0']);
});

test('เนื้อหา dependency เปลี่ยน = serial เปลี่ยน (ตรวจ drift ได้)', () => {
  const a = normalizeSbom(raw());
  const b = normalizeSbom(raw({ components: [{ type: 'library', name: 'zeta', version: '2.0.1', purl: 'pkg:npm/zeta@2.0.1' }] }));
  assert.notEqual(a.serialNumber, b.serialNumber);
});

test('ไม่丢掉 components/dependencies และผลเป็น JSON ที่ parse ได้', () => {
  const text = renderSbom(raw());
  assert.ok(text.endsWith('\n'));
  const parsed = JSON.parse(text);
  assert.equal(parsed.components.length, 2);
  assert.equal(parsed.dependencies.length, 1);
  assert.equal(parsed.bomFormat, 'CycloneDX');
});
