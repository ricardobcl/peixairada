// What a person waits on, split by where the time goes: the page's load, a chat's open (server, wire, page) and a
// keystroke's echo through a drawer. PEIX_RUNTIME picks the server's runtime (the spike worktree's testserver). The
// real ~/.claude is read only, and only stale chats are opened.
import { readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { launchChrome, openBoard } from '../../lib/cdp.mjs';
import { sleep, startTestServer, tmpDir } from '../../lib/testserver.mjs';

const runtime = process.env.PEIX_RUNTIME ? 'bun' : 'node';
const out = { runtime };
const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const round = value => Math.round(value);

// sizes of every transcript, by chat id
const claudeDir = join(homedir(), '.claude');
const sizes = new Map();
for (const dir of readdirSync(join(claudeDir, 'projects'))) {
  let names = [];
  try {
    names = readdirSync(join(claudeDir, 'projects', dir));
  } catch {
    continue;
  }
  for (const name of names)
    if (name.endsWith('.jsonl')) sizes.set(name.slice(0, -6), statSync(join(claudeDir, 'projects', dir, name)).size);
}

const srv = await startTestServer({ claudeDir });
const list = (await srv.api('/api/sessions')).body.sessions;
const stale = list
  .filter(session => session.status === 'stale' && sizes.has(session.id))
  .sort((a, b) => sizes.get(a.id) - sizes.get(b.id));
const at = share => stale[Math.min(stale.length - 1, Math.floor(stale.length * share))];
const picks = [
  ['median', at(0.5)],
  ['p90', at(0.9)],
  ['p99', at(0.99)],
  ['biggest', stale.at(-1)],
];
out.chats = { listed: list.length, stale: stale.length };

const cdp = await launchChrome({ key: srv.key });
await cdp.send('Performance.enable');
await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
  source: `performance.setResourceTimingBufferSize(100000); { const look = () => document.querySelector('#slist > .card') ? (window.__cards = performance.now()) : requestAnimationFrame(look); requestAnimationFrame(look); }`,
});

// 1. the page's load, twice
out.load = [];
for (let pass = 0; pass < 3; pass++) {
  await openBoard(cdp, srv.url);
  await cdp.waitFor('window.__cards > 0', { what: 'cards drawn' });
  out.load.push(
    await cdp.evaluate(`(() => { const nav = performance.getEntriesByType('navigation')[0];
      return { htmlMs: Math.round(nav.responseEnd), domReadyMs: Math.round(nav.domContentLoadedEventEnd), cardsMs: Math.round(window.__cards),
        cards: document.querySelectorAll('#slist > .card').length, htmlKb: Math.round(nav.encodedBodySize / 1024) }; })()`),
  );
}

const metrics = async () => {
  const { result } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(result.metrics.map(metric => [metric.name, metric.value]));
};

const openOne = async id => {
  await cdp.evaluate('performance.clearResourceTimings()');
  const before = await metrics();
  const sid = JSON.stringify(id);
  const timing = await cdp.evaluate(`new Promise(resolve => {
    const t0 = performance.now();
    location.hash = ${sid};
    const check = () => {
      const res = performance.getEntriesByType('resource').find(entry => entry.name.includes('/messages'));
      const log = document.querySelector('#log');
      if (performance.now() - t0 > 20000) return resolve({ stuck: { res: !!res, sid: log?.dataset.sid, current: window.peix?.state().current, kids: log?.children.length, cls: [...(log?.children || [])].slice(0, 5).map(kid => kid.className) } });
      if (!res || log?.dataset.sid !== ${sid} || !log.querySelector('.msg')) return setTimeout(check, 0);
      requestAnimationFrame(() => requestAnimationFrame(() => resolve({
        totalMs: performance.now() - t0,
        askedMs: res.startTime - t0,
        serverMs: res.responseStart - res.requestStart,
        wireMs: res.responseEnd - res.responseStart,
        kb: res.encodedBodySize / 1024,
        msgs: log.querySelectorAll('.msg').length,
      })));
    };
    check();
  })`);
  if (timing.stuck) {
    console.error('stuck', id, JSON.stringify(timing.stuck));
    return timing;
  }
  const after = await metrics();
  const pageMs = timing.totalMs - timing.askedMs - timing.serverMs - timing.wireMs;
  return {
    totalMs: round(timing.totalMs),
    serverMs: round(timing.serverMs),
    wireMs: round(timing.wireMs),
    pageMs: round(pageMs),
    scriptMs: round((after.ScriptDuration - before.ScriptDuration) * 1000),
    styleMs: round((after.RecalcStyleDuration - before.RecalcStyleDuration) * 1000),
    layoutMs: round((after.LayoutDuration - before.LayoutDuration) * 1000),
    replyKb: round(timing.kb),
    msgs: timing.msgs,
  };
};

