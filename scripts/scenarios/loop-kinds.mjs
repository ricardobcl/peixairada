// The older kinds of loops, off (Settings › Experimental; 2026-12-31): what is left is the loops on a clock, all of them in
// Settings › Loops — the two that come with the board and are off too —, each with its page of runs, opened from its
// sentence and left by Esc for the chat; New loop writes one as a sentence of menus, with no box to say it in; and no page
// lists them all. A loop with a goal that was switched off before is nowhere but in the setup, its kind's switch there to
// have it back. What the board's own three did is a press away from their rows.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

const box = realpathSync(tmpDir('peix-kinds-'));
const CONFIG = join(box, 'config.json');

mkdirSync(join(box, 'widgets'));

const loops = [
  {
    id: 'counts',
    name: 'Counts',
    do: 'shell',
    cmd: 'echo counted',
    cwd: join(box, 'widgets'),
    when: { cron: '0 9 * * 1' },
  },
  { id: 'reviews', name: 'Widgets’ reviews', on: false, do: 'goal', goal: 'repo', args: { repo: 'acme/widgets' } },
  { id: 'stale-sweep', name: 'Stale sweep', on: false, do: 'sweep', when: { cron: '0 17 * * 5' }, land: 'home' },
];

writeFileSync(CONFIG, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], loops }));

export const meta = {
  ...{ server: true, fixture: 'auto', size: [1440, 900] },
  env: { CONFIG_FILE: CONFIG, TRIALS: '', LOOPS_TICK_MS: '400' },
};

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const inLoops = () => run(`document.getElementById('main').classList.contains('loops')`);

  const esc = () =>
    run(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
    );

  const settings = async tab => {
    if (!(await run(`document.querySelector('#settings').open`))) await ctx.cmd('Comma');
    await click(`#settings .stabs [data-tab="${tab}"]`);
  };

  const pane = async () => {
    await settings('loops');
    await ctx.waitFor(`document.querySelector('#lrOwn .lps')`, { what: 'the loops in Settings' });
  };

  const own = () => read(`[...document.querySelectorAll('#lrOwn .lps')].map(row => row.dataset.id)`);

  await pane();
  assert.deepEqual(await own(), ['counts', 'stale-sweep'], 'those on a clock, the one that is off too, and no other');
  assert.equal(await run(`document.querySelector('#lrPage').textContent`), 'New loop');
  await ctx.shot('loop-kinds-off');

  // its page: Run now, its runs; Esc is the chat again
  await click('#lrOwn .lps[data-id="counts"] .lpwk');
  await ctx.waitFor(`document.querySelector('#lppage .lpph[data-id="counts"]')`, { what: 'its page' });
  assert.equal(await run(`document.querySelector('#lpAll').offsetWidth`), 0, 'no page of all of them to go back to');
  await click('#lppage [data-page-act="run"]');

  await ctx.waitFor(`document.querySelector('#lppage .lprunrow .said')?.textContent.includes('counted')`, {
    what: 'its run',
  });

  await ctx.shot('loop-kinds-page');
  await esc();
  assert.equal(await inLoops(), false, 'Esc leaves');

  // New loop: the sentence of menus, no box; Cancel leaves, Save ends on its page
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelectorAll('#picklist .pkrow').length > 9`, { what: 'the launcher' });
  await ctx.fill('#pickq', '>new loop');
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.action')`, { what: 'New loop in the launcher' });
  await click('#picklist .pkrow.action');
  await ctx.waitFor(`document.querySelector('#lppage .lccomp')`, { what: 'the composer' });

  assert.equal(
    await run(`!!document.querySelector('[data-lc="say"], #lgSay, [data-ls-say]')`),
    false,
    'none said in words',
  );

  await click('[data-lc="cancel"]');
  await ctx.waitFor(`!document.getElementById('main').classList.contains('loops')`, { what: 'the chat again' });
  await pane();
  await click('#lrPage');
  await ctx.waitFor(`document.querySelector('#lcTold')`, { what: 'the composer, from Settings' });
  await ctx.fill('#lcTold', 'Say what failed overnight');
  await click('[data-lc="save"]');

  await ctx.waitFor(`document.querySelector('#lppage .lpph h2')?.textContent.includes('Say what failed')`, {
    what: 'the one made',
  });

  await click('#lppage [data-page-act="delete"]');
  await click('#lppage [data-page-act="delete"]');

  await ctx.waitFor(`!document.getElementById('main').classList.contains('loops')`, {
    what: 'gone, and the chat again',
  });

  const kept = () => JSON.parse(readFileSync(CONFIG, 'utf8')).loops.map(loop => loop.id);

  assert.deepEqual(kept(), ['counts', 'reviews', 'stale-sweep'], 'a save keeps the one that is not shown');

  // what the board's own did
  await pane();
  await click('[data-ls-did="looks"]');
  await ctx.waitFor(`document.querySelector('#lppage .lpsone[data-id="looks"]')`, { what: 'what the looks did' });
  await esc();
  assert.equal(await inLoops(), false);

  // its kind's switch, there since the setup has one: the page, the box and the loop as they were
  await settings('trials');
  await ctx.waitFor(`document.querySelector('#trialKinds')?.offsetWidth`, { what: 'the row of the older kinds' });
  await ctx.shot('loop-kinds-row');
  await click('#trialKinds');
  await pane();
  await ctx.waitFor(`document.querySelector('#lrOwn .lps[data-id="reviews"]')`, { what: 'the loop with a goal' });
  assert.deepEqual(await own(), ['counts', 'reviews'], 'what comes with the board and is off is behind ＋ again');
  await click('#lrPage');
  await ctx.waitFor(`document.querySelector('#lppage [data-ls-say]')`, { what: 'their page, with its box' });
  await click('#lpNew');
  await ctx.waitFor(`document.querySelector('#lgSay')`, { what: 'the box' });
  await esc();
  await settings('trials');
  await click('#trialKinds');
  await ctx.waitFor(`!document.getElementById('main').classList.contains('loops')`, { what: 'the page gone with it' });
}
