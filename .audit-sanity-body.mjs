import { spawnSync } from 'node:child_process';
const MAIN = 'E:/My work/Project Sovereign Origin';
let n = 0;
for (const chunk of ['normal', 'blocked']) {
  n++;
  const r = spawnSync(process.platform === 'win32' ? 'node.exe' : 'node', ['scripts/audit.js'], {
    cwd: MAIN + '/portfolio',
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PORT: undefined },
  });
  console.log(`=== run ${n} ${chunk} exit=${r.status} ===`);
  for (const line of (r.stdout || '').split('\n')) {
    if (/FAIL|AUDIT|static-text|copy gate|clean/.test(line)) console.log(line.slice(0, 400));
  }
  if (r.stderr) console.log('STDERR:', r.stderr.split('\n').slice(0, 5).join('\n'));
}
