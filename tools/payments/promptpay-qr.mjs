#!/usr/bin/env node
// tools/payments/promptpay-qr.mjs — shim ให้เรียก CLI ได้โดยไม่ต้องมี tsx global
// แหล่งความจริงเดียวอยู่ที่ tools/payments/promptpay-qr.ts (import services/promptpay.ts + qrcode ของ core-api)
// ไม่เพิ่ม dependency: tsx และ qrcode มีอยู่แล้วใน sovereign-os/core-api
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CORE_API = path.join(ROOT, 'sovereign-os', 'core-api');
const requireFromCoreApi = createRequire(path.join(CORE_API, 'package.json'));

let tsxCli;
try {
  tsxCli = requireFromCoreApi.resolve('tsx/cli');
} catch {
  process.stderr.write('✗ ไม่พบ tsx — รัน `npm ci` ใน sovereign-os/core-api ก่อน (ต้องมี devDependency tsx)\n');
  process.exit(1);
}

const result = spawnSync(
  process.execPath,
  [tsxCli, path.join('tools', 'payments', 'promptpay-qr.ts'), ...process.argv.slice(2)],
  { cwd: ROOT, stdio: 'inherit', windowsHide: true }
);

process.exit(result.status ?? 1);
