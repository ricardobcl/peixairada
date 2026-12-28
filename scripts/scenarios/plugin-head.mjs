// A plugin's mark in the open chat's header (2026-12-28, API 13: `head`). What this checks: none while the plugin says
// nothing; its marks, legs and word after the PRs' squares and before ＋, said whole in its label; a change of what it says is
// an attribute of the same node, so its ink runs on, and a header drawn anew keeps that node; a press opens its box under the
// header, its right edge the mark's, inside the window, the app's page lowered under it, and Esc, a press outside, the mark
// itself, its own `shut`, another chat and its chat deleted, the last one too, close it, `close` told once each time, of an
// `open` that answers later too, shut after that or before, what fails in either the plugin's slip; a menu opened from it
// goes before it, by Esc and by ⌘W; a row in ··· opens it. The column narrowed: the mark's word goes first, before Done's
// word, an amber one's only after ＋ and the layout, then all but one mark, and that one last, its box opening under ···
// then; with one PR and with three, a mark or none, the row is one line at every width a column can have. And one that gives
// what is not a mark is no mark.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture, prLinkLine } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plhead-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'way');
const config = join(box, 'config.json');
const prs = join(box, 'prs.json');

mkdirSync(work);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'way', api: 13, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  window.acmeSays = null;
  window.acmeShut = 0;
  const way = window.peix.ext.register('way', {
    head: chat =>
      window.acmeSays && chat.title !== 'Another'
        ? {
            ...window.acmeSays,
            open: (box, { shut }) => {
              if (window.acmeOpen) return window.acmeOpen(box, shut);
              box.innerHTML = '<h3 class="pxmsay">On its way to staging</h3><p class="pxmwhy">1 of its 3 pods runs #12.</p><div class="pxmacts"><button type="button" class="pxmbtn">Read again</button><span class="pxmend">read just now</span></div>';
              box.querySelector('button').onclick = shut;
              return { close: () => { window.acmeShut++; } };
            },
          }
        : null,
  });
  window.acmeMenu = () => way.menu([{ t: 'A row', fn() {} }], [600, 300]);
  window.acmeWay = says => { window.acmeSays = says; way.redraw(); };
})();\n`,
);

const at = new Date(Date.now() - 600_000);
const pull = number => `https://github.com/acme/api/pull/${number}`;

const fixture = makeFixture(join(box, 'claude'), [
  {
    cwd: work,
    title: 'A chat',
    prompt: 'the fee',
    reply: 'On it.',
    at,
    lines: id => [12, 13, 14].map(number => prLinkLine({ id, url: pull(number), at })),
  },
  { cwd: work, title: 'Another', prompt: 'hi', reply: 'Hi.' },
  {
    cwd: work,
    title: 'A chat with one PR and a title of its own',
    prompt: 'the fee',
    reply: 'On it.',
    at,
    lines: id => [prLinkLine({ id, url: pull(12), at })],
  },
]);

const LEAST = 320; // the narrowest a chat's column gets, whatever is beside it

writeFileSync(
  prs,
  JSON.stringify(
    Object.fromEntries(
      [12, 13, 14].map(number => [`acme/api#${number}`, { state: 'OPEN', title: `The fee, ${number}` }]),
    ),
  ),
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config, FAKEGH_PRS: prs } };

const COMING = {
  marks: [{ mark: 'part', level: 'low' }, { mark: 'gate', shut: true }, { mark: 'off' }, { mark: 'off' }],
  words: '1 of 3 on acme-dev',
  label: '#12: 1 of its 3 pods runs it on acme-dev. Not merged yet.',
  tone: 'news',
};

const ON = {
  marks: [{ mark: 'on', leg: 'gone' }, { mark: 'gate', leg: 'gone' }, { mark: 'on', leg: 'road' }, { mark: 'off' }],
  words: 'on staging',
  label: '#12: merged, on staging, not on production.',
};