console.error('loaded', JSON.stringify(out.load));
// 2. chats opened, cold (the server reads the file whole) and again warm
out.open = {};
for (const pass of ['cold', 'warm']) {
  for (const [label, session] of picks) {
    const result = await openOne(session.id);
    out.open[label] ??= { fileMb: Math.round(sizes.get(session.id) / 1e5) / 10 };
    out.open[label][pass] = result;
    await sleep(600);
  }
}

// 3. where the page's time goes opening the biggest, warm: a CPU profile, self time by script
await cdp.evaluate(`location.hash = ${JSON.stringify(picks[0][1].id)}`);
await sleep(800);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start');
await openOne(stale.at(-1).id);
const { result: profiled } = await cdp.send('Profiler.stop');
const { profile } = profiled;
const selfUs = new Map();
const byId = new Map(profile.nodes.map(node => [node.id, node]));
profile.samples.forEach((sample, index) => selfUs.set(sample, (selfUs.get(sample) || 0) + profile.timeDeltas[index]));
const byScript = new Map();
const byFn = new Map();
for (const [id, us] of selfUs) {
  const frame = byId.get(id).callFrame;
  const script = frame.url ? frame.url.split('/').pop().split('?')[0] || '(page)' : frame.functionName || '(native)';
  byScript.set(script, (byScript.get(script) || 0) + us);
  const fn = `${frame.functionName || '(anon)'} ${script}`;
  byFn.set(fn, (byFn.get(fn) || 0) + us);
}
const top = (map, count) =>
  Object.fromEntries(
    [...map]
      .sort((a, b) => b[1] - a[1])
      .slice(0, count)
      .map(([name, us]) => [name, round(us / 1000)]),
  );
out.biggestProfile = { byScript: top(byScript, 8), byFunction: top(byFn, 12) };

await cdp.close();
await srv.stop();

// 4. a keystroke's echo through a drawer: page socket → server → holder → PTY → the fake claude → back
const fake = await startTestServer({ fake: true });
const made = await fake.post('api/terminals', { cwd: tmpDir('peix-echo-'), cols: 120, rows: 40 });
if (made.ok) {
  const id = made.body.terminal.id;
  const ws = new WebSocket(fake.ws(`api/terminals/${id}/ws`));
  let waiter = null;
  ws.binaryType = 'arraybuffer';
  const seen = [];
  ws.addEventListener('message', ({ data }) => {
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
    if (seen.length < 6 && waiter) seen.push(text.slice(0, 160));
    if (waiter && text.includes(waiter.mark)) {
      waiter.resolve(performance.now());
      waiter = null;
    }
  });
  await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
  await sleep(3000);
  const rtts = [];
  let misses = 0;
  for (let i = 0; i < 40; i++) {
    const echoed = new Promise(resolve => (waiter = { mark: 'Q', resolve }));
    const t0 = performance.now();
    ws.send(JSON.stringify({ t: 'in', d: 'Q' }));
    const t1 = await Promise.race([echoed, sleep(2000).then(() => null)]);
    if (t1) rtts.push(t1 - t0);
    else misses++;
    waiter = null;
    ws.send(JSON.stringify({ t: 'in', d: '\x7f' }));
    await sleep(120);
  }
  if (misses) console.error('echo sample', JSON.stringify(seen));
  out.keystrokeEcho = rtts.length
    ? {
        medianMs: Math.round(median(rtts) * 10) / 10,
        p90Ms: Math.round(rtts.sort((a, b) => a - b)[Math.floor(rtts.length * 0.9)] * 10) / 10,
        misses,
      }
    : { misses };
  ws.close();
  await fake.api(`/api/terminals/${id}`, { method: 'DELETE' }).catch(() => null);
}
await fake.stop();

console.log(JSON.stringify(out, null, 1));
