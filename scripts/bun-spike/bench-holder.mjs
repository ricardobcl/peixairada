// The holder's hot path, Node vs Bun: a PTY's output (node-pty on Node, Bun.Terminal on Bun) into a headless xterm
// with the serialize addon, as lib/termhold.mjs does. Input: the first MB of the biggest transcript, cat'ed N times.
import xtermHeadless from '@xterm/headless';
import addonSerialize from '@xterm/addon-serialize';

const { Terminal } = xtermHeadless;
const { SerializeAddon } = addonSerialize;
const [file, mb = '40'] = process.argv.slice(2);
const isBun = typeof Bun !== 'undefined';

const spawnPty = (argv, onData, onExit) => {
  if (!isBun) {
    const pty = require('node-pty');
    const proc = pty.spawn(argv[0], argv.slice(1), {
      name: 'xterm-256color',
      cols: 160,
      rows: 50,
      cwd: '/tmp',
      env: process.env,
    });

    proc.onData(onData);
    proc.onExit(onExit);
    return;
  }

  const decoder = new TextDecoder();
  const child = Bun.spawn(argv, {
    cwd: '/tmp',
    env: process.env,
    terminal: { cols: 160, rows: 50, data: (_t, bytes) => onData(decoder.decode(bytes, { stream: true })) },
  });

  child.exited.then(() => setTimeout(onExit, 20));
};

const screen = new Terminal({ cols: 160, rows: 50, scrollback: 5000, allowProposedApi: true });
const ser = new SerializeAddon();

screen.loadAddon(ser);

const cpu0 = process.cpuUsage();
const t0 = performance.now();
let bytes = 0;
let chunks = 0;

spawnPty(
  ['/bin/sh', '-c', `head -c ${Number(mb) * 1_000_000} "$0" | tr -d '\\r'`, file],
  data => {
    bytes += data.length;
    chunks++;
    screen.write(data);
  },
  () =>
    screen.write('', () => {
      const wall = performance.now() - t0;
      const snap = ser.serialize();
      const cpu = process.cpuUsage(cpu0);

      console.log(
        JSON.stringify({
          runtime: isBun ? `bun ${Bun.version}${process.env.AOT ? ' aot' : ''}` : `node ${process.version}`,
          mb: Math.round(bytes / 1e6),
          chunks,
          wallMs: Math.round(wall),
          cpuMs: Math.round((cpu.user + cpu.system) / 1000),
          snapshotChars: snap.length,
          rssMb: Math.round(process.memoryUsage().rss / 1e6),
        }),
      );
      process.exit(0);
    }),
);
