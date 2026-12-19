import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pty = require('node-pty');
const rt = typeof Bun === 'undefined' ? 'node' : 'bun';
const t0 = performance.now();
const p = pty.spawn('/bin/zsh', ['-fc', 'echo hi; sleep 0.5; echo bye; exit 3'], {
  cols: 80,
  rows: 24,
  cwd: '/tmp',
  env: { PATH: '/usr/bin:/bin' },
});
let got = '';
p.onData(d => {
  got += d;
});
p.onExit(e => {
  console.log(
    rt,
    'exit',
    JSON.stringify(e),
    'after',
    Math.round(performance.now() - t0),
    'ms, data',
    JSON.stringify(got),
  );
  process.exit(0);
});
setTimeout(() => {
  console.log(rt, 'no exit in 5 s, data', JSON.stringify(got));
  process.exit(1);
}, 5000);
