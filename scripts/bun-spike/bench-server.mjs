// Server benchmarks, Node vs Bun: the harness runs on Node; PEIX_RUNTIME picks the server's runtime (and so its holders').
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sleep, startTestServer, tmpDir } from '../../lib/testserver.mjs';

const runtime = process.env.BENCH_LABEL || (process.env.PEIX_RUNTIME ? 'bun' : 'node');
const IDLE_S = Number(process.env.IDLE_S || 60);
const out = {};
const ms = t0 => Math.round(performance.now() - t0);
const psOf = pid => {
  const [time, rss] = execFileSync('ps', ['-o', 'time=,rss=', '-p', String(pid)], { encoding: 'utf8' })
    .trim()
    .split(/\s+/);
  const [min, sec] = time.split(':');
  return { cpu: Number(min) * 60 + Number(sec), rssMb: Math.round(Number(rss) / 1024) };
};

// 1. empty boot, polled every 5 ms
process.env.PEIX_BOOT_POLL_MS = '5';
const boots = [];
const stops = [];
for (let i = 0; i < 8; i++) {
  const t0 = performance.now();
  const srv = await startTestServer();
  boots.push(ms(t0));
  const t1 = performance.now();
  await srv.stop();
  stops.push(ms(t1));
}
out.emptyBootMs = boots;
out.stopMs = stops;

// 2. the real ~/.claude, read only
const claudeDir = join(homedir(), '.claude');
const projects = join(claudeDir, 'projects');
let biggest = { size: 0, id: '' };
for (const dir of readdirSync(projects)) {
  let names = [];
  try {
    names = readdirSync(join(projects, dir));
  } catch {
    continue;
  }
  for (const name of names) {
    if (!name.endsWith('.jsonl')) continue;
    const { size } = statSync(join(projects, dir, name));
    if (size > biggest.size) biggest = { size, id: name.slice(0, -6) };
  }
}

const t0 = performance.now();
const srv = await startTestServer({ claudeDir });
out.realBootMs = ms(t0);
let t1 = performance.now();
const list = await srv.api('/api/sessions');
out.firstSessionsMs = ms(t1);
const indexed = readFileSync(srv.log, 'utf8').match(/indexed (\d+) sessions .* in (\d+)ms/);
out.indexed = indexed ? { sessions: Number(indexed[1]), ms: Number(indexed[2]) } : 'not in log';
out.sessionsStatus = list.status;

const lat = [];
for (let i = 0; i < 20; i++) {
  t1 = performance.now();
  await srv.api('/api/sessions');
  lat.push(performance.now() - t1);
}
lat.sort((a, b) => a - b);
out.sessionsWarmMedianMs = Math.round(lat[10] * 10) / 10;

t1 = performance.now();
const msgs = await srv.api(`/api/sessions/${biggest.id}/messages`);
out.bigChat = { mb: Math.round(biggest.size / 1e6), status: msgs.status, coldMs: ms(t1) };
t1 = performance.now();
await srv.api(`/api/sessions/${biggest.id}/messages`);
out.bigChat.warmMs = ms(t1);

await sleep(3000);
const before = psOf(srv.proc.pid);
out.rssAfterBootMb = before.rssMb;
await sleep(IDLE_S * 1000);
const after = psOf(srv.proc.pid);
out.idle = { seconds: IDLE_S, cpuSeconds: Math.round((after.cpu - before.cpu) * 100) / 100, rssMb: after.rssMb };
await srv.stop();

// 3. a drawer: the fake claude in a holder
const fake = await startTestServer({ fake: true });
t1 = performance.now();
const made = await fake.post('api/terminals', { cwd: tmpDir('peix-bench-'), cols: 120, rows: 40 });
out.drawer = { status: made.status, spawnMs: ms(t1) };
if (made.ok) {
  const id = made.body.terminal.id;
  const ws = new WebSocket(fake.ws(`api/terminals/${id}/ws`));
  let bytes = 0;
  const first = new Promise(resolve => {
    ws.addEventListener('message', ({ data }) => {
      bytes += typeof data === 'string' ? data.length : (data.byteLength ?? data.size);
      if (bytes > 200) resolve();
    });
  });
  const t2 = performance.now();
  await Promise.race([first, sleep(15000)]);
  out.drawer.firstScreenMs = ms(t2);
  out.drawer.bytes = bytes;
  await sleep(2000);
  const holder = fake.holders()[0];
  out.drawer.holderPid = holder?.holderPid;
  const pid = holder?.holderPid;
  if (pid) {
    out.drawer.holderRssMb = psOf(pid).rssMb;
    out.drawer.holderCmd = execFileSync('ps', ['-o', 'comm=', '-p', String(pid)], { encoding: 'utf8' }).trim();
  }
  ws.close();
}
await fake.stop();

console.log(JSON.stringify({ runtime, ...out }));
