import { run } from 'node:test';
import { spec } from 'node:test/reporters';
const files = ['C:/Users/com/AppData/Local/Temp/flakeprobe/dies.test.mjs'];
const stream = run({ files, concurrency: 1, execArgv: ['--no-sparkplug'] });
stream.on('test:complete', (e) => {
  console.error('EVT-complete', JSON.stringify(e.data?.details ?? {}).slice(0, 400));
});
const out = spec({}); // reporter(object-mode stream) — does spec() factory exist?
stream.compose(spec).pipe(process.stdout);
await new Promise((r) => stream.on('end', r));
console.log('stream done, exitCode prop=', stream.exitCode);
