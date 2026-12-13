// Graphite beyond its stylesheet (2026-12-12), on the made-up board: the list's bar in the project tab's place and the
// status bar without what the rail has; home as what wants you — every row saying why, a question first and in its
// own words, the rail's Home marked — ; a value in the properties opening its menu, the project's narrowing the list
// to a chip, kept as a view on the rail; a tick's place saying Done · Undo, and Undo bringing the chat back; the
// Display menu pressing the settings' own controls and staying up; a chat's checklist from its transcript in its glyph
// and its properties; and none of it under another theme. After its reviews, the same day: a muted chat is in no
// count; Chats is every chat and shows the list; Undo gives back a chat still running, pulls no one back who went
// elsewhere and has its line when the ticked card stood alone; the glyph is still under reduced motion. A new chat is
// the bar's +, no place on the rail (2026-12-13).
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
    await board({ theme: 'graphite', cards: 'compact', cardsEven: true });

    // the bar and the rail are the ways round
    ctx.assert.equal(await shown('#gbar'), true, 'the list has its bar');
    ctx.assert.equal(await shown('#stitle'), false, 'and no project tab');

    for (const sel of ['#sbList', '#qBtn', '#fBtn']) {
      ctx.assert.equal(await shown(sel), false, `${sel} is the rail’s or the bar’s now`);
    }

    // the rail (2026-12-12, night, later): no Space, a switch in Settings; at its foot the two side columns' switches,
    // one the other's mirror, then the launcher's question mark, the theme and the settings
    const railNames = () =>
      run(
        `[...document.querySelectorAll('#rail > button')].map(button => (button.dataset.tip ?? button.title).split(' ·')[0].split(' —')[0])`,
      );

    ctx.assert.deepEqual(await railNames(), [
      'peixAIrada',
      'Home',
      'Chats',
      'Skills',
      'Find a chat',
      'The chat list',
      'The open chat’s properties',
      'Anything',
      'Theme',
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
        `(home => [home.classList.contains('on'), home.querySelector('.rdot').hidden, home.querySelector('.rdot').classList.contains('ask')])(document.querySelector('#rail [data-place="home"]'))`,
      ),
      [true, false, true],
      'Home is lit and marked, red for the question',
    );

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
    await ctx.openChat(asker);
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

    // the ticked card stood alone (a query's one match): the line all the same
    await run(
      `(box => { box.value = 'Flaky test in the refunds'; box.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#q'))`,
    );

    await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 1`, { what: 'one match' });
    await press('#slist > .card .act[data-act="done"]');
    await ctx.waitFor(`!!document.querySelector('#slist > .gundo')`, { what: 'the line with no neighbour' });
    await press('#slist > .gundo button');
    await ctx.waitFor(`window.peix.session(${JSON.stringify(flaky.id)}).done === false`, { what: 'back once more' });

    await run(
      `(box => { box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#q'))`,
    );

    await ctx.settle();

    // reduced motion: the working glyph is still
    await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

    ctx.assert.equal(
      await run(
        `(row => row ? getComputedStyle(row, '::before').animationName : 'no working chat')(document.querySelector('#slist > .card[data-rank="working"] .trow'))`,
      ),
      'none',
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

    await ctx.openChat(retry.id);

    await ctx.waitFor(`document.querySelectorAll('#props .gplist.plan .gpitem').length === 4`, {
      what: 'the plan in its properties',
    });

    // another theme: none of it
    await board({ theme: 'own' });
    for (const sel of ['#gbar', '#rail', '#props']) ctx.assert.equal(await shown(sel), false, `${sel} is Graphite’s`);
    ctx.assert.equal(await shown('#fBtn'), true, 'the funnel is back');
    ctx.assert.ok((await count('#slist > .gsep.lane')) > 0, 'the lanes as ever');

    ctx.assert.equal(
      await run(`document.querySelector(${JSON.stringify(card)}).classList.contains('plan')`),
      false,
      'nor a plan in a card’s markup',
    );

    return { ok: true, home: rows };
  } finally {
    endBoard();
  }
}
