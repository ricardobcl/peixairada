// A project in view is unmistakable, and easy to leave (2026-11-04, round XXV). Since 2026-12-13 (Graphite's look) the
// project in view is a chip in the list's bar (#gbar), where the list's own tab (#stitle, the cue) was. What this checks:
// no chip on ALL; on a project the chip says its name, its square, the bar how many, and its × lets go; with a chat pinned
// each chip's name is still whole at the list's own width, and Save view there whole or not at all, in the menu always; the bar holds its
// row on ALL too, so nothing slides; a chat from elsewhere lets it go; narrow, a long name is cut and the × stays whole;
// no ground takes its colour; the toolbar's project in ink with the funnel while on, a named project's too; the list ends
// on what is hidden; ⌥⌘P ⌥⌘P lets go and comes back, a card's menu too, and a card double-clicked; under the housing the
// bar keeps below its strip; a reload keeps it, a draw before the snapshot too. What the cue alone did went with it: how many of how many, a question elsewhere counted on
// its way out, its level with the toolbar and the cards' edges, its flight and its wave, and Show all handing the keys
// to the list.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { cards: 'medium', cardsSnipOne: true, lanesShut: [] } };

export default async function (ctx) {
  const out = {};
  const now = Date.now();
  const root = realpathSync(tmpDir('peix-filter-'));
  const sleeper = spawn('sleep', ['300'], { stdio: 'ignore' });

  const LONG = 'a-very-long-project-name-that-goes-on-and-on-and-on';

  // the bar's project chip, null on ALL: its name, its square, the bar's count, and where the chip, its × and the bar are
  const cue = () =>
    ctx.evaluate(`(() => { const t = document.querySelector('#gbar .gct[data-bar="project"]'); if (!t) return null;
    const box = e => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height, w: b.width }; };
    const bar = document.querySelector('#gbar');
    return { name: t.textContent, square: !!t.querySelector('.gppj'), count: document.querySelector('#gbar .gbn').textContent, box: box(bar), chip: box(t.closest('.gchip')), wholeName: (n => n.scrollWidth <= n.clientWidth)(t.querySelector('.gcn') || t), sx: box(document.querySelector('#gbar .gcx[data-x="project"]')), fits: bar.scrollWidth <= bar.clientWidth };
  })()`);

  const barBox = () =>
    ctx.evaluate(
      `(b => ({ t: b.top, b: b.bottom, l: b.left, r: b.right }))(document.querySelector('#gbar').getBoundingClientRect())`,
    );

  const pick = async name => {
    await ctx.key('KeyP');
    await ctx.sleep(150);

    await ctx.evaluate(
      `(() => { const q = document.querySelector('#pickq'); q.value = ${JSON.stringify(name)}; q.dispatchEvent(new Event('input')); q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`,
    );

    await ctx.settle();
  };

  const project = () => ctx.evaluate(`window.peix.prefs().project.split('/').pop()`);

  const prio = ids =>
    ctx.server.api('api/priority', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    });

  const showAll = async () => {
    await ctx.evaluate(`document.querySelector('#gbar .gcx[data-x="project"]').click()`);
    await ctx.settle();
  };

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd: join(root, 'shop'),
        title: 'First in the shop',
        prompt: 'hi',
        reply: 'Hello.',
        at: new Date(now - 60_000),
      },
      {
        cwd: join(root, 'shop'),
        title: 'Second in the shop',
        prompt: 'hi',
        reply: 'Hello.',
        at: new Date(now - 120_000),
      },
      {
        cwd: join(root, 'other'),
        title: 'Asking elsewhere',
        prompt: 'go',
        reply: 'one question',
        at: new Date(now - 180_000),
        live: {
          pid: sleeper.pid,
          startedAt: now - 3600_000,
          status: 'waiting',
          waitingFor: 'input needed',
          statusAt: now - 180_000,
        },
      },
      { cwd: join(root, LONG), title: 'Far along', prompt: 'hi', reply: 'Hello.', at: new Date(now - 240_000) },
    ]);

    const [first, , asker] = chats;

    await ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ projects: { shop: { color: '#3b7ddd' }, other: { color: '#2e9e6a' } } }),
    });

    await ctx.waitFor(
      `document.querySelector('#slist > .card[data-id="${asker.id}"].asking') && document.querySelector('#slist > .card[data-id="${first.id}"]')`,
      { what: 'the rows' },
    );

    await ctx.openChat(first.id);
    await ctx.settle();

    // nothing on ALL
    ctx.assert.equal(await cue(), null, 'ALL has no chip');
    const allBar = await barBox();
    const notDone = await ctx.evaluate(`window.peix.sessions().filter(s => !s.done).length`);

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#gbar .gbn').textContent`),
      String(notDone),
      'the bar counts every chat not done',
    );

    // the bar's chip: its name whole and its square, the bar counting the project's chats, a × to let go
    await pick('shop');
    const reading = (out.cue = await cue());

    ctx.assert.deepEqual(
      [reading.name, reading.square, reading.count],
      ['shop', true, '2'],
      `its name and square, and how many: ${JSON.stringify(reading)}`,
    );

    ctx.assert.equal(reading.wholeName, true, `a short name whole at the list's own width: ${JSON.stringify(reading)}`);

    ctx.assert.ok(
      reading.chip.t >= reading.box.t && reading.chip.b <= reading.box.b && reading.sx.r <= reading.box.r,
      `the chip and its × in the bar: ${JSON.stringify(reading)}`,
    );

    ctx.assert.ok(reading.sx.h >= 24 && reading.sx.w >= 22, `the × a target: ${reading.sx.w} × ${reading.sx.h}`);

    // the bar is there on ALL too, so a project in view moves nothing
    ctx.assert.deepEqual(reading.box, { ...allBar, h: reading.box.h, w: reading.box.w }, 'the bar where it was');

    ctx.assert.equal(
      await ctx.evaluate(`!!document.querySelector('#slist > .gsep.lane[data-away]')`),
      false,
      'no line over the lanes',
    );

    await ctx.shot('project-filter-light');
    await showAll();

    // a pinned chat's button beside it takes no name's room: the project's, then a filter's
    await prio([first.id]);
    await ctx.waitFor(`document.querySelector('#gbar .gpin')`, { what: 'the pin on the bar' });

    const bar = () =>
      ctx.evaluate(`(() => {
        const name = document.querySelector('#gbar .gchip .gcn');
        const save = document.querySelector('#gbar [data-bar="save"]');
        const button = save.getBoundingClientRect();
        const box = save.parentElement.getBoundingClientRect();
        return { name: name.textContent, whole: name.scrollWidth <= name.clientWidth, pin: !!document.querySelector('#gbar .gpin'),
          save: button.top >= box.bottom ? 'out' : save.scrollWidth <= save.clientWidth && button.right <= box.right + 0.5 ? 'whole' : 'cut' };
      })()`);

    await pick('shop');
    out.pinned = await bar();
    ctx.assert.ok(out.pinned.pin && out.pinned.whole && out.pinned.save !== 'cut', JSON.stringify(out.pinned));
    await ctx.shot('project-filter-pinned');
    await showAll();
    await ctx.evaluate(`document.querySelector('#gbar [data-bar="add"]').click()`);
    await ctx.settle();

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.startsWith('New replies')).click()`,
    );

    await ctx.settle();
    out.pinnedReplies = await bar();

    ctx.assert.ok(
      out.pinnedReplies.pin && out.pinnedReplies.whole && out.pinnedReplies.save !== 'cut',
      JSON.stringify(out.pinnedReplies),
    );

    await ctx.shot('project-filter-pinned-replies');
    await ctx.evaluate(`document.querySelector('#gbar .gchip .gct').click()`);
    await ctx.settle();

    ctx.assert.ok(
      await ctx.evaluate(
        `[...document.querySelectorAll('#ctxm button')].some(row => row.textContent.startsWith('Save view'))`,
      ),
      'the menu saves it too',
    );

    await ctx.evaluate(`document.querySelector('#ctxm').close()`);
    await ctx.evaluate(`document.querySelector('#gbar .gcx').click()`);
    await prio([]);
    await ctx.waitFor(`!document.querySelector('#gbar .gpin')`, { what: 'the pin gone' });
    ctx.assert.equal(await cue(), null, 'its ×: no chip again');
    const n0 = (await ctx.peix('motion()')).length;

    // …the card on top stays where it was (the cue's row pushed it down by its height)
    await pick('other');
    out.slide = (await ctx.peix('motion()')).slice(n0).find(move => move.id === asker.id && move.kind === 'flip');
    ctx.assert.ok(!out.slide || out.slide.dy === 0, `the card on top does not slide: ${JSON.stringify(out.slide)}`);
    await showAll();

    // a chat from another project lets the filter go: it never takes a value you did not give it, and ⌥⌘P ⌥⌘P brings it back
    await pick('shop');
    await ctx.openChat(asker.id);
    await ctx.settle();

    ctx.assert.equal(
      await project(),
      'all',
      'opening a chat elsewhere lets go to ALL, the filter not moving to its folder',
    );

    ctx.assert.equal(await cue(), null, 'and the chip leaves');

    ctx.assert.equal(
      await ctx.evaluate(`window.peix.prefs().lastProject.split('/').pop()`),
      'shop',
      'the project last in view is kept',
    );

    // narrow: a long name is cut, the × whole in the bar
    await ctx.evaluate(`document.querySelector('#sessions').style.width = '300px'`);
    await pick(LONG);
    const narrow = (out.narrow = await cue());

    ctx.assert.equal(narrow.wholeName, false, 'a long name is cut');

    ctx.assert.ok(
      narrow.fits && narrow.sx.w >= 22 && narrow.sx.r <= narrow.box.r + 0.5,
      `its × whole: ${JSON.stringify(narrow)}`,
    );

    await showAll();
    await ctx.evaluate(`document.querySelector('#sessions').style.width = '417px'`);

    // no ground moves for a project in view: the list stays the frame, its cards raised from it, the status bar and the chat as they were
    const grounds = () =>
      ctx.evaluate(
        `({ list: getComputedStyle(document.querySelector('#sessions')).backgroundColor, bar: getComputedStyle(document.querySelector('#sbar')).backgroundColor, chat: getComputedStyle(document.querySelector('#chat')).backgroundColor, card: getComputedStyle(document.querySelector('#slist > .card:not(.active)') || document.body).backgroundColor })`,
      );

    const plain = (out.plain = await grounds());

    ctx.assert.equal(plain.list, plain.bar, 'on ALL the list is the frame');
    await pick('shop');
    ctx.assert.deepEqual((out.scoped = await grounds()), plain, 'a project in view takes no colour on any ground');
    await showAll();

    // the toolbar's project says it: the funnel under the pointer, kept while on, and the name in ink, not the muted grey
    // (Graphite's: no ground at rest or on; solid, its words white, before); a click lets go; another project in view says
    // nothing there, and a click narrows to its own; a named project holding the chat is on too
    const tb = () =>
      ctx.evaluate(
        `(r => { const st = getComputedStyle(r), f = getComputedStyle(r.querySelector('.fun')); return { on: r.classList.contains('on'), ink: st.color, ground: st.backgroundColor, fun: f.opacity, line: st.textDecorationLine }; })(document.querySelector('#shead .repo'))`,
      );

    await ctx.openChat(first.id);
    await ctx.settle();
    const off = (out.tabOff = await tb());

    ctx.assert.deepEqual([off.on, off.fun], [false, '0'], 'off: no funnel at rest');
    await ctx.evaluate(`document.querySelector('#shead .repo').click()`);
    await ctx.settle();
    const on = (out.tabOn = await tb());

    const ink = await ctx.evaluate(`getComputedStyle(document.querySelector('#shead h2')).color`);

    ctx.assert.deepEqual(
      [on.on, on.fun, on.line, off.ink !== ink, on.ink],
      [true, '1', 'none', true, ink],
      `on: the funnel kept, no underline, its words from grey to ink: ${JSON.stringify({ off, on, ink })}`,
    );

    ctx.assert.equal(await project(), 'shop', 'the click narrowed to it');
    await ctx.evaluate(`document.querySelector('#shead .repo').click()`);
    await ctx.settle();
    ctx.assert.equal(await project(), 'all', 'and again lets go');
    await pick('other');
    ctx.assert.equal((await tb()).on, false, 'another project in view: nothing here');
    await ctx.evaluate(`document.querySelector('#shead .repo').click()`);
    await ctx.settle();
    ctx.assert.equal(await project(), 'shop', "a click narrows to the chat's own");
    await showAll();

    await ctx.server.api('api/projects', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'web set', cwds: [join(root, 'shop'), join(root, 'other')] }),
    });

    await ctx.waitFor(`(() => true)()`, { what: 'the set' });
    await ctx.sleep(300);
    await pick('web set');
    ctx.assert.equal((await tb()).on, true, 'a named project holding the chat is on');
    await ctx.evaluate(`document.querySelector('#shead .repo').click()`);
    await ctx.settle();
    ctx.assert.equal(await project(), 'all', 'and a click lets go of it');

    // the list's end says what is hidden, a square a project, and a click lets go; not on ALL, nor under a query
    await pick('shop');

    const others = () =>
      ctx.evaluate(
        `(e => e && { text: e.querySelector('.ln').textContent, squares: e.querySelectorAll('.sqs i').length, last: e === document.querySelector('#slist').lastElementChild })(document.querySelector('#slist > .gsep.others'))`,
      );

    const rest = notDone - 2;

    const kinds = await ctx.evaluate(
      `new Set(window.peix.sessions().filter(s => !s.done && !s.cwd?.endsWith('/shop')).map(s => s.project)).size`,
    );

    ctx.assert.deepEqual(
      (out.others = await others()),
      { text: `${rest} more in other projects`, squares: kinds, last: true },
      'the list ends on what is hidden',
    );

    await ctx.evaluate(`document.querySelector('#slist > .gsep.others').click()`);
    await ctx.settle();
    ctx.assert.equal(await project(), 'all', 'a click is Show all');
    ctx.assert.equal(await others(), null, 'ALL hides nothing');

    // ⌥⌘P ⌥⌘P: on a project, ALL; on ALL, back to it; ⌥⌘P ⏎ still lands on ALL, and nothing to go back to is nothing
    await pick('shop');
    await ctx.key('KeyP');
    await ctx.sleep(120);
    await ctx.key('KeyP');
    await ctx.settle();

    ctx.assert.deepEqual(
      [await project(), await ctx.evaluate(`document.querySelector('#pick').open`)],
      ['all', false],
      'twice on a project: ALL, the picker gone',
    );

    await ctx.key('KeyP');
    await ctx.sleep(120);
    await ctx.key('KeyP');
    await ctx.settle();

    ctx.assert.deepEqual(
      [await project(), await ctx.evaluate(`document.querySelector('#pick').open`)],
      ['shop', false],
      'twice on ALL: back to it',
    );

    await ctx.key('KeyP');
    await ctx.sleep(120);

    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`,
    );

    await ctx.settle();
    ctx.assert.equal(await project(), 'all', '⌥⌘P ⏎ lands on ALL, whatever it was');

    // a card's menu narrows to its project, and lets go
    const right = id =>
      ctx.evaluate(
        `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(document.querySelector('#slist > .card[data-id="${id}"]'))`,
      );

    const menuRow = label =>
      ctx.evaluate(
        `(b => b ? (b.click(), 'pressed') : 'none')([...document.querySelectorAll('#ctxm button')].find(b => b.textContent.startsWith(${JSON.stringify(label)})))`,
      );

    await right(first.id);
    ctx.assert.notEqual(await menuRow('Only shop'), 'none', 'the row names the project');
    await ctx.settle();
    ctx.assert.equal(await project(), 'shop', 'it narrows to it');
    await right(first.id);
    ctx.assert.notEqual(await menuRow('Every project'), 'none', 'on a project the row lets go');
    await ctx.settle();
    ctx.assert.equal(await project(), 'all', 'it lets go');

    // a card double-clicked by the browser's own input narrows to its project and, again, lets go (2026-11-28)
    const twice = async id => {
      const at = await ctx.evaluate(
        `(r => ({ x: Math.round(r.left + Math.min(12, r.width / 2)), y: Math.round(r.top + r.height / 2) }))(document.querySelector('#slist > .card[data-id="${id}"] .title').getBoundingClientRect())`,
      );

      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });

      for (const clickCount of [1, 2]) {
        for (const type of ['mousePressed', 'mouseReleased']) {
          await ctx.send('Input.dispatchMouseEvent', {
            type,
            x: at.x,
            y: at.y,
            button: 'left',
            buttons: type === 'mousePressed' ? 1 : 0,
            clickCount,
          });
        }
      }

      await ctx.settle();
    };

    await twice(first.id);

    ctx.assert.deepEqual(
      [await project(), await ctx.evaluate(`window.peix.state().current`)],
      ['shop', first.id],
      'a double-click narrows to its project, the chat open',
    );

    ctx.assert.equal(
      await ctx.evaluate(`!!document.querySelector('#slist > .card[data-id="${first.id}"]')`),
      true,
      'its card stays in view',
    );

    await twice(first.id);
    ctx.assert.equal(await project(), 'all', 'again, every project');

    // at the notch: the housing over the list, the bar under its strip
    await pick('shop');
    await ctx.openChat(first.id);
    await ctx.evaluate(`window.peixFill(true, { top: 32, left: 100, right: 300 })`);
    await ctx.settle();
    await ctx.sleep(200);
    const nl = (out.notch = await cue());

    ctx.assert.ok(nl.box.t >= 32, `under the housing, under its strip: ${JSON.stringify(nl)}`);
    await ctx.evaluate(`window.peixFill(false, null)`);
    await ctx.settle();

    // a reload keeps it, though the window is shown before the board has heard its chats (2026-12-14): the draw that
    // visibilitychange makes then, as WebKit sends it at the app's launch, has no project and let the one in view go
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `addEventListener('DOMContentLoaded', () => document.dispatchEvent(new Event('visibilitychange')))`,
    });

    await ctx.reload();
    await ctx.waitFor(`window.peix.state().snapshots > 0`, { what: 'the snapshot' });
    await ctx.settle();
    ctx.assert.deepEqual([await project(), (await cue())?.name], ['shop', 'shop'], 'shop in view after the reload');
    return out;
  } finally {
    sleeper.kill();
  }
}
