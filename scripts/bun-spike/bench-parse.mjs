// What the server does to open a chat, in the large: read a transcript and JSON.parse each line. Five runs, the median.
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const runs = [];
let lines = 0;

for (let i = 0; i < 5; i++) {
  const t0 = performance.now();
  const text = readFileSync(file, 'utf8');
  const readMs = performance.now() - t0;
  let parsed = 0;

  for (const line of text.split('\n')) {
    if (!line) continue;
    JSON.parse(line);
    parsed++;
  }

  lines = parsed;
  runs.push({ readMs, totalMs: performance.now() - t0 });
}

runs.sort((a, b) => a.totalMs - b.totalMs);
const mid = runs[2];

console.log(
  JSON.stringify({
    runtime:
      typeof Bun === 'undefined' ? `node ${process.version}` : `bun ${Bun.version}${process.env.AOT ? ' aot' : ''}`,
    lines,
    readMs: Math.round(mid.readMs),
    readAndParseMs: Math.round(mid.totalMs),
    rssMb: Math.round(process.memoryUsage().rss / 1e6),
  }),
);
