// A full status bar never falls off the window (2026-12-14, the proposal's fit): narrow, it gives way in a declared
// order — the lane down to nothing; words to their glyphs and the faces to GitHub's mark; the meters' figures; the
// meters' tags; the faces —, never by position, and the asking count and the clock never go (the clock went first
// before, then the lid and the cup, off the window's edge with nothing to say so). The bar made as busy as it gets:
// three chats asking, notifications off and gone fishing, lunch time, the chat room with news, the faces of a PR's people
// unfolded, a clone, the update's word, a plugin's, loops held back, CPU, memory and Claude's memory, three plan windows, the cup
// with the lid closed too, the clock. What this checks, at 1600, 1100, 900 and the app's least 760 px: nothing overflows the
// bar, the asking count and the clock are whole in the window, the steps taken are the order's first ones and only
// grow as the window narrows; the fishing sign is whole or out of sight, and out of sight once the bar has given way
// (the quiet chip says the fishing), lunch's whole or out of sight, lunch's dishes running only in a lane that holds
// the widest whole, and all of them back at 2200 px where nothing gives way; and back at 1600 the steps of
// 1600. A still of the bar at each width.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const dir = tmpDir('peix-barfit-');
const file = join(dir, 'prs.json');
const ago = min => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');

const face = (login, fill) => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="${fill}"/></svg>`,
  )}`,
});