const FAILING = {
  ...ON,
  marks: [...ON.marks.slice(0, 2), { mark: 'on', leg: 'gone' }, { mark: 'broke', now: true }],
  words: 'failing on production',
  label: '#12: failing on production since 14:09.',
  tone: 'warn',
};

const READ = `JSON.stringify((() => {
  const head = document.querySelector('#shead');
  const shown = el => !!el && el.getClientRects().length > 0;
  const mark = head.querySelector(':scope > .pxmway');
  const h2 = head.querySelector('h2').getBoundingClientRect();
  const mid = el => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
  return { chat: Math.round(document.querySelector('#chat').getBoundingClientRect().width), mark: shown(mark), word: shown(mark?.querySelector('.pxmword')),
    marks: [...mark?.querySelectorAll('.pxm') || []].filter(shown).length, wide: Math.round(mark?.getBoundingClientRect().width), high: Math.round(mark?.getBoundingClientRect().height),
    done: shown(head.querySelector('#doneBtn .hw')), plus: shown(head.querySelector('#plusBtn')),
    always: ['#doneBtn', '#moreBtn', '#propsBtn'].every(sel => shown(head.querySelector(sel))),
    oneLine: [...head.querySelectorAll(':scope > button')].filter(shown).every(el => Math.abs(mid(el) - (h2.top + h2.bottom) / 2) < 6) };
})())`;

