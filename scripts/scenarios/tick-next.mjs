// Ticking the open chat moves on (2026-09-30). Three chats in one folder, minutes old, over the fixture's two a day
// old: the list reads First, Second, Third, Plain chat, Two PRs mentioned. What is checked: ✓ on the open card opens
// the card below it; on the last card still to do it opens the one above, stepping over the done cards under it, and over a
// snoozed one with its lane open; ✓ on a
// card that is not open leaves the open chat alone; ↩ moves nothing; the chats step's ✓ (⌥⌘N) moves on the same
// way; the open chat's card in a shut lane, ticked from its banner, opens the top card to do (2026-12-07); ✓ on the
// last chat still to do goes home (2026-12-05); the card is Done with the tick, its POST held, before the server
// knows, a push it sent before undoing nothing (2026-12-05, night); a tick the server refuses puts the card back, the
// chat opened again from home (both 2026-12-05), a push for it come in between too (2026-12-07); the ✓ clicked with
// the pointer resting on it fills green at once, as the hover would otherwise have it (2026-12-05); and the header's
// ✓ Done moves on as the card's does, and on a done chat says Bring back and brings it back (2026-12-14).
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeFixture } from '../fixture.mjs';
import { waitFor as until } from '../../lib/testserver.mjs';

export const meta = { realMotion: true, server: true, fixture: 'auto' };

const byTitle = title =>
  `[...document.querySelectorAll('#slist > .card')].find(c => c.querySelector('.title').textContent === ${JSON.stringify(title)})`;

const order = ctx =>
  ctx.evaluate(
    `[...document.querySelectorAll('#slist > .card')].map(c => c.querySelector('.title').textContent + (c.classList.contains('done') ? ' ✓' : ''))`,
  );

