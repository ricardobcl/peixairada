// ⌘2 splits the chat column in two and ⌘1 / ⌘2 move the keys between the halves (2026-09-22). What this keeps
// honest: a tab lives in exactly one half, both halves can hold a live terminal at the same time, ⌘W on the chat leaves
// the half the keys were not in, and ⌘0 leaves the one they are in (with nothing split it is the chat's size again). Since
// 2026-09-25 a split always puts claude in the left half, whatever the column was showing. Every half has its strip,
// one tab or many, all one height (2026-12-10); ⌥⌘W closes the tab the keys are in; an empty half's strip is the drop,
// and ⋯ for ⊟ ⨯. A tab dragged across
// is pane-tabs.mjs's: a page gives a half the second tab a drag starts from. The strip's family (2026-10-11, the studies'
// Q1/Q5/Q7): its controls 26 px, radius 6; the half's ⊟ ⨯ out beside ⋯ on a click, folded as the pointer leaves; and
// each half a pane of its own — a hairline round each, the project's colour on the half with the keys, a 5 px rule
// between them (the sidebar's; the tiles' 8 px gap and 2 px borders until 2026-11-01).
import { userInfo } from 'node:os';
import { basename } from 'node:path';

export const meta = { server: true, fake: true, fixture: 'auto' };

const LOGIN = basename(userInfo().shell || 'zsh'); // the login shell the server names a tab by (LOGIN_SHELL): never "zsh" here

const halves = ctx => ctx.peix('state().halves').then(keys => keys.map(key => key && key.split(':')[0])); // a zsh's tab is shell:<its id>

const strips = ctx =>
  ctx
    .evaluate(
      `JSON.stringify(['#ptabs', '#ptabsB'].map(id => [...document.querySelectorAll(id + ' .ptab')].map(b => b.dataset.tab.split(':')[0])))`,
    )
    .then(JSON.parse);

// how tall each strip is
const rules = ctx =>
  ctx
    .evaluate(
      `JSON.stringify(['#ptabs', '#ptabsB'].map(id => Math.round(document.querySelector(id).getBoundingClientRect().height)))`,
    )
    .then(JSON.parse);

