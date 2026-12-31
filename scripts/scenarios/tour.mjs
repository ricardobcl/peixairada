// The tour (2026-10-14): the board's main parts one at a time, a hole in a dim veil round each and a card beside it.
// Checked: it comes up once on its own, when the first run's question is answered (Skip here), modal — the ⌥⌘ keys
// swallowed under it; the hello is centred with the hole shut; → walks every step, each card on screen and clear of
// its part, the hole round the part (the list, a card, the search, the home column, the status bar); ← steps back;
// esc leaves it, taken, and a note says where it waits; a reload does not bring it back; it starts again from the
// launcher's menu, the settings' head, home's keys line, the ? sheet and the About box. The steps without a part of
// their own — a new chat, its tabs and panes — carry a picture; with a chat open the chat step is its body and its
// resume bar, its tabs and panes the header's ＋ and layout (split, the keys' pane's strip and the layout), its PRs and its
// move at the header's chips and tag (a PR of the fake gh's at your move from the start); none open, at a card's. Done
// ends it without a note; under reduced motion nothing glides. (With the status bar off its step was left out and the
// search found at the list's foot, until the bar was always there, 2026-10-14.)
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

// acme/repo-a#12 by ana: I asked for changes an hour ago, she commented since — my move. #13 nobody here touched.
const gh = join(tmpDir('peix-gh-'), 'prs.json');
const ago = min => new Date(Date.now() - min * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');

const user = login => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="#8250df"/></svg>',
  )}`,
});

writeFileSync(
  gh,
  JSON.stringify({
    'acme/repo-a#12': {
      state: 'OPEN',
      title: 'Base of the follow-up',
      createdAt: ago(300),
      headRefOid: 'A',
      author: user('ana'),
      viewerLatestReview: { submittedAt: ago(60), commit: { oid: 'A' } },
      reviewRequests: { nodes: [] },
      reviews: { nodes: [{ author: user('me'), state: 'CHANGES_REQUESTED', submittedAt: ago(60) }] },
      comments: { nodes: [{ author: user('ana'), createdAt: ago(10) }] },
      pushes: { nodes: [] },
      asks: { nodes: [] },
    },
    'acme/repo-a#13': { state: 'OPEN', title: 'The follow-up', author: user('ana') },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  env: { ORG_DIR: '', ORG: '', FAKEGH_PRS: gh, FAKEGH_VIEWER: 'me' },
  prefs: { toured: false },
};

const STEPS = [
  'hello',
  'list',
  'card',
  'rail',
  'find',
  'new',
  'chat',
  'panes',
  'prs',
  'move',
  'timeline',
  'subagents',
  'prsplace', // the PRs place (2026-12-14), on the rail always
  'skills',
  'loops',
  'bar',
  'keys',
  'bye',
];

export default async function (ctx) {
  const out = {};
  const tour = () => ctx.evaluate('window.peix.tour()');

  // the card, the hole and the part as drawn, once the glide has landed
  const geom = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
    const q = s => document.querySelector(s), box = el => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; };
    const t = window.peix.tour(), parts = t.parts.map(p => box(q(p)));   // the part: its elements' boxes, as one
    const part = parts.length ? parts.reduce((a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) })) : null;
    if (part) Object.assign(part, { w: part.r - part.l, h: part.b - part.t });
    return { step: t.step, parts: t.parts, card: box(q('#tour .tcard')), hole: box(q('#tour .thole')), shut: q('#tour .thole').classList.contains('none'), part,
      title: q('#tourTitle').textContent, pic: q('#tourPic').innerHTML, num: q('#tourNum').textContent, next: q('#tourNext').textContent, back: !q('#tourBack').hidden, skip: !q('#tourSkip').hidden,
      focus: document.activeElement?.id, W: innerWidth, H: innerHeight };
  })())`,
      )
      .then(JSON.parse);

  const arrow = async key => {
    const keyCode = { ArrowRight: 39, ArrowLeft: 37, Escape: 27 }[key];

    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: keyCode });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: keyCode });
  };

  const overlap = (boxA, boxB) => boxA.l < boxB.r && boxB.l < boxA.r && boxA.t < boxB.b && boxB.t < boxA.b;

  /** Every step from here to the last: on screen, beside its part (or inside it, at its foot, with no room round it). */
  async function walk(label) {
    const seen = [];

    for (;;) {
      await ctx.settle();
      const view = await geom();

      seen.push(view);
      await ctx.shot(`${label}-${view.step}`);

      ctx.assert.ok(
        view.card.l >= 0 && view.card.t >= 0 && view.card.r <= view.W && view.card.b <= view.H,
        `${label} ${view.step}: the card on screen ${JSON.stringify(view.card)}`,
      );

      ctx.assert.equal(view.focus, 'tourNext', `${label} ${view.step}: the keys on Next`);

      if (view.part) {
        ctx.assert.ok(!view.shut, `${label} ${view.step}: the hole open round its part`);

        const PAD = 6;
        const inV = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

        for (const [side, want] of /** @type {[string, number][]} */ ([
          ['l', inV(view.part.l - PAD, 2, view.W)],
          ['t', inV(view.part.t - PAD, 2, view.H)],
          ['r', inV(view.part.r + PAD, 0, view.W - 2)],
          ['b', inV(view.part.b + PAD, 0, view.H - 2)],
        ])) {
          ctx.assert.ok(
            Math.abs(view.hole[side] - want) <= 1,
            `${label} ${view.step}: the hole's ${side} ${view.hole[side]} round the part (${want})`,
          );
        }

        const inside =
          view.card.l >= view.hole.l &&
          view.card.r <= view.hole.r &&
          view.card.t >= view.hole.t &&
          view.card.b <= view.hole.b;

        ctx.assert.ok(
          !overlap(view.card, view.hole) || inside,
          `${label} ${view.step}: the card clear of its part, or inside it — card ${JSON.stringify(view.card)} hole ${JSON.stringify(view.hole)}`,
        );
      } else {
        ctx.assert.ok(view.shut, `${label} ${view.step}: no part, the hole shut`);

        ctx.assert.ok(
          Math.abs((view.card.l + view.card.r) / 2 - view.W / 2) <= 1 &&
            Math.abs((view.card.t + view.card.b) / 2 - view.H / 2) <= 1,
          `${label} ${view.step}: no part, the card centred ${JSON.stringify(view.card)}`,
        );
      }

      // the places it names are the rail's own (2026-12-31: it said Loops, and the button Keeps going)
      if (view.step === 'rail') {
        const unknown = await ctx.evaluate(
          `(tips => [...document.querySelectorAll('#tour p b')].map(b => b.textContent).filter(name => !tips.some(tip => tip.startsWith(name))))([...document.querySelectorAll('#rail button')].map(b => b.getAttribute('aria-label') || ''))`,
        );

        ctx.assert.deepEqual(unknown, [], `${label}: every place it names is on the rail, by that name`);
      }

      if (view.next === 'Done') break;
      await arrow('ArrowRight');

      await ctx.waitFor(`window.peix.tour().step !== ${JSON.stringify(view.step)}`, {
        what: `${label}: the step after ${view.step}`,
      });
    }

    return seen;
  }

  // ---- once, on its own, when the first run's question is answered ----
  await ctx.waitFor(`document.querySelector('#welcome').open`, { what: 'the first run’s question' });

  await ctx.waitFor(`!!document.querySelector('#slist > .card .prmove')`, {
    what: 'the PR at my move, on its card',
    timeout: 20_000,
  });

  ctx.assert.equal((await tour()).open, false, 'not over the question');
  await ctx.evaluate(`document.querySelector('#wskip').click()`);
  await ctx.waitFor(`window.peix.tour().open`, { what: 'the tour, once the question was answered' });
  await ctx.settle();
  out.hello = await geom();
  await ctx.shot('hello');

  ctx.assert.ok(
    await ctx.evaluate(`document.querySelector('#tour').matches(':modal') && !document.querySelector('#welcome').open`),
    'modal, and the question gone',
  );

  ctx.assert.deepEqual(
    [out.hello.step, out.hello.next, out.hello.back, out.hello.skip, out.hello.num],
    ['hello', 'Show me round', false, true, `1 of ${STEPS.length}`],
    'the hello: Show me round or Skip, nothing before it',
  );

  ctx.assert.deepEqual((await tour()).steps, STEPS, 'its steps with no chat open');
  await ctx.key('KeyN');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#pick').open`), false, '⌥⌘N swallowed under it');

  // ---- → to the end, ← back ----
  out.first = await walk('first');
  const by = id => out.first.find(view => view.step === id);

  const railRight = await ctx.evaluate(`Math.round(document.querySelector('#rail').getBoundingClientRect().right)`);

  ctx.assert.ok(
    by('list').part && by('list').part.l <= railRight + 20 && by('list').card.l >= by('list').hole.r,
    'the list, at the window’s left past the rail, the card to its right',
  );

  ctx.assert.ok(by('rail').part && by('rail').card.l >= by('rail').hole.r, 'the rail, the card to its right');

  ctx.assert.ok(by('card').part && by('card').card.l >= by('card').hole.r, 'a card, the card to its right');

  ctx.assert.ok(by('find').part && by('find').card.t >= by('find').hole.b, 'the list’s bar, the card under it');

  ctx.assert.ok(
    by('chat').part && by('chat').card.r <= by('chat').hole.l,
    'the home column, the card over the list beside it',
  );

  ctx.assert.ok(
    by('bar').part && by('bar').part.w >= by('bar').W - 40 && by('bar').card.b <= by('bar').hole.t,
    'the status bar, the card above it',
  );

  ctx.assert.ok(
    by('new').shut && by('new').pic.includes('＋ new chat in a new worktree'),
    'a new chat: no part, a picker drawn small',
  );

  ctx.assert.ok(
    by('panes').shut &&
      (by('panes').pic.match(/<kbd>(?:⌥⌘[CTGE]|⇧⌘C)<\/kbd>/g) || []).length === 5 &&
      by('panes').pic.includes('<kbd>⇧⌘⏎</kbd>'),
    'no chat open: the keys to its tabs and its panes, as rows',
  );

  ctx.assert.ok(
    by('prs').parts[0]?.endsWith(' .tmx') && by('prs').card.l >= by('prs').hole.r && by('prs').pic.includes('tchip'),
    `a card's PR matrix, the card to its right ${JSON.stringify(by('prs').parts)}`,
  );

  ctx.assert.ok(
    by('move').parts[0]?.endsWith(' .state.prmove') && by('move').pic.includes('stg'),
    `the line of what a PR needs, on its card ${JSON.stringify(by('move').parts)}`,
  );

  ctx.assert.deepEqual([out.first.at(-1).step, out.first.at(-1).skip], ['bye', false], 'the last: Done, no Skip');
  await arrow('ArrowRight');
  await ctx.sleep(200);
  ctx.assert.equal((await tour()).open, true, '→ on the last step does not leave');
  await arrow('ArrowLeft');
  await ctx.waitFor(`window.peix.tour().step === 'keys'`, { what: '← back a step' });

  // ---- esc leaves it, taken, and says where it waits ----
  await arrow('Escape');
  await ctx.waitFor(`!window.peix.tour().open`, { what: 'esc leaves it' });
  out.left = await ctx.waitFor(`document.querySelector('.note')?.textContent`, { what: 'where it waits' });
  ctx.assert.match(out.left, /Settings \(⌘,\), ⌥⌘L and home/);
  ctx.assert.equal(await ctx.evaluate('window.peix.prefs().toured'), true, 'taken');
  await ctx.reload();
  await ctx.sleep(600);
  ctx.assert.equal((await tour()).open, false, 'not again after a reload');

  // ---- again whenever asked: the launcher, the settings, home, the ? sheet ----
  const again = async (label, how) => {
    await how();

    await ctx.waitFor(`window.peix.tour().open && window.peix.tour().step === 'hello'`, {
      what: `the tour from ${label}`,
    });

    ctx.assert.equal(
      await ctx.evaluate(`[...document.querySelectorAll('dialog[open]')].map(d => d.id).join()`),
      'tour',
      `${label}: the tour alone up`,
    );

    await ctx.evaluate(`document.querySelector('#tourSkip').click()`);
    await ctx.waitFor(`!window.peix.tour().open`, { what: `${label}: Skip` });
  };

  await again('the launcher', async () => {
    await ctx.key('KeyL');
    await ctx.waitFor(`document.querySelector('#pick').open`, { what: '⌥⌘L' });

    await ctx.evaluate(
      `[...document.querySelectorAll('#picklist .pkrow.menu')].find(r => r.querySelector('.n').textContent === 'Tour').click()`,
    );
  });

  await again('the settings', async () => {
    await ctx.cmd('Comma');
    await ctx.waitFor(`document.querySelector('#settings').open`, { what: '⌘,' });
    await ctx.evaluate(`document.querySelector('#tourBtn').click()`);
  });

  await again('home', () => ctx.evaluate(`document.querySelector('#home .hgo[data-go="tour"]').click()`));

  await again('the ? sheet', async () => {
    await ctx.evaluate(
      `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(`document.querySelector('#keysheet').open`, { what: '?' });
    await ctx.evaluate(`document.querySelector('#ksTour').click()`);
  });

  // ---- a chat open: its body, its ···, its column, its PRs and its move in the header; Done ends it with no note ----
  await ctx.openChat(ctx.fixture.chats[0].id);
  await ctx.settle();
  await ctx.evaluate(`document.querySelectorAll('.note').forEach(n => n.remove())`);
  await ctx.evaluate(`document.querySelector('#tourBtn').click()`);
  await ctx.waitFor(`window.peix.tour().open`, { what: 'the tour on a chat' });

  ctx.assert.deepEqual(
    (await tour()).steps,
    STEPS.flatMap(step => (step === 'chat' ? ['chat', 'props'] : [step])),
    'its steps with a chat open: the properties beside it too',
  );

  out.chat = await walk('chat');
  const on = id => out.chat.find(view => view.step === id);

  ctx.assert.equal(on('chat').title, 'The chat, live');
  ctx.assert.deepEqual(on('chat').parts, ['#groups', '#resume'], 'its body and its resume bar, drawn round as one');

  ctx.assert.deepEqual(on('panes').parts, ['#plusBtn', '#layoutBtn'], 'its tabs and panes: the header’s ＋ and layout');
  ctx.assert.ok(on('panes').card.t >= on('panes').hole.b, 'the card under them');

  ctx.assert.ok(
    on('prs').parts[0] === '#prToggle' && on('prs').card.t >= on('prs').hole.b,
    'its PRs: the header’s git mark, the card under it',
  );

  ctx.assert.ok(
    on('move').parts[0]?.includes('hmove') && on('move').card.t >= on('move').hole.b,
    `its move: the header’s tag, the card under it ${JSON.stringify(on('move').parts)}`,
  );

  ctx.assert.ok(
    on('timeline').parts[0] === '#moreBtn' && on('timeline').pic.includes('⌥⌘J'),
    `its timeline, closed: ···, with a picture ${JSON.stringify(on('timeline').parts)}`,
  );

  for (let index = 0; index < 8; index++) {
    await arrow('ArrowLeft');
    await ctx.sleep(50);
  }

  await ctx.waitFor(`window.peix.tour().step === 'move'`, { what: 'back to the move' });

  for (let index = 0; index < 8; index++) {
    await arrow('ArrowRight');
    await ctx.sleep(50);
  }

  await ctx.waitFor(`window.peix.tour().step === 'bye'`, { what: 'on to the end' });
  await ctx.evaluate(`document.querySelector('#tourNext').click()`);
  await ctx.waitFor(`!window.peix.tour().open`, { what: 'Done' });
  await ctx.sleep(200);
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.note')`), false, 'Done says nothing');

  // ---- split: the step is the keys' pane's strip, whose + is that pane's, and the layout ----
  await ctx.cmd('Digit2');
  await ctx.waitFor(`window.peix.state().split`, { what: '⌘2 splits' });
  await ctx.settle();
  await ctx.evaluate(`document.querySelector('#tourBtn').click()`);
  await ctx.waitFor(`window.peix.tour().open`, { what: 'the tour, split' });
  const splitAt = (await tour()).steps.indexOf('panes'); // the properties' step there or not, as the split leaves them room

  for (let index = 0; index < splitAt; index++) await arrow('ArrowRight');
  await ctx.waitFor(`window.peix.tour().step === 'panes'`, { what: 'the panes step, split' });
  await ctx.settle();
  out.split = await geom();
  await ctx.shot('split-split');

  const halves = await ctx
    .evaluate(
      `JSON.stringify(['#grp', '#grpB'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }))`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(out.split.parts, ['#ptabsB', '#layoutBtn'], 'split: the keys’ pane’s strip and the layout');

  ctx.assert.ok(
    out.split.part && out.split.part.r >= halves[1][1] - 2,
    `split: the strip in the hole ${JSON.stringify({ part: out.split.part, halves })}`,
  );

  await ctx.evaluate(`document.querySelector('#tourNext').click()`);
  await arrow('Escape');
  await ctx.waitFor(`!window.peix.tour().open`, { what: 'esc' });
  await ctx.cmd('Digit0');
  await ctx.waitFor(`!window.peix.state().split`, { what: '⌘0 unsplits' });

  // ---- dark, and under reduced motion nothing glides ----
  await ctx.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: 'dark' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ],
  });

  await ctx.sleep(300);
  await ctx.evaluate(`document.querySelector('#tourBtn').click()`);
  await ctx.waitFor(`window.peix.tour().open`, { what: 'the tour, dark' });
  await arrow('ArrowRight');
  await arrow('ArrowRight');
  await ctx.waitFor(`window.peix.tour().step === 'card'`, { what: 'the card step, dark' });

  out.reduced = await ctx.evaluate(
    `getComputedStyle(document.querySelector('#tour .thole')).transitionProperty + ' | ' + getComputedStyle(document.querySelector('#tour .tcard')).transitionProperty + ' | ' + getComputedStyle(document.querySelector('#tour .tin')).animationName`,
  );

  ctx.assert.equal(
    out.reduced,
    'outline-color | outline-color | none',
    'reduced motion: the ring fades, nothing glides',
  );

  await ctx.settle();
  await ctx.shot('card-dark');
  await ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  for (let index = STEPS.indexOf('card'); index < STEPS.indexOf('new'); index++) await arrow('ArrowRight');
  await ctx.waitFor(`window.peix.tour().step === 'new'`, { what: 'the new chat step, light' });
  await ctx.settle();
  await ctx.shot('new-light');
  await arrow('Escape');
  await ctx.waitFor(`!window.peix.tour().open`, { what: 'esc' });
  return out;
}
