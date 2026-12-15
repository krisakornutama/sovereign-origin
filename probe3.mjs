import { run } from 'node:test';
import { spec } from 'node:test/reporters';
const files = ['C:/Users/com/AppData/Local/Temp/flakeprobe/dies.test.mjs'];
const stream = run({ files, concurrency: 1, execArgv: ['--no-sparkplug'] });
for (const t of ['test:complete', 'test:fail', 'test:stdout', 'test:stderr', 'test:diagnostic']) {
  stream.on(t, (e) => console.error('EVT', t, JSON.stringify(e).slice(0, 600)));
}
stream.on('end', () => console.error('EVT end'));
stream.compose(spec).pipe(process.stdout);
