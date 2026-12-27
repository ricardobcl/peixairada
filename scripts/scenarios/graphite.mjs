// Graphite beyond its stylesheet (2026-12-12), on the made-up board: the list's bar in the project tab's place and the
// status bar without what the rail has; home as what wants you — every row saying why, a question first and in its
// own words, the rail's Home marked — ; a value in the properties opening its menu, the project's narrowing the list
// to a chip, kept as a view on the rail; a tick's place saying Done · Undo, and Undo bringing the chat back; the
// Display menu by the settings' own setters, Settings saying the same and a switch off where it is off there, staying
// up; a chat's checklist from its transcript in its glyph
// and its properties. After its reviews, the same day: a muted chat is in no
// count; Chats is every chat and shows the list, and from Home opens the chat left for it, lit either way; Undo gives back a chat still running, pulls no one back who went
// elsewhere and has its line when the ticked card stood alone; the glyph is still under reduced motion. A new chat is
// the bar's +, no place on the rail (2026-12-13). The state glyphs one set (2026-12-13): a row's, its lane head's and
// the properties' alike, 3:1 on the list in both halves, a new reply's edge, bold title and its lane head's
// count till the chat is opened, a checklist's pie inside the whole ring.
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { chat, endBoard, kit, PAGE } from '../readme/board.mjs';

export { meta } from '../readme/board.mjs';