const current = ctx => ctx.evaluate(`window.peix.state().current`);

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-tick-next', 'ticks-repo');
  const minutesAgo = minutes => new Date(Date.now() - minutes * 60_000);

  const [first, second, third] = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'First', prompt: 'one', reply: 'done one', at: minutesAgo(10) },
    { cwd, title: 'Second', prompt: 'two', reply: 'done two', at: minutesAgo(20) },
    { cwd, title: 'Third', prompt: 'three', reply: 'done three', at: minutesAgo(30) },
  ]).chats;

  const [twoPrs, plain] = ctx.fixture.chats;

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 5`, {
    what: "the three chats and the fixture's two",
  });

  out.order = await order(ctx);
  ctx.assert.deepEqual(out.order, ['First', 'Second', 'Third', 'Plain chat', 'Two PRs mentioned'], 'the newest first');

  const tick = async title => {
    await ctx.evaluate(`${byTitle(title)}.querySelector('.act').click()`);
  };

  const isDone = id => ctx.peix(`session(${JSON.stringify(id)})`).then(session => session.done);

  // ---- ✓ on the open chat: the card below opens ----
  await ctx.openChat(second.id);
  await tick('Second');

  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(third.id)}`, {
    what: 'Third, the card below, open',
  });

  await ctx.waitFor(`window.peix.session(${JSON.stringify(second.id)}).done`, { what: 'Second done' });

  await ctx.waitFor(`location.hash === '#${third.id}' && ${byTitle('Third')}.classList.contains('active')`, {
    what: 'Third the active card',
  });

  await ctx.settle();
  out.afterDown = await order(ctx);

  ctx.assert.deepEqual(
    out.afterDown,
    ['First', 'Third', 'Plain chat', 'Two PRs mentioned', 'Second ✓'],
    'Second went to the done cards',
  );

  await ctx.shot('moved-down');

  // ---- ✓ on the last chat still to do: the one above, over the done card under it ----
  await ctx.server.post(`api/sessions/${first.id}/snooze`, { until: new Date(Date.now() + 3_600_000).toISOString() });

  await ctx.waitFor(`document.querySelector('#slist > .gsep.lane[data-lane="snoozed"]')`, { what: 'First snoozed' });

  if (!(await ctx.evaluate(`!!${byTitle('First')}`))) {
    await ctx.evaluate(`document.querySelector('#slist > .gsep.lane[data-lane="snoozed"]').click()`);
  }

  await ctx.waitFor(`${byTitle('First')}?.dataset.rank === 'snoozed'`, { what: 'its card in the open lane' });
  await ctx.openChat(twoPrs.id);
  await tick('Two PRs mentioned');

  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(plain.id)}`, {
    what: 'Plain chat, the card above, open',
  });

  await ctx.waitFor(`window.peix.session(${JSON.stringify(twoPrs.id)}).done`, { what: 'Two PRs mentioned done' });

  await ctx.server.post(`api/sessions/${first.id}/snooze`, { undo: true });
  await ctx.waitFor(`${byTitle('First')}?.dataset.rank === 'ready'`, { what: 'First awake again' });

  // ---- ✓ on a card that is not open: the open chat stays ----
  await tick('First');
  await ctx.waitFor(`window.peix.session(${JSON.stringify(first.id)}).done`, { what: 'First done' });
  await ctx.sleep(300);
  ctx.assert.equal(await current(ctx), plain.id, 'ticking another card leaves the open chat where it is');

  // ---- ↩ moves nothing ----
  await ctx.evaluate(`${byTitle('First')}.querySelector('.act[data-act="reopen"]').click()`);
  await ctx.waitFor(`!window.peix.session(${JSON.stringify(first.id)}).done`, { what: 'First back' });
  ctx.assert.equal(await current(ctx), plain.id, 'unticking moves nothing');

  // ---- the chats step's ✓ on the open chat moves on the same way ----
  await ctx.settle();
  out.beforePick = await order(ctx);

  ctx.assert.deepEqual(
    out.beforePick,
    ['First', 'Third', 'Plain chat', 'Second ✓', 'Two PRs mentioned ✓'],
    'First is back on top',
  );

  await ctx.openChat(third.id);
  await ctx.key('KeyN');

  await ctx.waitFor(`document.querySelector('#pickq').placeholder.startsWith('New chat — a project')`, {
    what: 'the project step',
  });

  await ctx.fill('#pickq', 'ticks-repo');

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelector('#pickq').placeholder.startsWith('ticks-repo — an open chat')`, {
    what: 'the chats step',
  });

  const row = await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].findIndex(r => r.querySelector('button.pkdone')?.dataset.id === ${JSON.stringify(third.id)})`,
  );

  ctx.assert.ok(row > 0, 'Third has its row, with a ✓');

  await ctx.evaluate(
    `document.querySelectorAll('#picklist .pkrow')[${row}].querySelector('button.pkdone').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))`,
  );

  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(plain.id)}`, {
    what: 'Plain chat, the card below Third, open',
  });

  await ctx.waitFor(`window.peix.session(${JSON.stringify(third.id)}).done`, { what: 'Third done' });
  ctx.assert.ok(await ctx.evaluate(`document.querySelector('#pick').open`), 'the picker stays up');
  await ctx.shot('moved-from-picker');
  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // ---- the open chat's card in a shut lane, ticked from its banner: the first card to do, not home (2026-12-07) ----
  const [old] = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Old', prompt: 'old', reply: 'done old', at: new Date(Date.now() - 10 * 86_400_000) },
  ]).chats;

  await ctx.waitFor(`!!${byTitle('Old')}`, { what: 'Old, in the Idle lane' });
  await ctx.openChat(old.id);
  await ctx.evaluate(`document.querySelector('#slist > .gsep.lane[data-lane="idle"]').click()`);
  await ctx.waitFor(`!${byTitle('Old')}`, { what: 'the Idle lane shut, Old with it' });
  await ctx.evaluate(`window.peixDone(${JSON.stringify(old.id)})`);

  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(first.id)}`, {
    what: 'First, the top card to do, open',
  });

  await ctx.waitFor(`window.peix.session(${JSON.stringify(old.id)}).done`, { what: 'Old done' });
  await ctx.openChat(plain.id);

  // ---- ✓ on the last chat still to do: none to move on to, the column goes home ----
  await tick('First');
  await ctx.waitFor(`window.peix.session(${JSON.stringify(first.id)}).done`, { what: 'First done again' });
  ctx.assert.equal(await current(ctx), plain.id, 'Plain chat, the last to do, still open');
  await tick('Plain chat');

  await ctx.waitFor(`!window.peix.state().current && document.querySelector('#home') && location.hash === ''`, {
    what: 'home, nothing open',
  });

  await ctx.waitFor(`window.peix.session(${JSON.stringify(plain.id)}).done`, { what: 'Plain chat done' });
  await ctx.settle();

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#slist > .card.active').length`),
    0,
    'no card is the open one',
  );

  await ctx.shot('home-at-the-end');

  out.isDone = {
    first: await isDone(first.id),
    second: await isDone(second.id),
    third: await isDone(third.id),
    twoPrs: await isDone(twoPrs.id),
    plain: await isDone(plain.id),
  };

  const atHome = `!window.peix.state().current && !!document.querySelector('#home')`;
  const opened = id => `window.peix.state().current === ${JSON.stringify(id)}`;

  const serverDone = async id => {
    const { body } = await ctx.server.api('/api/sessions');

    return (Array.isArray(body) ? body : body.sessions).find(session => session.id === id).done;
  };

  // ---- the card is Done with the tick, not on the server's word: its POST held, the card done and home already ----
  await ctx.server.post(`/api/sessions/${first.id}/done`, { done: false });
  await ctx.waitFor(opened(first.id), { what: 'First, back, opened from home' });
  await ctx.settle();

  await ctx.evaluate(`(() => {
    const real = window.fetch;
    window.__held = [];
    window.fetch = function (url, opts) {
      if (!String(url).endsWith('/done')) return real.apply(this, arguments);
      return new Promise(resolve => window.__held.push(() => resolve(real.call(this, url, opts))));
    };
    window.__unhold = () => { window.fetch = real; for (const send of window.__held) send(); };
  })()`);

  await tick('First');
  await ctx.waitFor(`window.__held.length === 1`, { what: 'the tick asked, held' });

  out.beforeTheServer = {
    card: await ctx.evaluate(`${byTitle('First')}.classList.contains('done')`),
    home: await ctx.evaluate(atHome),
    server: await serverDone(first.id),
  };

  ctx.assert.deepEqual(
    out.beforeTheServer,
    { card: true, home: true, server: false },
    'Done and home before the server heard',
  );

  // a push the server sends before it reads the POST says not done; the page keeps its tick, and home does not open it
  const { seenAt } = (await ctx.server.post(`/api/sessions/${first.id}/seen`, {})).body;

  await ctx.waitFor(`window.peix.session(${JSON.stringify(first.id)}).seenAt >= ${JSON.stringify(seenAt)}`, {
    what: 'the push from before the tick, landed',
  });

  await ctx.sleep(100); // a frame or two for home to act on it

  out.stalePush = {
    done: await ctx.evaluate(`window.peix.session(${JSON.stringify(first.id)}).done`),
    card: await ctx.evaluate(`${byTitle('First')}.classList.contains('done')`),
    home: await ctx.evaluate(atHome),
    server: await serverDone(first.id),
  };

  ctx.assert.deepEqual(
    out.stalePush,
    { done: true, card: true, home: true, server: false },
    'a push from before the server heard undoes nothing',
  );

  await ctx.shot('done-before-the-server');
  await ctx.evaluate(`window.__unhold()`);
  await until(() => serverDone(first.id), { what: 'the server told, at last' });
  await ctx.settle();

  // ---- a tick the server refuses: the card back, and home opens it again ----
  await ctx.server.post(`/api/sessions/${first.id}/done`, { done: false });
  await ctx.waitFor(opened(first.id), { what: 'First, back again' });
  await ctx.settle();

  await ctx.evaluate(`(() => {
    const real = window.fetch;
    window.fetch = function (url) {
      if (!String(url).endsWith('/done')) return real.apply(this, arguments);
      window.fetch = real;
      return Promise.resolve(new Response(JSON.stringify({ error: 'refused here' }), { status: 500 }));
    };
  })()`);

  await tick('First');

  // the note first: until the tick acts (TICK_MS), First is still open and not done, as it will be once put back
  await ctx.waitFor(`/Could not tick it/.test(document.querySelector('.note')?.textContent)`, {
    what: 'the refusal said',
  });

  await ctx.waitFor(
    `!window.peix.session(${JSON.stringify(first.id)}).done && !${byTitle('First')}.classList.contains('done') && ${opened(first.id)}`,
    { what: 'First put back, and open' },
  );

  out.refused = {
    server: await serverDone(first.id),
    note: await ctx.evaluate(`document.querySelector('.note')?.textContent || ''`),
  };

  ctx.assert.equal(out.refused.server, false, 'the server never heard');
  ctx.assert.match(out.refused.note, /Could not tick it: refused here/, 'and it says so');

  // ---- refused after a push for the chat came in (2026-12-07): the push's copy holds the guess, and is put back ----
  await ctx.settle();

  await ctx.evaluate(`(() => {
    const real = window.fetch;
    window.__held = [];
    window.fetch = function (url) {
      if (!String(url).endsWith('/done')) return real.apply(this, arguments);
      window.fetch = real;
      return new Promise(resolve => window.__held.push(() => resolve(new Response(JSON.stringify({ error: 'refused late' }), { status: 500 }))));
    };
  })()`);

  const seenBefore = await ctx.peix(`session(${JSON.stringify(first.id)})`).then(session => session.seenAt);

  await tick('First');
  await ctx.waitFor(`window.__held.length === 1`, { what: 'the tick asked, its answer held' });
  await ctx.server.post(`/api/sessions/${first.id}/seen`, {});

  await ctx.waitFor(`window.peix.session(${JSON.stringify(first.id)}).seenAt !== ${JSON.stringify(seenBefore)}`, {
    what: 'a push for First while the tick is out',
  });

  ctx.assert.ok(await ctx.evaluate(`window.peix.session(${JSON.stringify(first.id)}).done`), 'the guess held over it');
  await ctx.evaluate(`window.__held[0]()`);

  await ctx.waitFor(
    `!window.peix.session(${JSON.stringify(first.id)}).done && !${byTitle('First')}.classList.contains('done') && ${opened(first.id)}`,
    { what: 'First put back after the push, and open' },
  );

  ctx.assert.equal(await serverDone(first.id), false, 'the server never heard this one either');

  // ---- the ✓ under a resting pointer: green and whole on the frame after the click, not the hover's tint ----
  await ctx.server.post(`/api/sessions/${second.id}/done`, { done: false });

  await ctx.waitFor(
    `!window.peix.session(${JSON.stringify(second.id)}).done && !${byTitle('Second')}.classList.contains('done')`,
    {
      what: 'Second back',
    },
  );

  await ctx.settle();

  const mouse = (type, atX, atY, extra = {}) =>
    ctx.send('Input.dispatchMouseEvent', { type, x: atX, y: atY, ...extra });

  const centre = sel =>
    ctx.evaluate(
      `(() => { const r = ${sel}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );

  const onTitle = await centre(`${byTitle('Second')}.querySelector('.title')`);

  await mouse('mouseMoved', onTitle.x, onTitle.y);
  await ctx.sleep(150);
  const onTick = await centre(`${byTitle('Second')}.querySelector('.act')`);

  await mouse('mouseMoved', onTick.x, onTick.y);
  await ctx.sleep(300); // at rest on it: the hover's tint and the ease have landed

  await ctx.evaluate(`(() => {
    const green = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'background: var(--idle)' }));
    window.__green = getComputedStyle(green).backgroundColor;
    green.remove();
    document.addEventListener('click', () => requestAnimationFrame(() => {
      const act = ${byTitle('Second')}.querySelector('.act');
      const style = getComputedStyle(act);
      window.__ticked = { tk: act.classList.contains('tk'), hover: act.matches(':hover'), green: style.backgroundColor === window.__green, opacity: style.opacity, color: style.color };
    }), { capture: true, once: true });
  })()`);

  await mouse('mousePressed', onTick.x, onTick.y, { button: 'left', buttons: 1, clickCount: 1 });
  await mouse('mouseReleased', onTick.x, onTick.y, { button: 'left', buttons: 0, clickCount: 1 });
  out.underPointer = await ctx.waitFor('window.__ticked', { what: 'the frame after the click' });

  ctx.assert.deepEqual(
    out.underPointer,
    { tk: true, hover: true, green: true, opacity: '1', color: 'rgb(255, 255, 255)' },
    'the ✓ under the pointer fills green, whole',
  );

  // ---- the header's ✓ Done (2026-12-14): the card's tick, so the card below opens; on a done chat, Bring back ----
  await ctx.server.post(`/api/sessions/${third.id}/done`, { done: false });
  await ctx.waitFor(`!${byTitle('Third')}.classList.contains('done')`, { what: 'Third back to do' });
  await ctx.openChat(first.id);
  await ctx.settle();
  out.headDone = await ctx.evaluate(`document.querySelector('#doneBtn').textContent`);
  ctx.assert.equal(out.headDone, 'Done', 'the header says Done');
  await ctx.evaluate(`document.querySelector('#doneBtn').click()`);
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(third.id)}`, { what: 'Third, below, open' });
  await ctx.waitFor(`window.peix.session(${JSON.stringify(first.id)}).done`, { what: 'First done from the header' });
  await ctx.openChat(first.id);
  await ctx.waitFor(`document.querySelector('#doneBtn').textContent === 'Bring back'`, { what: 'Bring back' });
  await ctx.shot('head-bring-back', { x: 380, y: 0, width: 1320, height: 60 });
  await ctx.evaluate(`document.querySelector('#doneBtn').click()`);
  await ctx.waitFor(`!window.peix.session(${JSON.stringify(first.id)}).done`, { what: 'First brought back' });
  await ctx.waitFor(`document.querySelector('#doneBtn').textContent === 'Done'`, { what: 'the slot says Done again' });
  ctx.assert.equal(await current(ctx), first.id, 'bringing it back moves nothing');

  return out;
}
