// Lanes that fold (2026-10-11, later; three state chips filtered the list before): a lane's head is a toggle — its
// cards fold away, the head and its count stay — and Done, Idle and Snoozed are folded to begin with (the board's own
// default, asked for here: the harness opens every lane otherwise). A chat ticked done folds into Done; a click opens
// it, another folds the Ready lane; ⏎ on a head does the same; a reload keeps what was folded. And Idle (2026-10-12):
// a chat untouched for longer than four days is Idle, folded. A reply the board has not shown stays where its last word
// puts it (a lane of its own that morning) and is what the list bar's New replies filter shows — every match, under heads that do not fold — until the chat is opened, which the server keeps, so a
// reload does not bring it back. The rail's Chats counts those replies (2026-12-21), whatever narrows the list.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture, replyLines, slugOf } from '../fixture.mjs';

// no list of folded lanes: the board's own (core.js gives one that is not a list its default)
export const meta = { server: true, fixture: 'auto', prefs: { lanesShut: null } };

const lanes = ctx =>
  ctx
    .evaluate(
      `JSON.stringify([...document.querySelectorAll('#slist > *')].map(e => e.classList.contains('lane') ? 'lane:' + e.dataset.lane + (e.classList.contains('shut') ? ' (folded)' : '') + ' ' + e.querySelector('b').textContent : e.classList.contains('card') ? 'card' : null).filter(Boolean))`,
    )
    .then(JSON.parse);