export default async function (ctx) {
  const { theme, scale, board } = kit(ctx);
  const run = js => ctx.evaluate(js);
  const press = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);

  const shown = sel =>
    run(`(el => !!el && getComputedStyle(el).display !== 'none')(document.querySelector(${JSON.stringify(sel)}))`);

  const count = sel => run(`document.querySelectorAll(${JSON.stringify(sel)}).length`);

  try {
    await scale(1);
    await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE });
    await theme(true);
    await board({ cards: 'compact', cardsEven: true });

    // the bar and the rail are the ways round
    ctx.assert.equal(await shown('#gbar'), true, 'the list has its bar');
    ctx.assert.equal(await count('#stitle'), 0, 'and no project tab');

    for (const sel of ['#sbList', '#qBtn', '#fBtn', '#sbar .seg.conn']) {
      ctx.assert.equal(await count(sel), 0, `${sel} gone: the rail’s or the bar’s`);
    }

    // the rail: at its foot Space's switch (2026-12-14, experimental) over the list's — the properties' is the chat
    // header's (2026-12-14) —, then the launcher's question mark and the settings. The pinned have
    // no place here: the list has their section
    const railNames = () =>
      run(
        `[...document.querySelectorAll('#rail > button:not([hidden])')].map(button => (button.dataset.tip ?? button.title).split(' ·')[0].split(' —')[0])`,
      );

    ctx.assert.deepEqual(await railNames(), [
      'Home', // the fish on top (2026-12-16; About until then)
      'Chats',
      'PRs', // a place while a chat holds an open PR of yours (2026-12-14): the fixture's does
      'Skills',
      'Keeps going',
      'Find',
      'Space',
      'The chat list',
      'Anything',
      'Settings',
    ]);

    ctx.assert.equal(
      await run(`document.querySelector('#rail [data-rail="list"]').getAttribute('aria-pressed')`),
      'true',
      'the list shows',
    );

    await press('#rail [data-rail="list"]');

    await ctx.waitFor(
      `getComputedStyle(document.querySelector('#sessions')).display === 'none' && document.querySelector('#rail [data-rail="list"]').getAttribute('aria-pressed') === 'false'`,
      { what: 'the list hidden by its rail switch' },
    );

    await press('#rail [data-rail="list"]');
    await ctx.waitFor(`getComputedStyle(document.querySelector('#sessions')).display !== 'none'`, { what: 'and back' });

    // Space by its switch: Chats lit, the list's switch off; Chats keeps Space, the list's switch leaves it
    await press('#spaceOn');

    await ctx.waitFor(`document.querySelector('#main').classList.contains('space')`, {
      what: 'Space on, by its switch',
    });

    await ctx.settle();

    ctx.assert.deepEqual(
      await run(
        `[document.querySelector('#rail [data-place="chats"]').classList.contains('on'), document.querySelector('#rail [data-rail="list"]').getAttribute('aria-pressed')]`,
      ),
      [true, 'false'],
    );

    await press('#rail [data-place="chats"]');
    await ctx.settle();
    ctx.assert.equal(await run(`peix.prefs().space`), true, 'Chats keeps Space');
    await press('#rail [data-rail="list"]');

    await ctx.waitFor(
      `!document.querySelector('#main').classList.contains('space') && !document.querySelector('#spaceOn').checked`,
      { what: 'the list back, Space’s switch off' },
    );

    await ctx.settle();

    // home is what wants you (the inbox was a filter of the list for some hours)
    await ctx.key('Digit0');
    await ctx.waitFor(`document.querySelector('#home .hitem')`, { what: 'home' });
    await ctx.settle();

    const rows = await run(
      `[...document.querySelectorAll('#home .hitem:not([data-k="work"], [data-k="watch"])')].map(row => [row.dataset.k, row.querySelector('.hw').textContent])`,
    );

    ctx.assert.ok(rows.length >= 2, `home holds what wants you: ${rows}`);

    ctx.assert.ok(
      rows.every(([kind, why]) => kind && why),
      'every row says why',
    );

    ctx.assert.equal(rows[0][0], 'ask', 'a question leads');
    ctx.assert.match(rows[0][1], /\?/, 'in its own words');

    ctx.assert.equal(
      await run(`document.querySelector('#home .hhead').textContent`),
      `${rows.length} things want you`,
      'the heading counts them',
    );

    ctx.assert.match(
      await run(`document.querySelector('#home .hitem time').textContent`),
      /^\d+[smhd]$/,
      'and since when',
    );

    ctx.assert.equal(await count('#rail [data-rail="inbox"]'), 0, 'the rail has no inbox of its own');

    ctx.assert.deepEqual(
      await run(
        `(home => [home.classList.contains('on'), !!home.querySelector('.rdot'), /^Home — \\d+ wants? you · ⌥⌘0$/.test(home.dataset.tip ?? home.title)])(document.querySelector('#rail [data-place="home"]'))`,
      ),
      [true, false, true],
      'Home is lit and names what wants you, with no dot (2026-12-16: something nearly always does)',
    );

    const lit = () =>
      run(`[...document.querySelectorAll('#rail [data-place].on')].map(button => button.dataset.place).join()`);

    ctx.assert.ok((await run(`window.peix.sea().board.buoys`)) >= 1, 'a buoy on the sea for the question');

    // a muted chat calls no one: off home and out of the mark's count
    const wants = () => run(`document.querySelector('#rail [data-place="home"]').title`);
    const before = await wants();
    const asker = await run(`document.querySelector('#home .hitem[data-k="ask"]').dataset.id`);

    await ctx.openChat(asker);
    await press('#props [data-val="status"]');
    await ctx.waitFor(`document.querySelector('#ctxm[open]')`, { what: 'the status menu' });

    await run(
      `[...document.querySelectorAll('#ctxm button')].find(button => button.textContent.startsWith('Mute')).click()`,
    );

    await ctx.waitFor(`window.peix.session(${JSON.stringify(asker)}).muted === true`, { what: 'the chat muted' });
    await ctx.settle();
    ctx.assert.notEqual(await wants(), before, `the mark counts one fewer: ${before}`);
    await ctx.key('Digit0');
    await ctx.waitFor(`document.querySelector('#home .hhead')`, { what: 'home again' });
    ctx.assert.equal(await count(`#home .hitem[data-id="${asker}"]`), 0, 'and it is off home');

    // Chats, from Home, is back to the chat you left for it
    await press('#rail [data-place="chats"]');

    await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(asker)} && !document.querySelector('#home')`, {
      what: 'the chat left for Home, open again',
    });

    ctx.assert.equal(await count(`#slist > .card.active[data-id="${asker}"]`), 1, 'its card the open one');
    ctx.assert.equal(await lit(), 'chats');
    await ctx.settle();
    await press('#props [data-val="status"]');

    await run(
      `[...document.querySelectorAll('#ctxm button')].find(button => button.textContent.startsWith('Unmute')).click()`,
    );

    await ctx.waitFor(`window.peix.session(${JSON.stringify(asker)}).muted === false`, {
      what: 'the chat heard again',
    });

    // a value's menu, a chip, a view
    await press('#props [data-val="project"]');
    await ctx.waitFor(`document.querySelector('#ctxm[open]')`, { what: 'the project’s menu' });
    await press('#ctxm button');
    await ctx.waitFor(`!!document.querySelector('#gbar .gchip')`, { what: 'the project as a chip' });

    ctx.assert.equal(
      await count('#slist > .card'),
      await run(
        `window.peix.sessions().filter(session => session.project === window.peix.session(window.peix.state().current).project && !session.done).length`,
      ),
      'the list is that project’s',
    );

    await press('#gbar [data-bar="save"]');
    ctx.assert.equal(await count('#rail .rview'), 1, 'a saved view is on the rail');
    ctx.assert.equal(await count('#gbar [data-bar="save"]'), 0, 'and is not offered twice');
    await press('#gbar [data-x="project"]');
    await ctx.waitFor(`!document.querySelector('#gbar .gchip')`, { what: 'the chip gone' });
    await press('#rail .rview');
    await ctx.waitFor(`!!document.querySelector('#gbar .gchip')`, { what: 'the view put on again' });
    ctx.assert.equal(await run(`document.querySelector('#rail .rview').classList.contains('on')`), true);

    // a view pressed with the list hidden shows it; Chats is every chat, the list in sight
    await ctx.key('KeyB');
    await ctx.waitFor(`document.querySelector('#main').classList.contains('lhide')`, { what: 'the list hidden' });
    await press('#rail .rview');

    await ctx.waitFor(`!document.querySelector('#main').classList.contains('lhide')`, {
      what: 'the list back for a view',
    });

    await press('#rail [data-place="chats"]');
    await ctx.waitFor(`!document.querySelector('#gbar .gchip')`, { what: 'no chip under Chats' });
    ctx.assert.equal(await run(`window.peix.prefs().project`), 'all', 'Chats is every project’s');
    ctx.assert.equal(await run(`document.querySelector('#main').classList.contains('lhide')`), false);
    await press('#rail [data-place="chats"]');
    ctx.assert.equal(await run(`document.querySelector('#main').classList.contains('lhide')`), false, 'and no toggle');
    await ctx.settle();

    // a new chat is the list's +, last in its bar, as a new skill is Skills' (2026-12-13)
    ctx.assert.equal(await run(`document.querySelector('#gbar > button:last-child').dataset.bar`), 'new');
    await press('#gbar [data-bar="new"]');

    await ctx.waitFor(
      `document.querySelector('#pick').open && document.querySelector('#pickq').placeholder.startsWith('New chat')`,
      { what: 'the new chat’s picker, from the bar' },
    );

    await run(`document.querySelector('#pick').close()`);

    // Done · Undo: the chat comes back as it was — still running
    const live = await run(
      `window.peix.sessions().find(session => session.alive && !session.done && session.status === 'idle' && !(session.tasks || []).length)?.id`,
    );

    ctx.assert.ok(live, 'the board has an idle chat with a claude');
    await ctx.openChat(live);
    await press('#slist > .card.active .act[data-act="done"]');
    await ctx.waitFor(`!!document.querySelector('#slist > .gundo')`, { what: 'the tick’s line' });
    ctx.assert.equal(await run(`window.peix.session(${JSON.stringify(live)}).done`), true);
    await press('#slist > .gundo button');

    await ctx.waitFor(
      `window.peix.session(${JSON.stringify(live)}).done === false && !document.querySelector('#slist > .gundo')`,
      { what: 'the chat back' },
    );

    ctx.assert.equal(await run(`window.peix.state().current`), live, 'and open again, as it was');
    await ctx.sleep(5000); // past the hold: an ending that was only put off would have come by now

    ctx.assert.equal(
      await run(`window.peix.session(${JSON.stringify(live)}).alive`),
      true,
      'its claude was never ended',
    );

    // gone elsewhere since the tick, Undo brings the chat back but not you
    const flaky = chat('Flaky test in the refunds suite');

    await ctx.openChat(flaky.id);
    await press('#slist > .card.active .act[data-act="done"]');
    await ctx.waitFor(`!!document.querySelector('#slist > .gundo')`, { what: 'the second tick’s line' });
    await ctx.openChat(live);
    await press('#slist > .gundo button');

    await ctx.waitFor(`window.peix.session(${JSON.stringify(flaky.id)}).done === false`, {
      what: 'that chat back too',
    });

    ctx.assert.equal(await run(`window.peix.state().current`), live, 'you stay where you went');

    // the ticked card stood alone (a project's one chat): the line all the same
    const docs = chat('Rewrite the getting-started guide');

    await ctx.key('KeyP');
    await ctx.waitFor(`document.querySelector('#pick')?.open`, { what: 'the project picker' });

    await run(
      `(q => { q.value = 'docs-site'; q.dispatchEvent(new Event('input')); q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })(document.querySelector('#pickq'))`,
    );

    await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 1`, { what: 'one chat in view' });
    await press('#slist > .card .act[data-act="done"]');
    await ctx.waitFor(`!!document.querySelector('#slist > .gundo')`, { what: 'the line with no neighbour' });
    await press('#slist > .gundo button');
    await ctx.waitFor(`window.peix.session(${JSON.stringify(docs.id)}).done === false`, { what: 'back once more' });
    await press('#gbar .gcx[data-x="project"]');
    await ctx.settle();

    // left for Home and ticked since, a chat is not opened again by Chats; unticked, it is
    const ticked = done =>
      ctx.server
        .post(`/api/sessions/${docs.id}/done`, { done })
        .then(() =>
          ctx.waitFor(`window.peix.session(${JSON.stringify(docs.id)}).done === ${done}`, { what: `done: ${done}` }),
        );

    await ctx.openChat(docs.id);
    await ctx.key('Digit0');
    await ctx.waitFor(`document.querySelector('#home .hhead')`, { what: 'home from that chat' });
    await ticked(true);
    await press('#rail [data-place="chats"]');
    ctx.assert.equal(await run(`window.peix.state().current`), null, 'a chat ticked since stays shut');

    // Chats lit all the same, home still in the column; the list hidden, or Home again, lights Home
    ctx.assert.equal(await lit(), 'chats', 'Chats is lit, pressed with no chat open');
    ctx.assert.equal(await count('#home .hhead'), 1, 'and home stays in the column');
    await ctx.key('KeyB');
    await ctx.waitFor(`document.querySelector('#main').classList.contains('lhide')`, { what: 'the list hidden' });
    ctx.assert.equal(await lit(), 'home', 'no list in sight: Home');
    await ctx.key('KeyB');
    await ctx.waitFor(`!document.querySelector('#main').classList.contains('lhide')`, { what: 'the list back' });
    ctx.assert.equal(await lit(), 'chats', 'the list back: Chats');
    await press('#rail [data-place="home"]');
    ctx.assert.equal(await lit(), 'home', 'Home pressed');
    await press('#rail [data-place="chats"]');
    await ctx.key('Digit0');
    ctx.assert.equal(await lit(), 'home', 'and by its key');
    await ticked(false);
    await press('#rail [data-place="chats"]');
    await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(docs.id)}`, { what: 'unticked, it opens' });
    await ctx.openChat(live);
    await ctx.settle();

    // the state glyphs (2026-12-13): one set — a row's, its lane head's and the properties' one mask — each colour
    // 3:1 on the list in both halves; clauding's turns and watching's circles, the heads stand still; a new reply puts a
    // pip on Ready's glyph and bolds the title till the chat is opened
    const crash = chat('Crash on first launch');
    const cache = chat('Cache the search suggestions');
    const opened = await run(`window.peix.state().current`);

    await ctx.server.post(`/api/sessions/${cache.id}/done`, { done: true });
    await ctx.waitFor(`document.querySelector('#slist > .gsep.lane.done')`, { what: 'a done lane' });

    const glyphs = () =>
      run(`JSON.stringify((() => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
        const paint = (...cols) => { cx.clearRect(0, 0, 1, 1); for (const col of cols) { cx.fillStyle = col; cx.fillRect(0, 0, 1, 1); } return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const lin = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, lum = rgb => .2126 * lin(rgb[0]) + .7152 * lin(rgb[1]) + .0722 * lin(rgb[2]);
        const ratio = (one, two) => { const [hi, lo] = [lum(one), lum(two)].sort((a, b) => b - a); return +((hi + .05) / (lo + .05)).toFixed(2); };
        const ground = getComputedStyle(document.querySelector('#slist > .gsep.lane')).backgroundColor;
        return ['asking', 'working', 'watching', 'ready', 'done'].map(rank => {
          const head = getComputedStyle(document.querySelector('#slist > .gsep.lane > i[data-rank="' + rank + '"]'));
          const row = document.querySelector('#slist > .card[data-rank="' + rank + '"]:not(.newreply) .trow');
          const glyph = row && getComputedStyle(row, '::before'), prop = document.querySelector('#props .gpst[data-rank="' + rank + '"]');
          return { rank, row: glyph ? glyph.maskImage === head.maskImage && glyph.backgroundColor === head.backgroundColor : null,
            prop: prop ? getComputedStyle(prop).maskImage === head.maskImage : null, turns: glyph ? glyph.animationName + ' ' + glyph.animationDuration : null,
            still: !document.querySelector('#slist > .gsep.lane > i[data-rank="' + rank + '"]').getAnimations().length,
            contrast: ratio(paint(ground, head.backgroundColor), paint(ground)) };
        });
      })())`).then(JSON.parse);

    for (const dark of [true, false]) {
      await theme(dark);
      await ctx.settle();
      const half = dark ? 'Graphite' : 'Graphite Light';
      const states = await glyphs();

      for (const glyph of states) {
        ctx.assert.notEqual(glyph.row, false, `${half}: a ${glyph.rank} row wears its lane head's glyph`);
        ctx.assert.notEqual(glyph.prop, false, `${half}: and the properties`);
        ctx.assert.equal(glyph.still, true, `${half}: ${glyph.rank}'s lane head stands still`);
        ctx.assert.ok(glyph.contrast >= 3, `${half}: ${glyph.rank}'s glyph at ${glyph.contrast}:1 on the list`);
      }

      const by = Object.fromEntries(states.map(glyph => [glyph.rank, glyph]));

      ctx.assert.deepEqual(
        [by.working.turns, by.watching.turns, by.ready.turns],
        ['ring 1.6s', 'ring 6s', 'none 0s'],
        `${half}: clauding's turns, watching's circles slower, ready's stands`,
      );
    }

    await ctx.server.post(`/api/sessions/${crash.id}/seen`, {});
    await ctx.sleep(1100); // a reply after the look, by the transcript's second

    appendFileSync(
      crash.file,
      `${JSON.stringify({
        type: 'assistant',
        sessionId: crash.id,
        cwd: crash.cwd,
        uuid: randomUUID(),
        timestamp: new Date().toISOString(),
        message: {
          role: 'assistant',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'Moved the read after the unlock.' }],
        },
      })}\n`,
    );

    const freshRow = `#slist > .card[data-id="${crash.id}"]`;

    await ctx.waitFor(`document.querySelector(${JSON.stringify(`${freshRow}.newreply`)})`, { what: 'a new reply' });

    ctx.assert.deepEqual(
      await run(
        `(card => { const edge = getComputedStyle(card, '::after'), probe = document.createElement('i'); probe.style.color = 'var(--unread)'; card.append(probe); const unread = getComputedStyle(probe).color; probe.remove(); return [card.dataset.rank, getComputedStyle(card.querySelector('.trow'), '::before').maskImage.split('url(').length - 1, edge.width, edge.backgroundColor === unread, Math.round(card.getBoundingClientRect().height - parseFloat(edge.height)), getComputedStyle(card.querySelector('.title')).fontWeight, card.querySelector('.top .vh').textContent.startsWith('Ready, a new reply')]; })(document.querySelector(${JSON.stringify(freshRow)}))`,
      ),
      ['ready', 1, '3px', true, 14, '650', true],
      'a new reply: Ready’s glyph as any, the card’s edge a bar of the unread colour top to bottom, the title bold, and said in words',
    );

    // its lane's head counts the new ones, and a click on the count shows them alone, folding nothing
    const [said, fresh] = await run(
      `[document.querySelector('#slist > .gsep.lane[data-lane="ready"] .lnew')?.textContent, document.querySelectorAll('#slist > .card.newreply[data-rank="ready"]').length]`,
    );

    ctx.assert.ok(
      fresh > 0 && said === `${fresh} new`,
      `Ready’s head: how many of its chats hold a new reply (${said})`,
    );

    await press('#slist > .gsep.lane[data-lane="ready"] .lnew');
    await ctx.waitFor(`window.peix.prefs().listFilter === 'replied'`, { what: 'the New replies filter' });
    ctx.assert.equal(await count('#slist > .gsep.lane .lnew'), 0, 'under the filter every card is a new one: no count');
    await press('#gbar .gcx[data-x="filter"]');
    await ctx.waitFor(`window.peix.prefs().listFilter === null`, { what: 'every chat again' });
    ctx.assert.equal(await count('#slist > .gsep.lane.ready.shut'), 0, 'Ready still open');

    await ctx.openChat(crash.id);

    await ctx.waitFor(`!document.querySelector(${JSON.stringify(`${freshRow}.newreply`)})`, {
      what: 'read once opened',
    });

    ctx.assert.equal(
      await run(`getComputedStyle(document.querySelector(${JSON.stringify(freshRow)}), '::after').content`),
      'none',
      'and no edge',
    );

    await ctx.server.post(`/api/sessions/${cache.id}/done`, { done: false });
    await ctx.openChat(opened || live);

    // the open row's title is bold too (2026-12-21)
    ctx.assert.equal(
      await run(`getComputedStyle(document.querySelector(${JSON.stringify(`${freshRow} .title`)})).fontWeight`),
      '510',
      'another chat open, its title as any',
    );

    await theme(true);
    await ctx.settle();

    // reduced motion: the working glyph is still, and the watching one
    await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

    ctx.assert.deepEqual(
      await run(
        `['working', 'watching'].map(rank => (row => row ? getComputedStyle(row, '::before').animationName : 'no ' + rank + ' chat')(document.querySelector('#slist > .card[data-rank="' + rank + '"] .trow')))`,
      ),
      ['none', 'none'],
    );

    await ctx.send('Emulation.setEmulatedMedia', { features: [] });

    // Display
    await press('#gbar [data-bar="display"]');
    await ctx.waitFor(`document.querySelector('#ctxm[open]')`, { what: 'the Display menu' });

    await run(
      `[...document.querySelectorAll('#ctxm button')].find(button => button.textContent === 'One line').click()`,
    );

    await ctx.waitFor(`document.querySelector('#sessions').hasAttribute('data-line')`, { what: 'one line a chat' });
    ctx.assert.equal(await run(`document.querySelector('#ctxm').open`), true, 'the menu stays for the next choice');

    await run(
      `[...document.querySelectorAll('#ctxm button')].find(button => button.textContent === 'Compact').click()`,
    );

    await ctx.waitFor(`!document.querySelector('#sessions').hasAttribute('data-line')`, { what: 'compact again' });
    ctx.assert.equal(await run(`document.activeElement?.textContent`), 'Compact', 'the keys stay on the row pressed');

    // a switch by the setter Settings calls (2026-12-13): the list, the pref and Settings' own checkbox say the same;
    // one that does nothing at this size is off in both, and a part is left out of every card
    const displayRow = text =>
      `[...document.querySelectorAll('#ctxm button')].find(button => button.textContent === ${JSON.stringify(text)})`;

    const evenSaid = () =>
      run(
        `[document.querySelector('#sessions').hasAttribute('data-even'), peix.prefs().cardsEven, document.querySelector('#cardsEven').checked, ${displayRow('Same height')}.getAttribute('aria-checked')]`,
      );

    ctx.assert.deepEqual(await evenSaid(), [true, true, true, 'true'], 'one height, said in both');
    await run(`${displayRow('Same height')}.click()`);
    ctx.assert.deepEqual(await evenSaid(), [false, false, false, 'false'], 'each its own height, said in both');
    ctx.assert.equal(await run(`document.querySelector('#ctxm').open`), true, 'the menu still up');
    await run(`${displayRow('Same height')}.click()`);
    ctx.assert.deepEqual(await evenSaid(), [true, true, true, 'true'], 'and back');

    ctx.assert.deepEqual(
      await run(
        `[peix.prefs().cardsByLane, ${displayRow('Its words on one line')}.disabled, document.querySelector('#cardsSnipOne').disabled]`,
      ),
      [false, true, true],
      'compact keeps no words: their switch off here and in Settings',
    );

    await run(`${displayRow('Unread count')}.click()`);

    ctx.assert.deepEqual(
      await run(
        `[document.querySelector('#sessions').dataset.hide.split(' ').includes('unread'), ${displayRow('Unread count')}.getAttribute('aria-checked')]`,
      ),
      [true, 'false'],
      'a part left out of every card',
    );

    await run(`${displayRow('Unread count')}.click()`);
    await run(`document.querySelector('#ctxm').close()`);

    // a checklist, from the transcript to the glyph and the properties
    const retry = chat('Retry declined payments');

    appendFileSync(
      retry.file,
      `${JSON.stringify({
        type: 'assistant',
        sessionId: retry.id,
        cwd: retry.cwd,
        uuid: randomUUID(),
        timestamp: new Date().toISOString(),
        message: {
          role: 'assistant',
          stop_reason: 'tool_use',
          content: [
            {
              type: 'tool_use',
              id: 'todo1',
              name: 'TodoWrite',
              input: {
                todos: [
                  { content: 'Reproduce the decline', status: 'completed' },
                  { content: 'Add the backoff', status: 'in_progress' },
                  { content: 'Cover it with tests', status: 'pending' },
                  { content: 'Update the copy', status: 'pending' },
                ],
              },
            },
          ],
        },
      })}\n`,
    );

    const card = `#slist > .card[data-id="${retry.id}"]`;

    await ctx.waitFor(`document.querySelector(${JSON.stringify(card)})?.classList.contains('plan')`, {
      what: 'the plan on its card',
    });

    ctx.assert.equal(
      await run(`document.querySelector(${JSON.stringify(card)}).style.getPropertyValue('--gp')`),
      '25%',
    );

    ctx.assert.deepEqual(
      await run(
        `(glyph => [glyph.backgroundImage.includes('conic-gradient'), glyph.maskImage.startsWith('url(') && glyph.maskImage.includes('radial-gradient('), glyph.animationName])(getComputedStyle(document.querySelector(${JSON.stringify(`${card} .trow`)}), '::before'))`,
      ),
      [true, true, 'none'],
      'its glyph: the ring whole, the pie its share, still',
    );

    await ctx.openChat(retry.id);

    await ctx.waitFor(`document.querySelectorAll('#props .gplist.plan .gpitem').length === 4`, {
      what: 'the plan in its properties',
    });

    ctx.assert.equal(
      await run(`document.querySelector(${JSON.stringify(card)}).classList.contains('plan')`),
      true,
      'a plan in a card’s markup',
    );

    return { ok: true, home: rows };
  } finally {
    endBoard();
  }
}