writeFileSync(
  file,
  JSON.stringify({
    'acme/app#1': {
      state: 'OPEN',
      title: 'One',
      createdAt: ago(300),
      headRefOid: 'A',
      author: face('ana', '#2f9e5b'),
      reviews: { nodes: [{ author: face('rui', '#8250df'), state: 'APPROVED', submittedAt: ago(30) }] },
      comments: { nodes: [{ author: face('eva', '#d9a82a'), createdAt: ago(10) }] },
      pushes: { nodes: [] },
      asks: { nodes: [] },
      reviewRequests: { nodes: [] },
    },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  env: {
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: file,
    FAKEGH_VIEWER: 'me',
  },
};

// the stream kept where the harness can bring it news, and the server's numbers stood in for, so they hold still
const BUSY = `(() => {
  const RealSource = window.EventSource;
  window.EventSource = class extends RealSource { constructor(...args) { super(...args); window.__stream = this; } };
  const real = window.fetch, soon = h => new Date(Date.now() + h * 3600e3).toISOString();
  const json = o => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } }));
  window.fetch = (u, o) => String(u).includes('/api/usage') && !String(u).includes('history') ? json({ windows: [
      { key: 'five_hour', label: 'session', percent: 61, resetsAt: soon(2) },
      { key: 'seven_day', label: 'week · all models', percent: 93, resetsAt: soon(84) },
      { key: 'limits:weekly_scoped:Fable', label: 'week · Fable', percent: 42, resetsAt: soon(84) } ], other: [], fetchedAt: new Date().toISOString() })
    : String(u).includes('/api/stats') ? json({ cpu: 100, mem: { used: 78, total: 100 }, claude: { rss: 6e8, n: 6 } }) : real(u, o);
})()`;

const WIDTHS = [1600, 1100, 900, 760];
const ORDER = ['lane', 'words', 'figures', 'tags', 'faces'];

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-barfit', 'app');
  const sleeps = Array.from({ length: 3 }, () => spawn('sleep', ['120'], { stdio: 'ignore' }));

  try {
    const now = Date.now();

    makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'On the PR',
        prompt: 'look at https://github.com/acme/app/pull/1',
        reply: 'looked',
        at: new Date(now),
      },
      ...[90, 40, 5].map((wait, index) => ({
        cwd,
        title: `Asking ${index}`,
        prompt: 'go',
        reply: 'one question',
        at: new Date(now - wait * 60_000),
        live: {
          pid: sleeps[index].pid,
          startedAt: now - 120 * 60_000,
          status: 'waiting',
          waitingFor: 'input needed',
          statusAt: now - wait * 60_000,
        },
      })),
    ]);

    await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: BUSY });
    await ctx.reload();

    await ctx.waitFor(`document.querySelector('#sbar .seg.ask')?.textContent.includes('3 asking')`, {
      what: 'the three asking',
      timeout: 15000,
    });

    await ctx.waitFor(`document.querySelectorAll('#sbPeople button[data-login]').length === 3`, {
      what: 'the faces',
      timeout: 15000,
    });

    // unfolded, notifications off, gone fishing
    await ctx.evaluate(`document.querySelector('#sbPeople .pgh').click()`);
    await ctx.evaluate(`document.querySelector('#notifyOn').click()`);
    await ctx.evaluate(`window.peixFishing(true, 25)`);

    // the stream's news: the chat room, a clone, the update, loops held back, the Mac awake with the lid closed too
    await ctx.evaluate(`(s => {
      const say = (type, data) => s.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(data) }));
      say('chat', { on: true, repo: 'acme/chat', unread: 3 });
      say('clone', { ref: 'acme/widgets', dir: '/tmp/acme/widgets', phase: 'Receiving objects', percent: 11 });
      say('update', { checkout: true, on: false, behind: 0, failed: { at: new Date().toISOString(), error: 'npm ci failed' } });
      say('loops', { loops: [{ id: 'sweep', do: 'sweep', name: 'Stale sweep', when: { cron: '0 9 * * 1' }, args: {}, on: true, holding: { until: new Date(Date.now() + 3600e3).toISOString(), said: 'quiet hours' } }], open: [], desk: [], tries: [], rules: {} });
      say('unsaved', { why: 'the disk is full' });
      say('awake', { awake: true, lid: true, idleSleep: null, power: 'battery' });
      say('plugins', { auto: false, entries: [{ id: 'gh:acme/tools', plugins: [], news: { count: 1, plugins: [{ name: 'login', from: '0.3.0', to: '0.4.0', how: 'changed' }] } }] });
      say('lunch', { on: true, phase: 'lunch', places: [{ name: 'Tasca', dishes: ['Bacalhau à Brás'], price: '9 €' }] });
    })(window.__stream)`);

    await ctx.evaluate(`document.querySelector('#sbarStats [data-stat="claude"]').click()`);

    await ctx.waitFor(
      `!!document.querySelector('#sbar .seg.mute') && !!document.querySelector('#sbChat') && !!document.querySelector('#sbar .cl') && !!document.querySelector('#sbar .upg.err') && !!document.querySelector('#sbar .unsaved') && document.querySelector('#sbar .xnew')?.textContent === 'login 0.4.0' && !!document.querySelector('#sbar .lphold') && /Claude/.test(document.querySelector('#sbRight').textContent) && document.querySelectorAll('#sbar .us .m').length === 3 && document.querySelector('#sbAwake')?.classList.contains('lid') && !!document.querySelector('#sbSwim .lsign') && !!document.querySelector('#sbSwim .ltick')`,
      { what: 'the bar as busy as it gets', timeout: 15000 },
    );

    const read = () =>
      ctx
        .evaluate(
          `JSON.stringify((() => {
      const bar = document.querySelector('#sbar'), whole = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 0.5; };
      return { fit: bar.dataset.fit || '', over: Math.round(bar.scrollWidth - bar.clientWidth), ask: whole(bar.querySelector('.seg.ask')), askSaid: bar.querySelector('.seg.ask').textContent,
        clock: whole(bar.querySelector('.clock')), lane: Math.round(document.querySelector('#sbSwim').getBoundingClientRect().width),
        dishes: (tick => ({ shown: getComputedStyle(tick).visibility === 'visible', widest: Math.max(...[...tick.children].map(item => item.offsetWidth)) }))(document.querySelector('#sbSwim .ltick')),
        ...Object.fromEntries([['sign', '.fsign'], ['lunch', '.lsign']].map(([name, q]) => [name, (sign => { const r = sign.getBoundingClientRect(), l = document.querySelector('#sbSwim').getBoundingClientRect(); return { shown: getComputedStyle(sign).visibility === 'visible', whole: r.left >= l.left - 0.5 && r.right <= l.right + 0.5 }; })(document.querySelector('#sbSwim ' + q))])),
        segs: [...bar.querySelectorAll('#sbLeft > .seg, #sbRight > .seg')].map(el => el.getBoundingClientRect().right <= innerWidth + 0.5) };
    })())`,
        )
        .then(JSON.parse);

    const shot = async name => {
      await ctx.settle();

      await ctx.shot(name, {
        ...(await ctx
          .evaluate(
            `JSON.stringify((r => ({ x: 0, y: Math.round(r.top) - 6, width: Math.round(r.width), height: Math.round(r.height) + 12 }))(document.querySelector('#sbar').getBoundingClientRect()))`,
          )
          .then(JSON.parse)),
      });
    };

    out.widths = {};
    let taken = -1;

    for (const width of WIDTHS) {
      await ctx.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ctx.waitFor(`innerWidth === ${width}`, { what: `${width} px` });
      await ctx.settle();
      const at = await read();

      out.widths[width] = at;
      ctx.assert.equal(at.over, 0, `${width} px: nothing overflows the bar: ${JSON.stringify(at)}`);
      ctx.assert.ok(at.ask && at.askSaid === '3 asking · 1h', `${width} px: the asking count whole`);
      ctx.assert.ok(at.clock, `${width} px: the clock whole`);
      ctx.assert.ok(at.segs.every(Boolean), `${width} px: every segment in the window`);
      ctx.assert.ok(!at.sign.shown || at.sign.whole, `${width} px: the fishing sign whole or not at all`);
      ctx.assert.ok(!at.fit || !at.sign.shown, `${width} px: given way, the sign is out of sight`);
      ctx.assert.ok(!at.lunch.shown || at.lunch.whole, `${width} px: the lunch sign whole or not at all`);

      ctx.assert.equal(
        at.dishes.shown,
        at.lane >= at.dishes.widest,
        `${width} px: the dishes run only in a lane that holds the widest whole: ${JSON.stringify(at.dishes)}`,
      );

      const steps = at.fit ? at.fit.split(' ') : [];

      ctx.assert.deepEqual(steps, ORDER.slice(0, steps.length), `${width} px: the order's first steps: ${at.fit}`);
      ctx.assert.ok(steps.length >= taken, `${width} px: more steps as it narrows`);
      taken = steps.length;
      await shot(`${width}`);
    }

    ctx.assert.ok(taken >= 2, `the app's least width takes words to glyphs at least: ${taken}`);

    // wider than it needs: no step taken, and the fishing sign back, whole
    await ctx.send('Emulation.setDeviceMetricsOverride', {
      width: 2200,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await ctx.waitFor(`innerWidth === 2200`, { what: '2200 px' });
    await ctx.settle();
    out.wide = await read();

    ctx.assert.deepEqual(
      [out.wide.fit, out.wide.over, out.wide.sign, out.wide.lunch, out.wide.dishes.shown],
      ['', 0, { shown: true, whole: true }, { shown: true, whole: true }, true],
      'room for all, both signs whole, the dishes running',
    );

    await shot('2200');

    // wide again: every step taken back
    await ctx.send('Emulation.setDeviceMetricsOverride', {
      width: 1600,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await ctx.waitFor(`innerWidth === 1600`, { what: '1600 px again' });
    await ctx.settle();
    out.back = await read();
    ctx.assert.equal(out.back.fit, out.widths[1600].fit, 'back at 1600 px, the steps of 1600 px');
    return out;
  } finally {
    for (const child of sleeps) child.kill();
  }
}
