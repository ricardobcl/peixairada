// The card's marks of 2026-09-27. Three chats in one folder: one on Fable whose reply is the newest word of the three,
// one on Opus you wrote to earlier — the reply came a minute later —, one you spoke last on, most recently of all. What
// is checked: the order goes by the last word whoever said it — Claude's reply lifts a card above one you prompted
// after its prompt, which your last touch alone never did — and ⌥⌘K and the day lines agree; the F marks the Fable
// card and no other, and names the model on hover; the time shows only under the pointer, and keeps no room at rest
// (2026-11-03); since 2026-09-28 the time and the F stand beside the title — time · F — and the ✓ ends the top row.
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeFixture, replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

const titles = ctx => ctx.evaluate(`[...document.querySelectorAll('#slist > .card .title')].map(t => t.textContent)`);

const card = title =>
  `[...document.querySelectorAll('#slist > .card')].find(c => c.querySelector('.title').textContent === ${JSON.stringify(title)})`;

const rects = (ctx, title) =>
  ctx.evaluate(`(c => { const r = e => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  return { card: r(c), time: r(c.querySelector('.time')), title: r(c.querySelector('.title')), top: r(c.querySelector('.top')), op: getComputedStyle(c.querySelector('.time')).opacity, text: c.querySelector('.time').textContent }; })(${card(title)})`);

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-card-marks', 'marks-repo');

  const START = Date.now();
  const ago = ms => new Date(START - ms);

  const base = id => ({
    isSidechain: false,
    userType: 'external',
    entrypoint: 'cli',
    cwd,
    sessionId: id,
    version: 'fixture',
    gitBranch: 'main',
  });

  const said = (id, text, at) => ({
    ...base(id),
    parentUuid: null,
    type: 'user',
    uuid: randomUUID(),
    timestamp: at.toISOString(),
    message: { role: 'user', content: [{ type: 'text', text }] },
  });

  makeFixture(ctx.fixture.dir, [
    // your prompt at −4 h, Claude's reply — on Fable — at −1 h: Claude had the last word, and the newest of the three
    {
      cwd,
      title: 'Fable replied last',
      prompt: 'port the parser',
      reply: 'starting on it',
      at: ago(4 * 3600_000),
      model: 'claude-fable-5-1',
      lines: id => replyLines({ id, cwd, text: 'ported, tests green', at: ago(3600_000), model: 'claude-fable-5-1' }),
    },
    // your prompt at −3 h, the reply — on Opus — a minute later: under your last touch alone this card led the one above
    {
      cwd,
      title: 'Opus, you wrote after it',
      prompt: 'list the flags',
      reply: 'three flags',
      at: ago(3 * 3600_000 - 60_000),
      model: 'claude-opus-5-5',
    },
    // your word the newest of all: a prompt at −31 min and an Escape at −30, after a reply hours old
    {
      cwd,
      title: 'You spoke last',
      prompt: 'rename the column',
      reply: 'renamed',
      at: ago(5 * 3600_000),
      lines: id => [
        said(id, 'and the one beside it', ago(31 * 60_000)),
        said(id, '[Request interrupted by user]', ago(30 * 60_000)),
      ],
    },
  ]);

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 5`, {
    what: "the three chats and the fixture's two",
  });

  // ---- the order: the last word, whoever said it ----
  out.order = await titles(ctx);

  ctx.assert.deepEqual(
    out.order.slice(0, 3),
    ['You spoke last', 'Fable replied last', 'Opus, you wrote after it'],
    "your Escape, then Claude's reply, then the older exchange",
  );

  out.api = (await ctx.server.api('api/sessions')).body.sessions
    .map(session => session.title)
    .filter(title => out.order.slice(0, 3).includes(title));

  ctx.assert.deepEqual(out.api, out.order.slice(0, 3), 'the server lists them in the same order');

  out.tips = await ctx.evaluate(
    `[...document.querySelectorAll('#slist > .card')].slice(0, 3).map(c => c.querySelector('.time').title)`,
  );

  ctx.assert.match(out.tips[1], /you last wrote 4h ago · Claude last replied 1h ago/, 'the tip says both');
  await ctx.key('KeyK');

  await ctx.waitFor(
    `document.querySelector('#pick').open && document.querySelectorAll('#picklist .pkrow').length >= 3`,
    { what: 'the chat picker' },
  );

  out.picker = await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow')].slice(0, 3).map(r => r.querySelector('.n').textContent.replace('current', '') + ' · ' + r.querySelector('.t').textContent)`,
  );

  ctx.assert.deepEqual(
    out.picker,
    ['You spoke last · 30m', 'Fable replied last · 1h', 'Opus, you wrote after it · 2h'],
    '⌥⌘K: the same order, aged by the last word',
  );

  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // ---- the F on the Fable card, and on no other ----
  out.fable = await ctx.evaluate(
    `[...document.querySelectorAll('#slist > .card')].filter(c => c.querySelector('.fable')).map(c => [c.querySelector('.title').textContent, c.querySelector('.fable').title])`,
  );

  ctx.assert.deepEqual(
    out.fable,
    [['Fable replied last', 'on Fable — claude-fable-5-1, the model Claude last answered with']],
    'one mark, naming the model',
  );

  ctx.assert.ok(
    await ctx.evaluate(`${card('Fable replied last')}.querySelector('.trow .fable svg')`),
    'an inline SVG beside the title',
  );

  // the ✓ ends the top row, at the project name's height; the F ends the title row (2026-09-28) — the edge is inside the
  // card's padding, whatever the look makes it
  const ends = title =>
    ctx.evaluate(`(c => { const r = e => e && Math.round(e.getBoundingClientRect().right), edge = r(c) - Math.round(parseFloat(getComputedStyle(c).paddingRight)); const a = c.querySelector('.top .act'), f = c.querySelector('.trow .fable');
    return { edge, act: r(a), fable: r(f), y: (b => b.top + b.height / 2)(a.getBoundingClientRect()) - (b => b.top + b.height / 2)(c.querySelector('.repo').getBoundingClientRect()), fy: f && Math.round(f.getBoundingClientRect().top - c.querySelector('.title').getBoundingClientRect().top), inTrow: !!c.querySelector('.trow .act') }; })(${card(title)})`);

  out.ends = { fable: await ends('Fable replied last'), opus: await ends('Opus, you wrote after it') };

  ctx.assert.ok(
    out.ends.fable.fable <= out.ends.fable.edge,
    `the F in the title row, inside the padding (${JSON.stringify(out.ends.fable)})`,
  );

  ctx.assert.ok(Math.abs(out.ends.fable.fy) <= 2, "on the title's first line");
  ctx.assert.equal(out.ends.opus.fable, null, 'no F on the Opus card');

  ctx.assert.deepEqual(
    [out.ends.opus.act, out.ends.fable.act],
    [out.ends.opus.edge, out.ends.fable.edge],
    'the ✓ ends the top row',
  );

  ctx.assert.ok(
    Math.abs(out.ends.opus.y) <= 2 && !out.ends.opus.inTrow,
    "at the project name's height, not in the title row",
  );

  // ---- the time: beside the title, left of the F (2026-09-28), and only under the pointer (2026-09-27) ----
  const opusTitle = 'Opus, you wrote after it';

  await ctx.settle(); // the fixture's cards slid in: a rectangle read mid-slide put the pointer on the card above (2026-09-27, night)
  // the fixture's replies land after the board has loaded, so each card gets an unread count — beside the time since
  // 2026-09-28, so it has to be there before the time is measured
  await ctx.waitFor(`${card(opusTitle)}.querySelector('.trow .badge')`, { what: 'the unread count beside the time' });
  out.rest = await rects(ctx, opusTitle);
  ctx.assert.equal(out.rest.op, '0', 'invisible at rest');
  ctx.assert.equal(out.rest.time.w, 0, 'and no room');
  ctx.assert.equal(out.rest.text, '2h', 'when anything last happened — the reply');
  const restRect = out.rest.card;

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x: restRect.x + restRect.w / 2,
    y: restRect.y + restRect.h / 2,
  });

  await ctx.waitFor(`getComputedStyle(${card(opusTitle)}.querySelector('.time')).opacity !== '0'`, {
    what: 'the time fading in',
  });

  await ctx.sleep(250);
  out.hover = await rects(ctx, opusTitle);
  ctx.assert.ok(Number(out.hover.op) > 0.5, `shown under the pointer (opacity ${out.hover.op})`);
  // a hover brings out a mark in the title row, which narrows the title; where things start in the card is what must hold (the card itself rises, 2026-11-03)
  const at = (rect, snapshot) => [rect.x, rect.y - snapshot.card.y];

  ctx.assert.deepEqual(
    [at(out.hover.title, out.hover), at(out.hover.top, out.hover)],
    [at(out.rest.title, out.rest), at(out.rest.top, out.rest)],
    'the rows start where they did',
  );

  await ctx.shot('hover', { x: 0, y: 40, width: 400, height: 460 });

  const place = async title => {
    const cardRect = (await rects(ctx, title)).card;

    await ctx.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: cardRect.x + cardRect.w / 2,
      y: cardRect.y + cardRect.h - 3,
    });

    await ctx.sleep(150);
    return placed(title);
  }; // the age is the pointer's

  const placed = title =>
    ctx
      .evaluate(
        `JSON.stringify((c => { const r = q => { const e = c.querySelector(q), b = e && e.getBoundingClientRect(); return b && { l: Math.round(b.left), r: Math.round(b.right), y: Math.round(b.top + b.height / 2) }; };
    return { time: r('.trow .time'), inTop: !!c.querySelector('.top .time'), title: r('.title'), fable: r('.trow .fable'), badge: r('.trow .badge') }; })(${card(title)}))`,
      )
      .then(JSON.parse);

  out.place = { opus: await place(opusTitle), fable: await place('Fable replied last') };
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1000, y: 500 });
  ctx.assert.ok(out.place.opus.time && !out.place.opus.inTop, 'beside the title, not in the top row');
  ctx.assert.ok(out.place.opus.title.r <= out.place.opus.time.l, 'right of the title');
  ctx.assert.ok(out.place.opus.time.r <= out.place.opus.badge.l, 'before the unread count');

  ctx.assert.ok(
    out.place.fable.time.r <= out.place.fable.fable.l && out.place.fable.fable.r <= out.place.fable.badge.l,
    'time · F · count, in that order, on the Fable card',
  );

  await ctx.shot('rest', { x: 0, y: 40, width: 400, height: 460 });
  return out;
}
