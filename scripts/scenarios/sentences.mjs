// Loops, a page of sentences (2026-12-24, public/js/loops/sentences.js): every kind of loop said in one, each blank of
// each kept as it is changed; a standing yes changed, switched off and on, its history with what it sent, taken back;
// what is off under what is on; ↑↓ from one to the next, ⏎ into its history, back to where the page was scrolled; a
// narrow column, where nothing spills. Its place, the board's own two and what stands behind ＋ are loops.mjs's.
import { mkdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard({ env: { OUTBOX_MINUTE_MS: '20', LOOP_SETTLE_MS: '50' }, prefs: { lanesShut: [] } });
const FIRST = 'acme/widgets#72';

export const meta = { ...desk.meta, fixture: 'auto' };

const ANA = { id: 'U0ANA', name: 'Ana', kind: 'person' };
const CHANNEL = { id: 'C0ERRORS', name: 'errors', kind: 'channel' };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const sel = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => run(`${sel(selector)}.click()`);
  const row = id => `#lppage .lps[data-id="${id}"]`;
  const loops = async () => (await ctx.server.api('api/loops')).body;
  const loop = async id => (await loops()).loops.find(one => one.id === id);

  const pick = (id, blank, value) =>
    run(
      `(box => { box.value = ${JSON.stringify(value)}; box.dispatchEvent(new Event('change', { bubbles: true })); })(${sel(`${row(id)} [data-ls="${blank}"]`)})`,
    );

  /** Changed on the page, and kept: `of` reads it back from the server. */
  const change = async (id, blank, value, of, want) => {
    await pick(id, blank, value);

    for (let tries = 0; tries < 40; tries++) {
      if (JSON.stringify(of(await loop(id))) === JSON.stringify(want)) break;
      await ctx.sleep(50);
    }

    assert.deepEqual(of(await loop(id)), want, `${id}: ${blank}`);

    await ctx.waitFor(
      `${sel(`${row(id)} [data-ls="${blank}"] option[selected]`)}?.value === ${JSON.stringify(value)}`,
      {
        what: `${id}’s ${blank}, drawn`,
      },
    );
  };

  const make = async more => {
    const { status, body } = await ctx.server.post('api/loops', { loop: { on: false, ...more } });

    assert.equal(status, 200, JSON.stringify(body));
    return body.loop.id;
  };

  const [cwd, other] = ['widgets', 'bravo'].map(name => {
    const dir = join(ctx.server.dir, name);

    mkdirSync(dir, { recursive: true });
    return realpathSync(dir);
  });

  const goal = (kind, args, more = {}) => make({ do: 'goal', goal: kind, args, ...more });

  const ids = {
    repo: await goal('repo', { repo: 'acme/widgets' }),
    slack: await goal('slack', { who: [ANA], effort: 'high' }),
    env: await goal('env', {}, { cwd }),
    errors: await goal('errors', { who: [CHANNEL] }, { cwd }),
    chase: await goal('chase', { who: [ANA], url: prUrl(FIRST) }),
    mine: await goal('mine', { repo: 'acme/bravo' }),
    rebase: await goal('rebase', {}),
    threads: await goal('threads', { who: [ANA] }),
    hours: await make({ name: 'Disk', do: 'shell', cmd: 'df -h /', cwd, when: { cron: '0 */2 * * *' }, land: 'home' }),
    read: await make({
      name: 'Flaky',
      do: 'read',
      prompt: 'Find the tests that failed twice this week',
      cwd: other,
      when: { cron: '15 9 1 * *' },
      land: 'ask',
    }),
  };

  // a standing yes, and what it sent
  desk.plan([
    {
      match: `^Review ${prUrl(FIRST)}`,
      answer: { state: 'post', said: 'One thing held up.' },
      review: {
        commit_id: desk.head(FIRST),
        event: 'REQUEST_CHANGES',
        body: '',
        comments: [{ path: 'src/pages.js', line: 21, side: 'RIGHT', body: 'A size of `0` gives no page at all.' }],
      },
    },
  ]);

  const { rule } = (await ctx.server.post('api/always', { what: 'changes', where: 'acme/widgets' })).body;

  await ctx.server.post('api/loops', { loop: { do: 'goal', goal: 'pr', args: { url: prUrl(FIRST) } } });
  await ctx.evaluate('window.peix.loops()');

  await ctx.waitFor(`/1 sent/.test(${sel(`${row(rule.id)} .lpwk`)}?.textContent)`, {
    what: 'the yes, and what it sent',
  });

  const order = await run(`[...document.querySelectorAll('#lppage .lps')].map(one => one.classList.contains('off'))`);

  assert.deepEqual(
    order,
    [...order].sort((left, right) => Number(left) - Number(right)),
    'what is off under what is on',
  );

  assert.equal(order.length, 3 + 1 + 1 + 1 + Object.keys(ids).length); // looks, a reply cut off and early reading first

  // every blank of every kind
  await change(ids.repo, 'effort', 'max', one => one.args.effort, 'max');
  await change(ids.repo, 'asks', 'approve', one => one.args.asks, 'approve');
  await change(ids.slack, 'effort', 'medium', one => one.args.effort, 'medium');
  await change(ids.slack, 'pace', '*/30', one => one.when.cron.split(' ')[0], '*/30');
  await change(ids.env, 'at', '07:30', one => one.when.cron.split(' ').slice(0, 2), ['30', '7']);
  await change(ids.errors, 'day', 'daily', one => one.when.cron.split(' ').at(-1), '*');
  await change(ids.chase, 'ping', '60', one => one.args.every, 60);
  await change(ids.chase, 'most', '2', one => one.args.most, 2);
  await change(ids.hours, 'every', '4', one => one.when.cron, '0 */4 * * *');
  await change(ids.hours, 'land', 'quiet', one => one.land, 'quiet');

  const folder = await run(
    `[...${sel(`${row(ids.hours)} [data-ls="cwd"]`)}.options].map(option => option.value).find(value => value !== ${JSON.stringify(cwd)})`,
  );

  await change(ids.hours, 'cwd', folder, one => one.cwd, folder); // one a chat of yours is in

  assert.match(
    await run(`${sel(row(ids.read))}.textContent`),
    /Ask Claude “Find the tests that failed twice this week” in bravo/,
  );

  // a narrow column: no sentence spills out of it
  await ctx.settle();
  await ctx.shot('all');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 900,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.settle();

  const spill = await run(`(page => page.scrollWidth - page.clientWidth)(${sel('#lppage')})`);

  assert.ok(spill <= 0, `${spill} px too wide`);
  await ctx.shot('narrow');
  await ctx.send('Emulation.clearDeviceMetricsOverride');
  await ctx.settle();

  // the yes: its words are its terms
  const kept = async () => (await loops()).auto.always.find(one => one.id === rule.id);

  await pick(rule.id, 'where', 'acme');

  await ctx.waitFor(`${sel(`${row(rule.id)} [data-ls="where"] option[selected]`)}?.value === 'acme'`, {
    what: 'every repo',
  });

  await pick(rule.id, 'hold', '10');

  await ctx.waitFor(`${sel(`${row(rule.id)} [data-ls="hold"] option[selected]`)}?.value === '10'`, {
    what: 'ten minutes',
  });

  assert.deepEqual([(await kept()).where, (await kept()).hold], ['acme', 10]);
  await click(`${row(rule.id)} input.sw`);

  await ctx.waitFor(
    `/^Off since today · In the last week: 1 sent/.test(${sel(`${row(rule.id)} .lpwk`)}?.textContent)`,
    {
      what: 'the yes, off',
    },
  );

  // by the keys: ↓ to the next sentence's line, ⏎ into its history, esc back to where the page stood
  const press = (key, code = key) =>
    run(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify(code)}, bubbles: true, cancelable: true }))`,
    );

  await run(`${sel('#lppage .lpwk')}.focus()`);
  await press('ArrowDown');
  assert.equal(await run(`document.activeElement === document.querySelectorAll('#lppage .lpwk')[1]`), true);
  await run(`${sel(`${row(rule.id)} .lpwk`)}.scrollIntoView()`);
  const top = await run(`${sel('#lppage')}.scrollTop`);

  await click(`${row(rule.id)} .lpwk`);
  await ctx.waitFor(`document.querySelectorAll('#lppage .lprunrow.auto').length === 1`, { what: 'what it sent' });
  assert.match(await run(`${sel('#lppage .lprunrow.auto')}.textContent`), /widgets#72.*sent$/);
  assert.match(await run(`${sel('#lppage .lpsays')}.textContent`), /^You said yes to these today\. /);
  await ctx.settle();
  await ctx.shot('yes');
  await press('Escape');
  await ctx.waitFor(`!!${sel(row(rule.id))}`, { what: 'every sentence again' });
  assert.equal(await run(`${sel('#lppage')}.scrollTop`), top, 'where it stood');

  await click(`${row(rule.id)} .lpwk`);
  await ctx.waitFor(`!!${sel('#lppage [data-ls-act="forget"]')}`, { what: 'its page' });
  await click('#lppage [data-ls-act="forget"]');
  await ctx.waitFor(`!!${sel('#lppage .lpsayf')} && !${sel(row(rule.id))}`, { what: 'taken back, and gone' });
  assert.equal(await kept(), undefined);
  return { sentences: order.length };
}