export default async function (ctx) {
  const out = {};
  const [chat, another, single] = fixture.chats;

  const say = async says => {
    await ctx.evaluate(`window.acmeWay(${JSON.stringify(says)}); 0`);
    await ctx.settle();
  };

  const isOpen = () => ctx.evaluate(`document.querySelector('#headBox').open`);

  const press = sel => ctx.evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);

  // the app's bridge, so what the pane is told is seen
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelectorAll('#shead .tmx .mxs').length === 3`, { what: 'its PRs’ squares' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('.pxmway')`), null, 'nothing to say, no mark');

  // what it says, where it stands
  await say(COMING);

  out.coming = await ctx.evaluate(`(() => {
    const mark = document.querySelector('#shead > .pxmway');
    window.acmeNode = mark;
    const [squares, plus, own] = ['#shead > .tmx', '#plusBtn', '#shead > .pxmway'].map(sel => document.querySelector(sel).getBoundingClientRect());
    return { marks: [...mark.querySelectorAll('.pxm')].map(one => ({ ...one.dataset })), legs: [...mark.querySelectorAll('s')].map(leg => leg.dataset.l),
      word: mark.querySelector('.pxmword').textContent, label: mark.getAttribute('aria-label'), news: 'new' in mark.dataset, hidden: mark.querySelector('.pxmline').getAttribute('aria-hidden'),
      between: squares.right <= own.left && own.right <= plus.left, high: Math.round(own.height) };
  })()`);

  ctx.assert.deepEqual(out.coming, {
    marks: [{ m: 'part', p: 'low', lead: '' }, { m: 'gate', shut: '' }, { m: 'off' }, { m: 'off' }],
    legs: ['road', 'road', 'road'],
    word: '1 of 3 on acme-dev',
    label: COMING.label,
    news: true,
    hidden: 'true',
    between: true,
    high: 26,
  });

  // it moved on: the same node, its attributes changed; and a header drawn anew has that node
  await say(ON);

  out.on = await ctx.evaluate(`(() => {
    const mark = document.querySelector('#shead > .pxmway');
    return { same: mark === window.acmeNode, legs: [...mark.querySelectorAll('s')].map(leg => leg.dataset.l), lead: [...mark.querySelectorAll('.pxm')].findIndex(one => 'lead' in one.dataset), news: 'new' in mark.dataset };
  })()`);

  ctx.assert.deepEqual(out.on, { same: true, legs: ['gone', 'gone', 'road'], lead: 2, news: false });

  await ctx.server.api(`api/sessions/${chat.id}/title`, { method: 'PUT', body: JSON.stringify({ title: 'The fee' }) });

  await ctx.waitFor(`document.querySelector('#shead h2 .t').textContent === 'The fee'`, {
    what: 'the header drawn anew',
  });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#shead > .pxmway') === window.acmeNode`),
    true,
    'its node kept',
  );

  // its box
  await press('#shead > .pxmway');
  ctx.assert.equal(await isOpen(), true);

  ctx.assert.equal(
    await ctx.evaluate(`(on => on.id || on.outerHTML.slice(0, 160))(document.activeElement)`),
    'headBox',
    'the keys are its own, on none of its buttons',
  );

  out.box = await ctx.evaluate(`(() => {
    const [box, mark, head] = ['#headBox', '#shead > .pxmway', '#shead'].map(sel => document.querySelector(sel).getBoundingClientRect());
    return { right: Math.round(box.right - mark.right), under: Math.round(box.top - head.bottom), inside: box.left >= 12 && box.right <= innerWidth - 12, expanded: document.querySelector('#shead > .pxmway').getAttribute('aria-expanded'),
      name: document.querySelector('#headBox').getAttribute('aria-label'), lowered: window.__posts.filter(m => m.type === 'pane').at(-1)?.lowered };
  })()`);

  ctx.assert.deepEqual(out.box, {
    right: 0,
    under: 6,
    inside: true,
    expanded: 'true',
    name: ON.label,
    lowered: true,
  });

  await ctx.shot('box');

  // …and its ends: Esc, a press outside, the mark, its own button, another chat
  const shutsBy = async (what, how) => {
    if (!(await isOpen())) await press('#shead > .pxmway');
    const was = await ctx.evaluate(`window.acmeShut`);

    await how();
    await ctx.waitFor(`!document.querySelector('#headBox').open && window.acmeShut > ${was}`, { what });
    ctx.assert.equal(await ctx.evaluate(`window.acmeShut`), was + 1, `${what}: told once`);
  };

  await shutsBy('Esc', () =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); 0`,
    ),
  );

  ctx.assert.equal(await ctx.evaluate(`window.__posts.filter(m => m.type === 'pane').at(-1)?.lowered`), false);
  await shutsBy('a press outside', () => press('#log'));
  await shutsBy('the mark again', () => press('#shead > .pxmway'));
  await shutsBy('its own button', () => press('#headBox button'));
  await shutsBy('another chat', () => ctx.openChat(another.id));
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('.pxmway')`), null, 'and that chat has none');
  await ctx.openChat(chat.id);
  await ctx.waitFor(`!!document.querySelector('#shead > .pxmway')`, { what: 'its mark again' });

  // ··· has its row
  await press('#moreBtn');

  out.row = await ctx.evaluate(
    `(row => [row.id, row.querySelector('.lbl').textContent, row.closest('#hmenu') !== null])(document.querySelector('#hmenu [data-mark]'))`,
  );

  ctx.assert.deepEqual(out.row, ['headRow0', 'On staging…', true]);
  await press('#headRow0');

  ctx.assert.deepEqual(
    [await isOpen(), await ctx.evaluate(`document.querySelector('#hmenu').open`)],
    [true, false],
    'the row opens the box, and the menu shuts',
  );

  // a menu opened from the box goes first, then the box: by Esc, and by ⌘W
  const open = () => ctx.evaluate(`[...document.querySelectorAll('dialog[open]')].map(one => one.id).sort()`);

  const esc = async () => {
    for (const type of ['keyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
  };

  for (const [name, key] of Object.entries({
    Esc: esc,
    '⌘W': () => ctx.evaluate(`window.peixKey('KeyW', 'cmd'); 0`),
  })) {
    if (!(await isOpen())) await press('#shead > .pxmway');
    await ctx.evaluate(`window.acmeMenu(); 0`);
    ctx.assert.deepEqual(await open(), ['ctxm', 'headBox'], `${name}: a menu from the box`);
    await key();
    ctx.assert.deepEqual(await open(), ['headBox'], `${name}: the menu goes, the box stays`);
    await key();
    ctx.assert.deepEqual(await open(), [], `${name} again: the box`);
  }

  // an `open` that answers later is told the end as well: shut after it answered, and before; and what fails is a slip
  await ctx.evaluate(`(() => {
    window.slips = [];
    const said = console.error;
    console.error = (...args) => { window.slips.push(args.join(' ')); said(...args); };
    window.late = { told: 0, end: () => { window.late.told++; } };
    window.acmeOpen = async box => {
      box.textContent = 'later';
      await new Promise((resolve, reject) => Object.assign(window.late, { answer: resolve, fail: reject }));
      return { close: () => window.late.end() };
    };
  })()`);

  const later = async (...steps) => {
    await ctx.evaluate(`Object.assign(window.late, { told: 0 }); window.slips.length = 0`);
    await press('#shead > .pxmway');
    for (const step of steps) await (step === 'shut' ? esc() : ctx.evaluate(`${step}; 0`));
    await ctx.settle();
    return ctx.evaluate(`[window.late.told, window.slips.map(slip => slip.replace(/^.*plugin — /, ''))]`);
  };

  out.later = {
    after: await later('late.answer()', 'shut'),
    before: await later('shut', 'late.answer()'),
    fails: await later('shut', `late.fail(new Error('no staging'))`),
  };

  await ctx.evaluate(`window.late.end = () => { window.late.told++; throw new Error('no end'); }; 0`);
  out.later.throws = await later('late.answer()', 'shut');
  await ctx.evaluate(`window.late.end = async () => { window.late.told++; throw new Error('no end, later'); }; 0`);
  out.later.throwsLater = await later('shut', 'late.answer()');

  ctx.assert.deepEqual(out.later, {
    after: [1, []],
    before: [1, []],
    fails: [0, ['head: open: Error: no staging']],
    throws: [1, ['head: close: Error: no end']],
    throwsLater: [1, ['head: close: Error: no end, later']],
  });

  // one that shuts itself as it opens is told, and a \`shut\` kept from a box that is gone closes no other
  await ctx.evaluate(
    `window.acmeOpen = (box, shut) => { shut(); return { close: () => { window.late.told++; } }; }; 0`,
  );

  ctx.assert.deepEqual([(await later())[0], await isOpen()], [1, false], 'it shut its own');
  await ctx.evaluate(`window.acmeOpen = (box, shut) => { window.oldShut ||= shut; }; 0`);
  await press('#shead > .pxmway');
  await esc();
  await press('#shead > .pxmway');
  await ctx.evaluate(`window.oldShut(); 0`);
  ctx.assert.equal(await isOpen(), true, 'an old one’s shut is not this one’s');
  await ctx.evaluate(`window.acmeOpen = null; 0`);
  await esc();

  // the column narrowed, by widening the list
  const ALL = Array.from({ length: (1000 - LEAST) / 20 + 1 }, (_, step) => 1000 - 20 * step);

  const sweep = async (widths = ALL) => {
    const seen = [];

    for (const width of widths) {
      await ctx.evaluate(
        `(list => Object.assign(list.style, { width: (list.getBoundingClientRect().width + document.querySelector('#chat').getBoundingClientRect().width - ${width}) + 'px', maxWidth: 'none' }))(document.querySelector('#sessions'))`,
      );

      await ctx.settle();
      seen.push(JSON.parse(await ctx.evaluate(READ)));
    }

    return seen;
  };

  const first = (seen, test) => seen.find(test)?.chat ?? 0;

  const orderOf = seen => ({
    word: first(seen, row => !row.word),
    done: first(seen, row => !row.done),
    plus: first(seen, row => !row.plus),
    one: first(seen, row => row.marks === 1),
  });

  const plain = await sweep();

  await ctx.shot('narrow', { x: 0, y: 0, width: 1720, height: 60 });
  out.plain = orderOf(plain);
  await say(FAILING);
  const amber = await sweep();

  out.amber = orderOf(amber);

  for (const seen of [plain, amber]) {
    ctx.assert.ok(
      seen.every(row => row.always && row.oneLine),
      `on one line, at every width: ${JSON.stringify(seen)}`,
    );

    ctx.assert.equal(seen.at(-1).chat, LEAST);

    ctx.assert.ok(
      seen.every(row => row.mark === row.chat > 380),
      `the last mark goes last: ${JSON.stringify(seen)}`,
    );

    const [folded] = seen.filter(row => row.marks === 1);

    ctx.assert.deepEqual([folded.wide, folded.high], [26, 26], 'one mark is a square');
    ctx.assert.deepEqual([seen[0].word, seen[0].done, seen[0].plus], [true, true, true], '1000 px: nothing gives way');
  }

  ctx.assert.ok(
    out.plain.word >= out.plain.done && out.plain.done >= out.plain.plus && out.plain.plus > out.plain.one,
    `the word, Done's word, ＋, then one mark: ${JSON.stringify(out.plain)}`,
  );

  ctx.assert.ok(
    out.amber.done >= out.amber.plus && out.amber.plus >= out.amber.word && out.amber.word >= out.amber.one,
    `amber: Done's word, ＋, its own word, then one mark: ${JSON.stringify(out.amber)}`,
  );

  // the mark folded, its row in ··· opens its box, under ···
  await press('#moreBtn');
  await press('#headRow0');

  out.under = await ctx.evaluate(`(() => {
    const [box, more] = ['#headBox', '#moreBtn'].map(sel => document.querySelector(sel).getBoundingClientRect());
    return { open: document.querySelector('#headBox').open, near: Math.abs(box.right - more.right) <= 1, below: box.top >= more.bottom };
  })()`);

  ctx.assert.deepEqual(out.under, { open: true, near: true, below: true });
  await ctx.evaluate(`document.querySelector('#headBox').close(); 0`);

  // one PR or three, a mark that is news, an amber one or none: no button on a second line
  for (const [name, one] of Object.entries({ three: chat, one: single })) {
    await ctx.openChat(one.id);

    await ctx.waitFor(`document.querySelectorAll('#shead .tmx .mxs').length === ${name === 'one' ? 1 : 3}`, {
      what: 'its squares',
    });

    for (const says of [COMING, FAILING, null]) {
      await say(says);
      const rows = await sweep([387, 347, 327]);

      ctx.assert.deepEqual(
        rows.map(row => [row.chat, row.mark, row.always, row.oneLine]),
        [387, 347, 327].map(width => [width, !!says && width === 387, true, true]),
        `${name}, ${says?.words ?? 'no mark'}`,
      );
    }
  }

  await ctx.shot('narrowest', { x: 0, y: 0, width: 1720, height: 60 });

  // its chat deleted from the board while it is open
  await say(ON);
  await press('#shead > .pxmway');
  const told = await ctx.evaluate(`window.acmeShut`);

  await ctx.server.post(`api/sessions/${single.id}/remove`, {});
  await ctx.waitFor(`!document.querySelector('#headBox').open`, { what: 'the box gone with its chat' });
  ctx.assert.equal(await ctx.evaluate(`window.acmeShut`), told + 1, 'and told');
  await ctx.openChat(chat.id);

  // the last chat gone from the board under it: none is open then
  await say(ON);
  if (!(await isOpen())) await press('#shead > .pxmway');
  const last = await ctx.evaluate(`window.acmeShut`);

  await ctx.server.post(`api/sessions/${another.id}/remove`, {});
  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 1`, { what: 'its card alone' });
  await ctx.server.post(`api/sessions/${chat.id}/remove`, {});
  await ctx.waitFor(`!document.querySelector('#shead').dataset.sid`, { what: 'no chat open' });
  ctx.assert.deepEqual([await isOpen(), await ctx.evaluate(`window.acmeShut`)], [false, last + 1], 'nor a box');

  await ctx.server.post(`api/sessions/${chat.id}/remove`, { undo: true });
  await ctx.openChat(chat.id);

  // what is no mark draws none, and nothing stops
  await say({ ...ON, marks: [{ mark: 'boat' }] });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('.pxmway')`), null);
  await say(null);
  return out;
}