const shown = ctx =>
  ctx
    .evaluate(
      `JSON.stringify({ termA: !document.querySelector('#term').hidden, termB: !document.querySelector('#termB').hidden, log: !document.querySelector('#log').hidden, logIn: document.querySelector('#log').parentElement.id, empty: !!document.querySelector('.gempty') })`,
    )
    .then(JSON.parse);

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const out = {};

  await ctx.openChat(chat.id);

  // the chat's own claude, in the one half there is
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  ctx.assert.deepEqual(await halves(ctx), ['chat', null], 'one half, on the chat');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#grpB').hidden`), true, 'no second half yet');

  // ⌘2 splits, and the keys land in the right half — which has nothing to show yet, and says so; each half its strip,
  // claude's alone in the left too
  await ctx.cmd('Digit2');
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'the split' });
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, '⌘2 put the keys in the right half');
  ctx.assert.deepEqual(await halves(ctx), ['chat', null], 'the chat stayed on the left');
  ctx.assert.ok((await shown(ctx)).empty, 'the empty half says what would fill it');

  // …as buttons, the kinds its + lists (2026-12-14), and a drag
  out.kinds = await ctx.evaluate(
    `[...document.querySelectorAll('#gbodyB .gempty .gkinds button')].map(b => [b.textContent, b.title.split(' · ')[1]].filter(Boolean).join(' '))`,
  );

  ctx.assert.deepEqual(
    out.kinds,
    [`A ${LOGIN} ⌥⌘⇧T`, 'Changes ⌥⌘D', 'Timeline ⌥⌘J', 'Its files'],
    'the kinds, each with its key',
  );

  ctx.assert.match(await ctx.evaluate(`document.querySelector('#gbodyB .gempty').textContent`), /or drag a tab here$/);
  ctx.assert.deepEqual(await rules(ctx), [38, 38], 'claude alone has its strip, the empty half too');

  ctx.assert.equal(
    await ctx.evaluate(
      `!!document.querySelector('#ptabsB .pdrop') && !!document.querySelector('#ptabsB .pnew') && !!document.querySelector('#ptabsB .gmore')`,
    ),
    true,
    'the empty strip: the drop, its + and its menu',
  );

  await ctx.shot('empty');

  const family = () =>
    ctx
      .evaluate(
        `JSON.stringify((d => ({ h: Math.round(d.getBoundingClientRect().height), r: getComputedStyle(d).borderTopLeftRadius,
    more: Math.round(document.querySelector('#ptabsB .gmore').getBoundingClientRect().height) }))(document.querySelector('#ptabsB .pdrop')))`,
      )
      .then(JSON.parse);

  ctx.assert.deepEqual(await family(), { h: 26, r: '6px', more: 26 }, "the strip's family: 26 px, radius 6");

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#ptabsB .gmore circle').length`),
    0,
    'a glyph of its own, never three dots: ··· is the chat’s menu alone (2026-12-14)',
  );

  // its control opens the pane's menu (2026-12-14; its ⊟ ⨯ unfolded there before): an empty pane's, the pane's rows
  await ctx.evaluate(`document.querySelector('#ptabsB .gmore').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the pane’s menu' });

  ctx.assert.deepEqual(
    await ctx.evaluate(`[...document.querySelectorAll('#ctxm button .cx')].map(el => el.textContent)`),
    ['Fill the column', 'Back to one pane', 'Close this pane'],
    'an empty pane’s menu: the pane’s rows',
  );

  await ctx.evaluate(`document.querySelector('#ctxm').close()`);
  // each half a pane of its own
  await ctx.settle();

  const tiled = await ctx
    .evaluate(
      `JSON.stringify({ borders: ['#grp', '#grpB'].map(id => getComputedStyle(document.querySelector(id)).borderTopWidth), on: ['#grp', '#grpB'].map(id => getComputedStyle(document.querySelector(id)).borderTopColor), keys: ['#ptabs', '#ptabsB'].map(id => getComputedStyle(document.querySelector(id)).boxShadow),
    gap: Math.round(document.querySelector('#gsplit').getBoundingClientRect().width), rule: Math.round(document.querySelector('#ptabs').getBoundingClientRect().height) })`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    [tiled.borders, tiled.gap, tiled.rule],
    [['1px', '1px'], 5, 38],
    `each half a hairline, 5 px between, its strip over each — ${JSON.stringify(tiled)}`,
  );

  ctx.assert.match(tiled.on[0], /\/ 0\.09\)$/, 'each pane’s hairline Graphite’s faint edge (--g-edge)');
  ctx.assert.equal(tiled.on[1], tiled.on[0], 'the pane with the keys too: its mark is its strip’s (2026-12-14)');
  ctx.assert.equal(tiled.keys[0], 'none', 'the other pane’s strip unmarked');

  ctx.assert.match(
    tiled.keys[1],
    /inset 0px 2px 0px 0px$|^(rgb|color|oklch)\(.*\) 0px 2px 0px 0px inset$/,
    'a 2 px edge along the top of the strip with the keys',
  );

  await ctx.shot('tiled');

  // an empty pane's button opens its kind in that pane, the keys in the other: the timeline there; ⌥⌘W closes it
  await ctx.cmd('Digit1');

  await ctx.evaluate(
    `[...document.querySelectorAll('#gbodyB .gkinds button')].find(b => b.textContent === 'Timeline').click()`,
  );

  await ctx.waitFor(`window.peix.state().strips[1]?.[0] === 'timeline'`, { what: 'the timeline in the empty pane' });
  ctx.assert.deepEqual(await halves(ctx), ['chat', 'timeline'], 'in the pane whose button it was');
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'the keys with it');
  ctx.assert.equal((await shown(ctx)).empty, false, 'the pane is no longer empty');
  await ctx.key('KeyW');
  await ctx.waitFor(`window.peix.state().strips[1]?.length === 0`, { what: 'the timeline closed' });

  // ⌥⌘T opens the zsh in the half the keys are in: two live terminals, side by side, each under its strip
  await ctx.key('KeyT');

  await ctx.waitFor(
    `JSON.stringify(window.peix.state().halves.map(k => k && k.split(':')[0])) === '["chat","shell"]'`,
    { what: 'the zsh in the right half' },
  );

  await ctx.waitFor(`window.peix.term(1).ws === 1 && window.peix.term(0).ws === 1`, { what: 'both halves attached' });

  ctx.assert.deepEqual(
    await ctx.peix('state().strips').then(stripKeys => stripKeys.map(keys => keys.map(key => key.split(':')[0]))),
    [['chat'], ['shell']],
    'each half holds its own tab',
  );

  ctx.assert.deepEqual(await strips(ctx), [['chat'], ['shell']], 'one tab each: each strip lists it');
  ctx.assert.deepEqual(await rules(ctx), [38, 38], 'both strips, one height');

  const two = await shown(ctx);

  ctx.assert.deepEqual(
    { termA: two.termA, termB: two.termB, empty: two.empty },
    { termA: true, termB: true, empty: false },
    'a drawer in each half',
  );

  ctx.assert.ok(!two.log, 'the transcript is under the claude drawer, not beside it');

  await ctx.waitFor(`window.peix.screen(1).some(r => /[$%❯]/.test(r))`, { what: 'the zsh prompt in the right half' });

  ctx.assert.ok((await ctx.screen(1)).length, 'ctx.screen(1) reads the right half');

  ctx.assert.equal(
    await ctx.evaluate(
      `document.querySelector('#grpB').classList.contains('on') && !document.querySelector('#grp').classList.contains('on')`,
    ),
    true,
    'the right half is the one marked',
  );

  const edge = id => ctx.evaluate(`getComputedStyle(document.querySelector('${id}')).boxShadow`);

  ctx.assert.notEqual(await edge('#ptabsB'), await edge('#ptabs'), 'and its strip is edged, the other one’s not');

  // its front tab's mark in the chat's colour, the edge's
  out.marks = await ctx.evaluate(
    `['#ptabsB .ptab.on > .ic', '#ptabsB'].map((sel, index) => (cs => (index ? cs.boxShadow : cs.color))(getComputedStyle(document.querySelector(sel))))`,
  );

  ctx.assert.ok(out.marks[1].startsWith(out.marks[0]), `its mark in the edge’s colour: ${out.marks}`);

  await ctx.shot('split');

  // the fit is each half's own: neither terminal runs past its body
  for (const half of [0, 1]) {
    const term = await ctx.peix(`term(${half})`);

    ctx.assert.ok(
      term.screen.w <= term.body.w + 0.5 && term.screen.h <= term.body.h + 0.5,
      `half ${half}: the screen (${term.screen.w}×${term.screen.h}) fits the body (${term.body.w}×${term.body.h})`,
    );
  }

  // the split is the chat's, not the board's: another chat is whole, and coming back finds it still in two
  const other = ctx.fixture.chats[0];

  await ctx.openChat(other.id);
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(other.id)}`, { what: 'the other chat' });
  ctx.assert.equal(await ctx.peix('state().split'), false, 'the other chat is one half');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#grpB').hidden`),
    true,
    'and its right half is not even there',
  );

  await ctx.openChat(chat.id);
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'the split chat still split' });

  await ctx.waitFor(
    `JSON.stringify(window.peix.state().halves.map(k => k && k.split(':')[0])) === '["chat","shell"]'`,
    { what: 'both halves back as they were' },
  );

  await ctx.waitFor(`window.peix.term(1).ws === 1 && window.peix.term(0).ws === 1`, {
    what: 'both halves attached again',
  });

  // ⌘1 goes back to the left half — and neither terminal changes size, the border being as wide lit as not; ⌥⌘→ walks
  // the halves as one row, into the zsh on the right
  const sizes = () =>
    Promise.all([0, 1].map(half => ctx.peix(`term(${half})`).then(term => `${term.cols}×${term.rows}`)));

  const was = await sizes();

  await ctx.cmd('Digit1');
  ctx.assert.equal(await ctx.peix('state().focusG'), 0, '⌘1 put the keys back in the left half');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#grp').classList.contains('on')`),
    true,
    'the left tile marked',
  );

  ctx.assert.deepEqual(await sizes(), was, 'moving the keys resized neither terminal');
  await ctx.key('ArrowRight');
  await ctx.waitFor(`window.peix.state().focusG === 1`, { what: '⌥⌘→ across the divider' });
  ctx.assert.match(await ctx.peix('state().tab'), /^shell:/, 'onto the zsh, which stayed where it was');

  // ⌥⌘W on the chat's tab closes nothing: it has no ×, and says what does
  await ctx.cmd('Digit1');
  await ctx.key('KeyW');

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('.note')?.textContent || ''`),
    /chat’s tab stays/,
    'a note says so',
  );

  ctx.assert.deepEqual(await halves(ctx), ['chat', 'shell'], 'and both halves are as they were');
  await ctx.evaluate(`document.querySelectorAll('.note').forEach(n => n.remove())`);

  // ⌘W on the chat's tab closes the half the keys are in — the left one, claude's — and the zsh is the column, claude a
  // tab beside it (on any other tab ⌘W closes that tab: tab-keys.mjs)
  ctx.assert.equal(await ctx.evaluate(`window.peixKey('KeyW', 'cmd')`), true, "⌘W was the board's to take");
  await ctx.waitFor(`window.peix.state().split === false`, { what: 'the split closed' });
  ctx.assert.deepEqual(await halves(ctx), ['shell', null], 'the half the keys were not in is what stayed');
  ctx.assert.deepEqual(await strips(ctx), [['chat', 'shell'], []], 'one half with two tabs: its strip lists both');

  ctx.assert.equal((await rules(ctx))[0], 38, 'a whole strip');

  // ⌘2 again, from the zsh alone: claude takes the left half back and the zsh goes beside it (2026-09-25), the keys
  // staying on the zsh
  await ctx.cmd('Digit2');

  await ctx.waitFor(
    `JSON.stringify(window.peix.state().halves.map(k => k && k.split(':')[0])) === '["chat","shell"]'`,
    { what: 'the split again, claude on the left' },
  );

  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'the keys stay on the zsh, now in the right half');

  // ⌥⌘W there ends the zsh (2026-09-28) — the
  // keys go back to claude, and a split asked for by hand keeps its half, empty, its strip the drop
  await ctx.key('KeyW');

  await ctx.waitFor(`!window.peix.session().shell || window.peix.session().shell.exited !== null`, {
    what: 'the zsh ended by ⌥⌘W',
  }); // it lingers, exited, for a while

  await ctx.waitFor(`JSON.stringify(window.peix.state().halves.map(k => k && k.split(':')[0])) === '["chat",null]'`, {
    what: 'the right half empty',
  });

  ctx.assert.equal(await ctx.peix('state().split'), true, 'the split asked for by hand stays');
  ctx.assert.equal(await ctx.peix('state().focusG'), 0, 'the keys went back to claude');

  ctx.assert.deepEqual(await rules(ctx), [38, 38], 'both strips still there');

  ctx.assert.ok(
    (await ctx.server.terminals()).every(term => !term.shell || term.exited !== null),
    'the server ended the zsh',
  );

  await ctx.shot('zsh-closed');
  // …and Close this pane, in that strip's menu, closes the pane it sits in: the claude drawer is the whole column
  await ctx.evaluate(`document.querySelector('#ptabsB .gmore').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm').open`, { what: 'the pane’s menu' });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(b => b.textContent === 'Close this pane').click()`,
  );

  await ctx.waitFor(`window.peix.state().split === false`, { what: 'the right half closed' });
  ctx.assert.deepEqual(await halves(ctx), ['chat', null], 'the right ⨯ leaves the chat');

  ctx.assert.equal(
    await ctx.evaluate(`window.peixKey('KeyW', 'cmd')`),
    false,
    "on the chat with one half ⌘W is the window's again",
  );

  const end = await shown(ctx);

  ctx.assert.deepEqual(
    { termA: end.termA, termB: end.termB, logIn: end.logIn },
    { termA: true, termB: false, logIn: 'gbody' },
    'the claude drawer is the whole column again',
  );

  await ctx.shot('closed');

  // ⌘0 is ⌘W the other way round (2026-09-22): the half the keys are in stays, the other one goes
  await ctx.cmd('Digit2');
  await ctx.waitFor(`window.peix.state().split === true`, { what: 'split once more' });
  await ctx.key('KeyT');

  await ctx.waitFor(
    `JSON.stringify(window.peix.state().halves.map(k => k && k.split(':')[0])) === '["chat","shell"]'`,
    { what: 'a new zsh in the right half' },
  );

  const before = await halves(ctx);

  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'the keys in the right half');
  await ctx.cmd('Digit0');
  await ctx.waitFor(`window.peix.state().split === false`, { what: '⌘0 closed the other half' });
  ctx.assert.deepEqual(await halves(ctx), [before[1], null], 'what the keys were in is what the column keeps');

  // …and with one half it is what ⌘0 always was: the chat's size back to normal
  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: '-', metaKey: true, bubbles: true, cancelable: true }))`,
  );

  ctx.assert.ok((await ctx.peix('prefs()')).chatZoom < 1, '⌘− shrinks the chat');
  ctx.assert.equal(await ctx.evaluate(`window.peixKey('Digit0', 'cmd')`), true, '⌘0 is taken with one half too');
  ctx.assert.equal((await ctx.peix('prefs()')).chatZoom, 1, '…and there it is the size going back to normal');

  return { ...out, split: two, after: end };
}
