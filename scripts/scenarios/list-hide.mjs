// The chat list hidden (2026-10-25; folded to a rail of squares from 2026-09-22). What this checks: the list's switch
// on the rail at the window's left (`#rail [data-rail="list"]`; the status bar's first button, #sbList, until Graphite
// became the board's look on 2026-12-13 and put it out of sight) and ⌥⌘B take the list and its splitter out of the
// layout — the chat all the room right of the rail — and bring them back with the list's scroll as it was; the switch
// lit and pressed says which. Hidden, nothing on a card runs (a clauding card's ring is no animation at all, so WebKit
// has none to keep on the main thread), and shown again the rings turn in step. ⌥⌘↑↓ still walk the chats; what only
// narrows the list — the magnifier, a filter — shows it (the funnel, #fBtn, is out of sight with #sbList, so it is
// pressed by its click()). Kept across a reload. At the notch the chat's sheet rounds both its top corners.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANIM_RULES } from '../../lib/animcheck.mjs';
import { makeFixture, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

// the list's switch on the rail
const SWITCH = '#rail [data-rail="list"]';

const LOOK = `JSON.stringify((() => {
  const r = el => el.getBoundingClientRect(), b = document.querySelector(${JSON.stringify(SWITCH)});
  return { hidden: document.querySelector('#main').classList.contains('lhide'), list: getComputedStyle(document.querySelector('#sessions')).display,
    splitter: getComputedStyle(document.querySelector('#splitter')).display, chatLeft: Math.round(r(document.querySelector('#chat')).left),
    railRight: Math.round(r(document.querySelector('#rail')).right), chatRight: Math.round(r(document.querySelector('#chat')).right),
    propsLeft: Math.round(getComputedStyle(document.querySelector('#props')).display === 'none' ? innerWidth : r(document.querySelector('#props')).left),
    chatW: Math.round(r(document.querySelector('#chat')).width), pressed: b.getAttribute('aria-pressed'), title: b.title,
    lit: getComputedStyle(b).backgroundColor, pref: window.peix.prefs().listHidden };
})())`;

// pressed as a click on it does, the pointer left where it was (over the switch, its hover would light it)
const press = sel => `document.querySelector(${JSON.stringify(sel)}).click()`;

// the rings and pings of the cards, as the document runs them
const RINGS = `document.getAnimations().filter(a => a.effect?.target?.closest?.('#sessions')).map(a => ({ name: a.animationName, state: a.playState, start: a.startTime }))`;

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-hide', 'hide-repo');

  const sleep = spawn('sleep', ['300'], { stdio: 'ignore' });
  const look = () => ctx.evaluate(LOOK).then(JSON.parse);

  try {
    const now = Date.now();
    const at = ms => new Date(now - ms);

    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Clauding away',
        prompt: 'refactor the parser',
        reply: 'on it',
        at: at(60_000),
        live: { pid: sleep.pid, startedAt: now - 3600_000 },
        lines: id =>
          toolLines({
            id,
            cwd,
            name: 'Bash',
            input: { command: 'npm test', description: 'run the tests' },
            at: at(30_000),
          }),
      },
      ...Array.from({ length: 24 }, (_, index) => ({
        cwd,
        title: `Older chat ${index + 1}`,
        prompt: 'a question',
        reply: 'an answer',
        at: at(600_000 + index * 60_000),
      })),
    ]);

    await ctx.waitFor(
      `document.querySelectorAll('#slist > .card').length === 27 && !!document.querySelector('#slist > .card.working')`,
      { what: 'the chats, one clauding' },
    );

    await ctx.openChat(chats[3].id);
    await ctx.settle();

    // shown: the switch pressed and lit, its words naming the key; the ring turns
    out.shown = await look();

    ctx.assert.deepEqual(
      [out.shown.hidden, out.shown.list, out.shown.pressed, out.shown.pref],
      [false, 'grid', 'true', false],
      'the list shows, and the switch is pressed',
    );

    ctx.assert.match(out.shown.title, /⌥⌘B/, `the switch names its key: ${out.shown.title}`);

    out.where = await ctx
      .evaluate(
        `JSON.stringify((b => ({ shown: b.getBoundingClientRect().width > 0 && getComputedStyle(b).visibility === 'visible', left: Math.round(b.getBoundingClientRect().left), bar: getComputedStyle(document.querySelector('#sbList')).display }))(document.querySelector(${JSON.stringify(SWITCH)})))`,
      )
      .then(JSON.parse);

    ctx.assert.ok(
      out.where.shown && out.where.left < 50 && out.where.bar === 'none',
      `on the rail at the window's left, and none in the status bar: ${JSON.stringify(out.where)}`,
    );

    ctx.assert.ok(
      (await ctx.evaluate(RINGS)).some(animation => animation.name === 'ring' && animation.state === 'running'),
      'the clauding card’s ring runs',
    );

    await ctx.evaluate(`document.querySelector('#slist').scrollTop = 420`);
    out.scroll = await ctx.evaluate(`document.querySelector('#slist').scrollTop`);
    ctx.assert.ok(out.scroll > 300, `the list scrolls: ${out.scroll}`);

    // the switch hides it: the chat takes its room, and nothing on a card runs
    await ctx.evaluate(press(SWITCH));
    await ctx.settle();
    out.hidden = await look();

    ctx.assert.deepEqual(
      [out.hidden.hidden, out.hidden.list, out.hidden.splitter, out.hidden.pressed, out.hidden.pref],
      [true, 'none', 'none', 'false', true],
      'hidden, and the switch is let go',
    );

    ctx.assert.notEqual(out.hidden.lit, out.shown.lit, `the switch lit only while the list shows: ${out.shown.lit}`);

    ctx.assert.deepEqual(
      [out.hidden.chatLeft - out.hidden.railRight, out.hidden.propsLeft - out.hidden.chatRight],
      [8, 8],
      'the chat all the room between the rail and the open chat’s properties, the frame’s 8 px on either side',
    );

    ctx.assert.ok(
      out.hidden.chatW > out.shown.chatW + 360,
      `the chat wider by the list: ${out.shown.chatW} → ${out.hidden.chatW}`,
    );

    ctx.assert.deepEqual(await ctx.evaluate(RINGS), [], 'no animation runs in the hidden list');
    ctx.assert.deepEqual(await ctx.evaluate(ANIM_RULES), [], 'and nothing breaks the compositor’s rules');

    await ctx.shot('hidden');

    // ⌥⌘↓ walks the chats as the list orders them, hidden or not
    await ctx.key('ArrowDown');

    await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(chats[4].id)}`, {
      what: 'the next chat opened',
    });

    // ⌥⌘B brings it back as it was: its scroll, the ring turning in step with the document's clock
    await ctx.key('KeyB');
    await ctx.waitFor(`!document.querySelector('#main').classList.contains('lhide')`, { what: 'the list back' });

    await ctx.waitFor(
      `(r => r.some(a => a.name === 'ring') && r.every(a => a.state === 'running' && a.start === 0))(${RINGS})`,
      { what: 'the ring turning again, phased' },
    );

    out.back = { ...(await look()), scroll: await ctx.evaluate(`document.querySelector('#slist').scrollTop`) };

    ctx.assert.deepEqual(
      [out.back.list, out.back.splitter, out.back.chatW, out.back.pressed],
      ['grid', 'block', out.shown.chatW, 'true'],
      'the list and the chat as they were',
    );

    ctx.assert.ok(
      Math.abs(out.back.scroll - out.scroll) <= 1,
      `the list scrolled where it was: ${out.scroll} → ${out.back.scroll}`,
    );

    // the magnifier needs the list: ⌥⌘F shows it, the box with the keys
    await ctx.key('KeyB');
    await ctx.waitFor(`window.peix.prefs().listHidden`, { what: 'hidden again' });
    await ctx.key('KeyF');

    out.find = await ctx
      .evaluate(
        `JSON.stringify({ hidden: window.peix.prefs().listHidden, focused: document.activeElement?.id || null })`,
      )
      .then(JSON.parse);

    ctx.assert.deepEqual(out.find, { hidden: false, focused: 'q' }, '⌥⌘F shows the list and puts the keys in the box');

    await ctx.evaluate(
      `document.querySelector('#q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`,
    );

    // …and so does a filter picked from the funnel
    await ctx.key('KeyB');
    await ctx.waitFor(`window.peix.prefs().listHidden`, { what: 'hidden once more' });
    await ctx.evaluate(press('#fBtn'));
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the funnel’s menu' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button[data-i]')].find(b => /new replies/i.test(b.textContent)).click()`,
    );

    await ctx.waitFor(`window.peix.prefs().listFilter === 'replied'`, { what: 'the filter on' });
    ctx.assert.equal(await ctx.evaluate(`window.peix.prefs().listHidden`), false, 'a filter shows the list it narrows');
    await ctx.evaluate(press('#fBtn'));
    await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the funnel’s menu again' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button[data-i]')].find(b => /every chat/i.test(b.textContent)).click()`,
    );

    await ctx.waitFor(`window.peix.prefs().listFilter === null`, { what: 'the filter off' });

    // kept across a reload
    await ctx.evaluate(press(SWITCH));
    await ctx.waitFor(`window.peix.prefs().listHidden`, { what: 'hidden by the switch' });
    await ctx.reload();
    await ctx.settle();

    ctx.assert.deepEqual(
      await look().then(seen => [seen.hidden, seen.list, seen.pressed]),
      [true, 'none', 'false'],
      'hidden after a reload',
    );

    await ctx.key('KeyB');
    await ctx.waitFor(`!window.peix.prefs().listHidden`, { what: 'shown again' });

    // at the notch: hidden, the chat's tile rounds both its top corners (beside the rail, as it does beside the list)
    await ctx.key('KeyB');
    await ctx.waitFor(`window.peix.prefs().listHidden`, { what: 'hidden for the notch' });
    const notch = await ctx.evaluate(`(w => ({ top: 32, left: w / 2 - 92.5, right: w / 2 + 92.5 }))(innerWidth)`);

    await ctx.evaluate(`window.peixFill(true, ${JSON.stringify(notch)})`);
    await ctx.waitFor(`document.querySelector('#main').classList.contains('notch')`, { what: 'the fill at the notch' });

    out.corners = await ctx.evaluate(
      `(c => [c.borderTopLeftRadius, c.borderTopRightRadius])(getComputedStyle(document.querySelector('#chat')))`,
    );

    ctx.assert.deepEqual(out.corners, ['10px', '10px'], 'both of the screen’s top corners round on the chat');
    await ctx.settle();
    await ctx.shot('notch');
    await ctx.evaluate(`window.peixFill(false, null)`);
    return out;
  } finally {
    sleep.kill();
  }
}
