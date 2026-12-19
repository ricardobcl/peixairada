// The server on the real ~/.claude (read only), left alone: RSS every 2 s and CPU over SECONDS, after a 10 s settle.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { sleep, startTestServer } from '../../lib/testserver.mjs';
const SECONDS = Number(process.env.SECONDS_IDLE || 120);
const ps = pid => {
  const [time, rss] = execFileSync('ps', ['-o', 'time=,rss=', '-p', String(pid)], { encoding: 'utf8' })
    .trim()
    .split(/\s+/);
  const [min, sec] = time.split(':');
  return { cpu: Number(min) * 60 + Number(sec), rss: Number(rss) / 1024 };
};
const srv = await startTestServer({ claudeDir: join(homedir(), '.claude') });
await srv.api('/api/sessions');
await sleep(10_000);
const first = ps(srv.proc.pid);
const rss = [];
for (let i = 0; i < SECONDS / 2; i++) {
  await sleep(2000);
  rss.push(ps(srv.proc.pid).rss);
}
const last = ps(srv.proc.pid);
rss.sort((a, b) => a - b);
await srv.stop();
console.log(
  JSON.stringify({
    runtime: process.env.BENCH_LABEL || (process.env.PEIX_RUNTIME ? 'bun' : 'node'),
    cpuSecondsPerMin: Math.round(((last.cpu - first.cpu) / SECONDS) * 60 * 100) / 100,
    rssMb: { min: Math.round(rss[0]), median: Math.round(rss[rss.length >> 1]), max: Math.round(rss.at(-1)) },
  }),
);