export default async function (ctx) {
  const out = {};
  const [one, two] = ctx.fixture.chats;

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 2`, { what: "the fixture's two chats" });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('.fchip').length`),
    0,
    "no state chips any more, in the bar or the list's foot",
  );

  ctx.assert.deepEqual(
    (await ctx.peix('prefs()')).lanesShut,
    ['done', 'idle', 'snoozed'],
    "the board's own: Done, Idle and Snoozed folded to begin with",
  );

  // a chat ticked done goes into the folded Done lane: its card folds away, the lane's head counts it
  await ctx.server.post(`api/sessions/${two.id}/done`, { done: true });
  await ctx.waitFor(`document.querySelector('#slist > .gsep.lane.done.shut')`, { what: 'the Done lane, folded' });
  await ctx.settle();
  await ctx.waitFor(`!document.querySelector('.rn.rolling')`);
  out.ticked = await lanes(ctx);

  ctx.assert.deepEqual(
    out.ticked,
    ['lane:ready 1', 'card', 'lane:done (folded) 1'],
    'the ticked card out of sight, counted on its folded head, Done last',
  );

  ctx.assert.equal(
    await ctx.evaluate(`(el => el.dataset.tip ?? el.title)(document.querySelector('#slist > .gsep.lane.done'))`),
    '1 chat ticked done — click to show it',
    'one chat, said as one',
  );

  // a click opens Done; another folds Ready
  const click = lane => ctx.evaluate(`document.querySelector('#slist > .gsep.lane[data-lane="${lane}"]').click()`);

  await click('done');
  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 2`, { what: 'the done card back' });
  out.open = await lanes(ctx);
  ctx.assert.deepEqual(out.open, ['lane:ready 1', 'card', 'lane:done 1', 'card'], 'Done open');
  await click('ready');
  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 1`, { what: 'the ready card folded away' });
  await ctx.settle();

  out.folded = {
    lanes: await lanes(ctx),
    moves: (await ctx.peix('motion()'))
      .filter(move => move.kind === 'leave' || move.kind === 'fold')
      .map(move => move.kind),
  };

  ctx.assert.deepEqual(
    out.folded.lanes,
    ['lane:ready (folded) 1', 'lane:done 1', 'card'],
    'Ready folded, its head and count kept',
  );

  ctx.assert.ok(
    out.folded.moves.includes('fold') && out.folded.moves.includes('leave'),
    'the card folded away, as a ticked one does',
  );

  ctx.assert.equal(
    await ctx.evaluate(
      `document.querySelector('#slist > .gsep.lane[data-lane="ready"]').getAttribute('aria-expanded')`,
    ),
    'false',
  );

  // ⏎ on a head opens it again, and the keys stay on it
  await ctx.evaluate(`document.querySelector('#slist > .gsep.lane[data-lane="ready"]').focus()`);

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 2`, { what: 'Ready open again by ⏎' });

  ctx.assert.equal(
    await ctx.evaluate(`document.activeElement?.dataset?.lane`),
    'ready',
    'the keys on the head drawn anew',
  );

  // a reload keeps it: fold Done again, reload
  await click('done');
  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 1`);
  await ctx.reload();

  await ctx.waitFor(
    `document.querySelector('#slist > .gsep.lane.done.shut') && document.querySelectorAll('#slist > .card').length === 1`,
    { what: 'Done still folded after a reload' },
  );

  await ctx.settle();
  await ctx.shot('lanes', { x: 0, y: 0, width: 420, height: 320 });

  // an old chat is Idle, folded; a reply the board has not shown is Ready as any, and the New replies filter's
  const [old] = makeFixture(ctx.fixture.dir, [
    {
      cwd: one.cwd,
      title: 'an old one',
      prompt: 'from last week',
      reply: 'yes',
      at: new Date(Date.now() - 9 * 86_400_000),
    },
  ]).chats;

  await ctx.waitFor(
    `document.querySelector('#slist > .gsep.lane.idle.shut')?.querySelector('b')?.textContent === '1'`,
    { what: 'the old chat, counted on the folded Idle head' },
  );

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('#slist > .card[data-id="${old.id}"]')`),
    false,
    'its card folded away',
  );

  appendFileSync(
    join(ctx.fixture.dir, 'projects', slugOf(one.cwd), `${one.id}.jsonl`),
    `${replyLines({ id: one.id, cwd: one.cwd, text: 'And one more thing.' })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`(s => s?.lastReplyAt > s?.seenAt)(window.peix.session('${one.id}'))`, {
    what: 'the reply, after the board last showed the chat',
  });

  await ctx.settle();
  await ctx.waitFor(`!document.querySelector('.rn.rolling')`);
  out.replied = await lanes(ctx);

  ctx.assert.deepEqual(
    out.replied,
    ['lane:ready 1', 'card', 'lane:idle (folded) 1', 'lane:done (folded) 1'],
    'no lane of its own: Ready, by its last word',
  );

  const rail = () =>
    ctx
      .evaluate(
        `JSON.stringify((button => [button.querySelector('.rdot:not([hidden])')?.textContent ?? '', /^Chats — 1 with a new reply · every chat/.test(button.dataset.tip ?? button.title), /new reply/.test(button.getAttribute('aria-label'))])(document.querySelector('#rail [data-place="chats"]')))`,
      )
      .then(JSON.parse);

  out.rail = await rail();
  ctx.assert.deepEqual(out.rail, ['1', true, true], "the rail's Chats counts it, and says so");
  await ctx.shot('rail-new', { x: 0, y: 0, width: 420, height: 320 });

  const menu = () =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('#ctxm button')].map(b => b.textContent + (b.getAttribute('aria-checked') === 'true' ? ' ✓' : '')))`,
      )
      .then(JSON.parse);

  const FILTER_ON = `document.querySelector('#gbar .gct[data-bar="filter"]')`;

  const choose = async label => {
    await ctx.evaluate(`document.querySelector('#gbar [data-bar="add"]').click()`);
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: "the list bar's Filter menu" });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(b => b.textContent.startsWith(${JSON.stringify(label)})).click()`,
    );
  };

  await ctx.evaluate(`document.querySelector('#gbar [data-bar="add"]').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: "the list bar's Filter menu" });
  out.menu = await menu();

  ctx.assert.ok(
    ['New replies', 'Pinned only'].every(name => out.menu.some(row => row.startsWith(name))) &&
      !out.menu.some(row => /move/i.test(row)),
    `the list bar's Filter: new replies and the pinned (on by default, 2026-11-25), no Your move: ${JSON.stringify(out.menu)}`,
  );

  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  await choose('New replies');
  await ctx.waitFor(FILTER_ON, { what: 'the filter on, a chip in the bar' });
  await ctx.settle();
  await ctx.waitFor(`!document.querySelector('.rn.rolling')`);

  out.filtered = {
    lanes: await lanes(ctx),
    still: await ctx.evaluate(
      `!!document.querySelector('#slist > .gsep.lane.ready.still') && !document.querySelector('#slist > .gsep.lane.ready[role]')`,
    ),
    says: await ctx.evaluate(`${FILTER_ON}.textContent`),
  };

  ctx.assert.deepEqual(
    out.filtered,
    { lanes: ['lane:ready 1', 'card'], still: true, says: 'Replies' },
    'the new reply alone, its head one that does not fold, the bar’s chip saying so',
  );

  await ctx.shot('filter', { x: 0, y: 0, width: 420, height: 200 });
  await ctx.openChat(one.id);

  await ctx.waitFor(
    `document.querySelectorAll('#slist > .card').length === 0 && document.querySelector('#slist .none b')?.textContent === 'No new replies'`,
    { what: 'opened, it is no new reply' },
  );

  ctx.assert.deepEqual(await rail(), ['', false, false], 'nor on the rail');

  await ctx.reload();

  await ctx.waitFor(`${FILTER_ON} && document.querySelector('#slist .none b')?.textContent === 'No new replies'`, {
    what: 'after a reload too: the server kept that it was shown, the page the filter',
  });

  ctx.assert.ok(
    (await ctx.peix(`session('${one.id}')`)).seenAt > (await ctx.peix(`session('${one.id}')`)).lastReplyAt,
    'seen after its reply',
  );

  await ctx.evaluate(`document.querySelector('#gbar .gcx[data-x="filter"]').click()`);

  await ctx.waitFor(`!${FILTER_ON} && document.querySelectorAll('#slist > .card').length === 1`, {
    what: 'every chat again',
  });

  ctx.assert.deepEqual(
    await lanes(ctx),
    ['lane:ready 1', 'card', 'lane:idle (folded) 1', 'lane:done (folded) 1'],
    'the folds as they were',
  );

  // what wants you counts what the lanes call asking (2026-10-14): a question on a chat ticked done is in the Done lane,
  // not Asking you — and no longer in the page's title, the Dock's badge or the menu bar's count either
  // a claude the tick does not end at once — one that takes its SIGTERM slowly (the SIGKILL comes 5 s on): still alive
  // and asking, but done. Not a registry start that is not the process's: that reads dead since 2026-10-14 (procAlive)
  const sleeper = spawn('/bin/sh', ['-c', "trap '' TERM; exec sleep 120"], { stdio: 'ignore' });

  try {
    const [asking] = makeFixture(ctx.fixture.dir, [
      {
        cwd: one.cwd,
        title: 'a question',
        prompt: 'may I?',
        reply: 'asking',
        at: new Date(),
        live: { pid: sleeper.pid, status: 'waiting', waitingFor: 'permission prompt' },
      },
    ]).chats;

    await ctx.waitFor(
      `window.peix.session('${asking.id}')?.status === 'needs-input' && document.title.startsWith('(1) ')`,
      {
        what: 'the question, counted in the title',
      },
    );

    await ctx.server.post(`api/sessions/${asking.id}/done`, { done: true });
    await ctx.waitFor(`window.peix.session('${asking.id}')?.done === true`, { what: 'the asking chat ticked done' });
    await ctx.sleep(300);

    out.doneAsking = await ctx
      .evaluate(
        `JSON.stringify({ title: document.title, alive: window.peix.session('${asking.id}').alive, status: window.peix.session('${asking.id}').status, bar: !!document.querySelector('#sbar .seg.ask') })`,
      )
      .then(JSON.parse);

    ctx.assert.deepEqual(
      { title: out.doneAsking.title, bar: out.doneAsking.bar },
      { title: 'peixAIrada', bar: false },
      `a done chat's question is counted nowhere: ${JSON.stringify(out.doneAsking)}`,
    );
  } finally {
    try {
      sleeper.kill();
    } catch {
      // cleanup: never over the scenario's own failure
    }
  }

  return out;
}
