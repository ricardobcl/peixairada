import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer } from '../../lib/testserver.mjs';
const runtime = typeof Bun === 'undefined' ? `node ${process.version}` : `bun ${Bun.version}`;
const times = [];
for (let i = 0; i < 6; i++) {
  const t0 = performance.now();
  const srv = await startTestServer({ keep: true });
  times.push(Math.round(performance.now() - t0));
  if (i === 0) {
    const r = await srv.api('/api/sessions');
    console.log(runtime, 'sessions', r.status ?? r);
  }
  await srv.stop();
}
console.log(runtime, 'boot→alive ms', times.join(' '));
