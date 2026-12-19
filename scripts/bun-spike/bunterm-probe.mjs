const t0 = performance.now();
let got = '';
const dec = new TextDecoder();
const proc = Bun.spawn(['/bin/zsh', '-fc', 'echo hi; stty size; sleep 0.5; stty size; echo bye; exit 3'], {
  cwd: '/tmp',
  env: { PATH: '/usr/bin:/bin', TERM: 'xterm-256color' },
  terminal: {
    cols: 80,
    rows: 24,
    data(_term, data) {
      got += dec.decode(data);
    },
  },
});
setTimeout(() => proc.terminal.resize(132, 50), 200);
const code = await proc.exited;
await Bun.sleep(50);
console.log(
  'bun.Terminal exit',
  code,
  'signal',
  proc.signalCode,
  'after',
  Math.round(performance.now() - t0),
  'ms, data',
  JSON.stringify(got),
);
