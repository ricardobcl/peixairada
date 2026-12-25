// Pinned (2026-11-24, round XXX; Top priority till 2026-11-25; a filter, never a section of the list, since
// 2026-12-16). What this checks, on compact cards at same height (the owner's board): no switch, a board saved with it
// off and with Focus's old key too, both swept; none pinned, no section and no pin on the list bar, and a card held
// brings none up; a right-click, ⌥⌘I and a card's pin pin a chat, its pin staying on its card at rest and the card at the
// top of its lane, the pinned there in your order, a reply moving none of them and an unpinned one's landing under them,
// no line between: their pins say it (a hairline for a day, 2026-12-17); the properties saying where and moving it, a chat's pin and its project's worded
// alike side by side; the pin over the state glyph, filled when pinned, faint under the pointer, the moon and the ✓ 2 px
// apart; ⌥⌘⇧↑ and the menu's rows
// move one, each move said to a reader. The list bar's pin and count, ⌥⌘U and + Filter's Pinned only show the pinned
// alone in your order, the pin pressed, no chip, nothing held: there a drag between two cards places, onto a card's
// middle it folds, as anywhere; a chat ticked stays, dimmed, and Clear done takes it out; a snoozed one keeps its slot,
// the head saying so; none pinned, it says how to pin one. A reload keeps them. On the narrowest list, with a chat
// asking, one clauding and one ticked, the head's tally gives way and Clear done stays whole (2026-12-14).
import { spawn } from 'node:child_process';
import { appendFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';

export const meta = {
  server: true,
  fixture: 'auto',
  // a board saved while the section had a switch, and it off, and while Pinned only held the others (Focus)
  prefs: { cards: 'compact', cardsEven: true, lanesShut: ['done', 'idle', 'snoozed'], prio: false, focusSince: 1 },
};

const SETUP = `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`;

export default async function (ctx) {
  const out = {};
  const cwd = realpathSync(tmpdir());
  const ago = minutes => new Date(Date.now() - minutes * 60_000);

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: SETUP });
  await ctx.reload();

  makeFixture(
    ctx.fixture.dir,
    [
      ['Release notes for 4.2', 30],
      ['Checkout copy for 4.2', 45],
      ['Cache the search suggestions', 60],
    ].map(([title, minutes]) => ({
      cwd,
      title,
      prompt: `Work on: ${title}`,
      reply: 'Done, have a look.',
      at: ago(minutes),
    })),
  );

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 5`, {
    what: 'the five cards',
    timeout: 15000,
  });

  const id = title => ctx.evaluate(`window.peix.sessions().find(s => s.title === ${JSON.stringify(title)})?.id`);

  const notes = await id('Release notes for 4.2');
  const copy = await id('Checkout copy for 4.2');
  const cache = await id('Cache the search suggestions');

  const card = cid => `document.querySelector('#slist > .card[data-id="${cid}"]')`;

  // the section's rows in the order they stand, each with what a reader hears of its place (no number shows)
  const sec = () =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelectorAll('#slist > .card.inprio')].map(c => [c.dataset.id, c.querySelector('.top .vh')?.textContent.split(':')[0]]))`,
      )
      .then(JSON.parse);

  const order = () => ctx.evaluate(`JSON.stringify(window.peix.priority())`).then(JSON.parse);
  const server = async () => (await ctx.server.api('api/sessions')).body.priority;

  const rightClick = cid =>
    ctx.evaluate(
      `(c => c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: c.getBoundingClientRect().x + 30, clientY: c.getBoundingClientRect().y + 10 })))(${card(cid)})`,
    );

  const row = re => `[...document.querySelectorAll('#ctxm button')].find(b => ${re}.test(b.textContent))`;

  const menuRow = async (cid, re) => {
    await rightClick(cid);
    await ctx.waitFor(row(re), { what: `the row ${re}` });
    await ctx.evaluate(`${row(re)}.click()`);
  };

  const shiftKey = code =>
    ctx.evaluate(
      `document.dispatchEvent(new KeyboardEvent('keydown', { code: ${JSON.stringify(code)}, key: 'x', metaKey: true, altKey: true, shiftKey: true, bubbles: true, cancelable: true }))`,
    );

  const until = async (fn, want, what) => {
    for (let attempt = 0; attempt < 40; attempt++) {
      if (JSON.stringify(await fn()) === JSON.stringify(want)) return;
      await ctx.sleep(100);
    }

    ctx.assert.deepEqual(await fn(), want, what);
  };

  const rect = cid => ctx.evaluate(`JSON.stringify(${card(cid)}.getBoundingClientRect())`).then(JSON.parse);

  const mouse = (type, pointerX, pointerY, buttons = 1) =>
    ctx.send('Input.dispatchMouseEvent', { type, x: pointerX, y: pointerY, button: 'left', buttons, clickCount: 1 });

  const lift = async cid => {
    const cardRect = await rect(cid);

    await mouse('mousePressed', cardRect.x + cardRect.width / 2, cardRect.y + 6);
    await mouse('mouseMoved', cardRect.x + cardRect.width / 2, cardRect.y + 20);
    await ctx.sleep(50);
  };

  const ghost = () => ctx.evaluate(`document.querySelector('#cdghost .cdsay')?.textContent`);
  const head = () => ctx.evaluate(`!!document.querySelector('#slist > .gsep.lane.prio')`);

  const bar = () =>
    ctx.evaluate(
      `(b => b && { n: b.textContent.trim(), on: b.classList.contains('on'), pressed: b.getAttribute('aria-pressed') })(document.querySelector('#gbar .gpin'))`,
    );

  // the pin on a card at rest: shown, the pointer elsewhere
  const pinAtRest = cid =>
    ctx.evaluate(`(p => !!p && getComputedStyle(p).display !== 'none')(${card(cid)}?.querySelector('.top .ax.pin'))`);

  // the pin's place (2026-12-17): its middle over the state glyph's (the title row's first 14 px), on the project's line
  const pinPlace = cid =>
    ctx
      .evaluate(
        `JSON.stringify((c => { const p = c.querySelector('.top .ax.pin'), b = p.getBoundingClientRect(), g = c.querySelector('.trow').getBoundingClientRect(), r = c.querySelector('.top .repo').getBoundingClientRect(), st = getComputedStyle(p); return { over: Math.abs((b.left + b.right) / 2 - (g.left + 7)) < 0.6, line: Math.abs((b.top + b.bottom) / 2 - (r.top + r.bottom) / 2) < 1, filled: getComputedStyle(p.querySelector('.ic')).fill !== 'none', opacity: st.opacity }; })(${card(cid)}))`,
      )
      .then(JSON.parse);

  // the lines in the Ready lane, in order: each card's id, else its class
  const readyRows = () =>
    ctx.evaluate(
      `(head => { const rows = []; for (let el = head?.nextElementSibling; el && !el.matches('.gsep.lane'); el = el.nextElementSibling) rows.push(el.matches('.card') ? el.dataset.id : el.className); return rows; })(document.querySelector('#slist > .gsep.lane[data-lane="ready"]'))`,
    );

  const onlyOn = async on => {
    await ctx.waitFor(`window.peix.prefs().listFilter === ${on ? "'prio'" : 'null'}`, {
      what: on ? 'the pinned alone' : 'every chat',
    });

    await ctx.settle();
  };

  // ---- no switch (2026-12-14), no Focus (2026-12-16): the old keys swept; none pinned, no section, no pin on the bar ----
  ctx.assert.deepEqual(
    await ctx.evaluate(
      `(saved => ['prio' in window.peix.prefs(), !!document.querySelector('#prioOn'), 'prio' in saved, 'focusSince' in saved])(JSON.parse(localStorage.getItem('peixairada-prefs')))`,
    ),
    [false, false, false, false],
    'no switch, and the old keys gone from the saved prefs',
  );

  ctx.assert.equal(await head(), false, 'none pinned, no section');
  ctx.assert.equal(await bar(), null, 'none pinned, no pin on the list bar');

  await rightClick(notes);
  await ctx.waitFor(row('/^Open$/'), { what: "a card's menu" });
  // the chat's pin and its project's read apart, worded alike, side by side (2026-12-14)
  out.cardMenu = await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(b => b.textContent)`);
  const pinAt = out.cardMenu.findIndex(text => text.startsWith('Pin this chat'));

  ctx.assert.ok(
    pinAt >= 0 && out.cardMenu[pinAt + 1].startsWith('Pin project '),
    `a card's menu: Pin this chat, then Pin project …: ${JSON.stringify(out.cardMenu)}`,
  );

  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // ---- a card held on the list brings no section up: nowhere to pin it there, only chats to fold into ----
  await ctx.settle();
  await lift(cache);
  await ctx.waitFor(`document.querySelector('#cdghost')`, { what: 'the ghost' });
  await ctx.sleep(200);
  out.held = { section: await head(), say: await ghost() };

  ctx.assert.deepEqual(
    out.held,
    { section: false, say: 'Drop it on another chat to fold it in · esc puts it back' },
    'no section comes up, and the ghost says only what there is',
  );

  const far = await ctx
    .evaluate(
      `JSON.stringify((r => [r.right + 200, r.top + 200])(document.querySelector('#slist').getBoundingClientRect()))`,
    )
    .then(JSON.parse);

  await mouse('mouseMoved', ...far);
  await mouse('mouseReleased', ...far, 0);
  await ctx.waitFor(`!document.querySelector('#cdghost')`, { what: 'let go' });
  await ctx.settle();

  // ---- the card's pin: under the pointer over the state glyph, faint, the moon and the ✓ 2 px apart; a click pins, the
  // card to the top of its lane, the pin on it at rest, filled, the list bar's pin counting it; again unpins, the card
  // back in its place ----
  const place = cid => ctx.evaluate(`[...document.querySelectorAll('#slist > .card')].indexOf(${card(cid)})`);

  // the Ready lane's cards as they stand, the lane's head first
  const ready = () =>
    ctx.evaluate(
      `(head => { const ids = []; for (let el = head?.nextElementSibling; el && !el.matches('.gsep.lane'); el = el.nextElementSibling) if (el.matches('.card')) ids.push(el.dataset.id); return ids; })(document.querySelector('#slist > .gsep.lane[data-lane="ready"]'))`,
    );

  const c0 = await rect(cache);
  const before = await place(cache);

  ctx.assert.ok(before > 0, 'not at the top before');

  await mouse('mouseMoved', c0.x + c0.width / 2, c0.y + c0.height / 2, 0);
  await ctx.settle();

  out.marks = await ctx
    .evaluate(
      `JSON.stringify((c => { const [p, z, a] = ['.ax.pin', '.ax.zz', '.act'].map(x => c.querySelector('.top ' + x).getBoundingClientRect()); return { seen: p.width > 0 && z.width > 0 && a.width > 0, gap: Math.round(a.left - z.right) }; })(${card(cache)}))`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(out.marks, { seen: true, gap: 2 }, 'the moon and the ✓ close together');

  ctx.assert.deepEqual(
    await pinPlace(cache),
    { over: true, line: true, filled: false, opacity: '0.5' },
    'the pin over the glyph, on the project’s line, a faint outline',
  );

  await ctx.shot('marks', { x: 0, y: Math.max(0, c0.y - 10), width: 460, height: c0.height + 20 });
  await ctx.evaluate(`${card(cache)}.querySelector('.ax.pin').click()`);
  await until(order, [cache], 'its pin pinned it');
  await mouse('mouseMoved', 5, 5, 0);
  await ctx.settle();

  out.pinned = {
    top: (await ready())[0] === cache,
    section: await head(),
    rest: await pinAtRest(cache),
    other: await pinAtRest(notes),
    bar: await bar(),
  };

  ctx.assert.deepEqual(
    out.pinned,
    { top: true, section: false, rest: true, other: false, bar: { n: '1', on: false, pressed: 'false' } },
    'pinned: its card atop its lane, the pin on it at rest and on no other, the bar counting it',
  );

  ctx.assert.deepEqual(
    await pinPlace(cache),
    { over: true, line: true, filled: true, opacity: '1' },
    'its pin at rest over the glyph, filled',
  );

  await ctx.shot('pinned-at-rest', { x: 0, y: 0, width: 460, height: 420 });
  await ctx.evaluate(`${card(cache)}.querySelector('.ax.pin').click()`);
  await until(order, [], 'again, unpinned');
  await ctx.waitFor(`!document.querySelector('#gbar .gpin')`, { what: 'the bar’s pin gone' });
  await until(() => place(cache), before, 'back in its place by its last word');

  // ---- a right-click pins; ⌥⌘I on the open chat, its properties saying so ----
  await menuRow(notes, '/^Pin this chat/');
  await until(order, [notes], 'the menu pinned it');

  const pinProp = () => ctx.evaluate(`document.querySelector('#props [data-val="pin"]')?.textContent`);

  const propsMenu = async () => {
    await ctx.evaluate(`document.querySelector('#props [data-val="pin"]').click()`);
    await ctx.waitFor(row('/^Unpin|^Pin/'), { what: 'the pin’s menu in the properties' });
    return ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(b => b.textContent)`);
  };

  await ctx.openChat(copy);
  await ctx.waitFor(`document.querySelector('#props [data-val="pin"]')`, { what: 'the properties' });
  ctx.assert.equal(await pinProp(), 'Not pinned', 'the properties say it is not pinned');
  await ctx.key('KeyI');
  await until(order, [notes, copy], '⌥⌘I put the open chat in, at the end');
  await until(pinProp, 'Pinned · 2nd of 2', 'the properties say where');

  out.titles = await ctx.evaluate(
    `[${card(notes)}, ${card(cache)}].map(c => Math.round(c.querySelector('.title').getBoundingClientRect().left))`,
  );

  ctx.assert.equal(out.titles[0], out.titles[1], 'a pinned title in line with every other row’s');
  ctx.assert.deepEqual(await server(), [notes, copy], 'the server keeps the order');

  // ---- ⌥⌘⇧↑ moves the open chat a place up, said to a reader ----
  await shiftKey('ArrowUp');
  await until(order, [copy, notes], 'a place up');
  out.said = await ctx.evaluate(`document.querySelector('#prioSay').textContent`);
  ctx.assert.equal(out.said, 'Checkout copy for 4.2, pinned, 1 of 2', 'the move said');
  await until(pinProp, 'Pinned · 1st of 2', 'the properties say where');

  // ---- the properties' pin: the card's rows, a move there; the Status menu has no pin of its own ----
  out.propsMenu = await propsMenu();

  ctx.assert.match(
    out.propsMenu.join('|'),
    /^Unpin this chat.*\|Move up.*\|Move down.*\|To the top.*\|To the bottom[^|]*\|Pin project /,
    'the card’s rows: the chat’s pin, its moves, its project’s pin',
  );

  await ctx.evaluate(`${row('/^Move down/')}.click()`);
  await until(order, [notes, copy], 'moved down from the properties');
  await until(pinProp, 'Pinned · 2nd of 2', 'and they say so');
  await propsMenu();
  await ctx.evaluate(`${row('/^Move up/')}.click()`);
  await until(order, [copy, notes], 'and up again');

  await ctx.shot(
    'props',
    await ctx
      .evaluate(
        `JSON.stringify((r => ({ x: r.x, y: r.y, width: r.width, height: 260 }))(document.querySelector('#props').getBoundingClientRect()))`,
      )
      .then(JSON.parse),
  );

  await ctx.evaluate(`document.querySelector('#props [data-val="status"]').click()`);
  await ctx.waitFor(row('/^Snooze/'), { what: 'the status menu' });
  ctx.assert.equal(await ctx.evaluate(`!!${row('/^(Pin|Unpin)/')}`), false, 'no pin in the Status menu');
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // ---- on the list the pinned lead their lane in your order; a reply moves none of them, and lands under them ----
  await until(async () => (await ready()).slice(0, 2), [copy, notes], 'the two pinned atop Ready, in your order');

  const land = (cid, file) =>
    appendFileSync(
      file,
      `${replyLines({ id: cid, cwd, text: 'More done.', at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const file = cid => ctx.evaluate(`window.peix.session(${JSON.stringify(cid)}).file`);

  land(notes, await file(notes));

  await ctx.waitFor(
    `window.peix.session(${JSON.stringify(notes)}).lastReplyAt > new Date(Date.now() - 10000).toISOString()`,
    { what: 'the reply in a pinned chat heard' },
  );

  await ctx.settle();
  ctx.assert.deepEqual((await ready()).slice(0, 2), [copy, notes], 'a reply moves no pinned card');
  land(cache, await file(cache));
  await until(async () => (await ready()).slice(0, 3), [copy, notes, cache], 'an unpinned reply lands under them');
  await ctx.settle();
  out.readyRows = await readyRows();

  ctx.assert.deepEqual(
    out.readyRows.slice(0, 3),
    [copy, notes, cache],
    'no line where the pinned end: their pins say it',
  );

  await ctx.shot('pinned-end', { x: 0, y: 0, width: 460, height: 420 });

  // ---- the list bar's pin: the pinned alone, in your order, the pin pressed, no chip, nothing held ----
  await ctx.evaluate(`${card(cache)}.querySelector('.ax.pin').click()`);
  await until(order, [copy, notes, cache], 'a third pinned, at the end');
  await ctx.evaluate(`document.querySelector('#gbar .gpin').click()`);
  await onlyOn(true);

  out.only = await ctx.evaluate(
    `({ cards: [...document.querySelectorAll('#slist > .card')].map(c => c.dataset.id), chip: !!document.querySelector('#gbar .gct[data-bar="filter"]'), n: document.querySelector('#gbar .gbn').textContent.trim(), quiet: !!document.querySelector('#sbLeft .mute') })`,
  );

  ctx.assert.deepEqual(
    { ...out.only, bar: await bar() },
    { cards: [copy, notes, cache], chip: false, n: '3', quiet: false, bar: { n: '3', on: true, pressed: 'true' } },
    'the pinned alone in your order, the bar’s pin pressed, no chip, no quiet on the status bar',
  );

  await until(
    sec,
    [
      [copy, 'Pinned, 1st of 3'],
      [notes, 'Pinned, 2nd of 3'],
      [cache, 'Pinned, 3rd of 3'],
    ],
    'each place said to a reader',
  );

  await ctx.shot('only', { x: 0, y: 0, width: 460, height: 360 });

  // + Filter's row says the same, and the key
  await ctx.evaluate(`document.querySelector('#gbar .gbb.add').click()`);
  await ctx.waitFor(row('/^Pinned only/'), { what: 'the Filter menu' });
  out.filterRow = await ctx.evaluate(`${row('/^Pinned only/')}.textContent`);
  ctx.assert.equal(out.filterRow, 'Pinned only⌥⌘Uonly the chats you pinned, in your order');
  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // it only filters: another chat's reply is heard as ever
  const posted = async (sid, kind) => {
    await ctx.evaluate(
      `window.peix.alert({ kind: '${kind}', sessionId: ${JSON.stringify(sid)}, project: 'x', title: 't', snippet: '' })`,
    );

    return ctx.evaluate(
      `(m => m && { quiet: m.quiet, kind: m.kind })(window.__posts.filter(m => m.type === 'alert').pop())`,
    );
  };

  const plain = ctx.fixture.chats[1].id;

  ctx.assert.deepEqual(await posted(plain, 'reply'), { quiet: false, kind: 'reply' }, 'nothing held');

  // ---- there, a drag: between two of its cards places; onto one's middle is Fold into… ----
  await lift(cache);
  const [r1, r2] = [await rect(copy), await rect(notes)];

  await mouse('mouseMoved', r1.x + r1.width / 2, r1.y + r1.height / 2);
  await ctx.sleep(80);
  out.onto = await ghost();
  ctx.assert.equal(out.onto, `Fold into “Checkout copy for 4.2”`, 'the middle of a card folds, as anywhere');
  await mouse('mouseMoved', r1.x + r1.width / 2, (r1.bottom + r2.top) / 2);
  await ctx.sleep(80);
  out.between = await ghost();
  ctx.assert.equal(out.between, 'To 2nd of 3 pinned', 'between two cards places it');
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#cdgap')`), true, 'a line says where');
  await ctx.shot('drag-between', { x: 0, y: 0, width: 460, height: 460 });
  await mouse('mouseReleased', r1.x + r1.width / 2, (r1.bottom + r2.top) / 2, 0);
  await until(order, [copy, cache, notes], 'let go between them, it is there');
  await ctx.waitFor(`!document.querySelector('#cdgap, #cdghost')`, { what: 'the line and the ghost gone' });

  // ---- the menu's rows: to the bottom, up ----
  await menuRow(copy, '/^To the bottom/');
  await until(order, [cache, notes, copy], 'to the bottom');
  await menuRow(copy, '/^Move up/');
  await until(order, [cache, copy, notes], 'a place up');

  // ---- ticked there: it stays, dimmed, the head counts it, Clear done takes it out ----
  await ctx.server.post(`api/sessions/${notes}/done`, { done: true });
  await ctx.waitFor(`${card(notes)}?.classList.contains('pdone')`, { what: 'the ticked card dimmed in its slot' });

  ctx.assert.deepEqual(
    (await sec()).map(slot => slot[0]),
    [cache, copy, notes],
    'it keeps its slot',
  );

  out.tally = await ctx.evaluate(
    `document.querySelector('#slist > .gsep.lane.prio').textContent.replace(/\\s+/g, ' ').trim()`,
  );

  ctx.assert.equal(out.tally, 'Pinned31 doneClear done', 'the head says so, its count beside its name');
  await ctx.shot('done', { x: 0, y: 0, width: 460, height: 460 });
  await ctx.evaluate(`document.querySelector('#slist > .gsep.lane.prio .clr').click()`);
  await until(order, [cache, copy], 'Clear done took it out');

  // ---- same height: every card there one height ----
  out.heights = await ctx.evaluate(
    `[...new Set([...document.querySelectorAll('#slist > .card:not(.asking)')].map(c => Math.round(c.getBoundingClientRect().height)))]`,
  );

  ctx.assert.equal(out.heights.length, 1, `every card one height: ${out.heights}`);

  // ---- the bar's pin again is every chat; ⌥⌘U the same, both ways ----
  await ctx.evaluate(`document.querySelector('#gbar .gpin').click()`);
  await onlyOn(false);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#slist > .card').length >= 4`), true, 'every chat');
  await ctx.key('KeyU');
  await onlyOn(true);
  await ctx.key('KeyU');
  await onlyOn(false);

  // ---- a reload keeps them, each pin on its card ----
  await ctx.reload();

  await ctx.waitFor(
    `${card(cache)} && ${card(copy)} && document.querySelector('#gbar .gpin')?.textContent.trim() === '2'`,
    {
      what: 'the pins after a reload',
    },
  );

  await ctx.settle();
  ctx.assert.deepEqual(await order(), [cache, copy], 'a reload keeps the order');
  ctx.assert.deepEqual([await pinAtRest(cache), await pinAtRest(copy)], [true, true], 'and the pins on the cards');
  await ctx.shot('kept', { x: 0, y: 0, width: 460, height: 460 });

  // ---- snoozed, a chat keeps its slot out of sight, the head saying so; awake, it is back in it ----
  await ctx.key('KeyU');
  await onlyOn(true);
  await ctx.server.post(`api/sessions/${cache}/snooze`, { until: new Date(Date.now() + 3_600_000).toISOString() });
  await until(async () => (await sec()).map(slot => slot[0]), [copy], 'snoozed, out of sight');

  out.zz = await ctx.evaluate(
    `document.querySelector('#slist > .gsep.lane.prio').textContent.replace(/\\s+/g, ' ').trim()`,
  );

  ctx.assert.match(out.zz, /\+1 snoozed/, 'the head says so');
  await ctx.server.post(`api/sessions/${cache}/snooze`, { undo: true });
  await until(async () => (await sec()).map(slot => slot[0]), [cache, copy], 'awake, back in its slot');
  await ctx.key('KeyU');
  await onlyOn(false);

  // ---- a full head on the narrowest list: one asking, one clauding, one ticked — the count beside the name, the
  // tally cut short first, Clear done whole inside the head's box and on top ----
  const sleeps = Array.from({ length: 2 }, () => spawn('sleep', ['120'], { stdio: 'ignore' }));

  try {
    const [asker, worker] = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Rotate the signing keys',
        prompt: 'Rotate them',
        reply: 'On it.',
        at: ago(20),
        live: {
          pid: sleeps[0].pid,
          startedAt: Date.now() - 600_000,
          status: 'waiting',
          waitingFor: 'permission prompt',
        },
      },
      {
        cwd,
        title: 'Run the load test',
        prompt: 'Go',
        reply: 'Starting.',
        at: ago(10),
        live: { pid: sleeps[1].pid, startedAt: Date.now() - 600_000, status: 'busy' },
        lines: chatId => toolLines({ id: chatId, cwd, name: 'Bash', input: { command: 'npm run load' }, at: ago(1) }),
      },
    ]).chats.map(chat => chat.id);

    await ctx.waitFor(
      `${card(asker)}?.classList.contains('asking') && ${card(worker)}?.classList.contains('working')`,
      {
        what: 'the asking and the clauding cards',
      },
    );

    for (const cid of [asker, worker]) await ctx.evaluate(`${card(cid)}.querySelector('.ax.pin').click()`);
    await until(order, [cache, copy, asker, worker], 'both pinned, at the end');

    // a lane's head on the whole list, to hold the section's against
    const laneGap = await ctx.evaluate(
      `(h => h.querySelector('b').getBoundingClientRect().left - h.querySelector('.ln').getBoundingClientRect().right)(document.querySelector('#slist > .gsep.lane[data-lane="ready"]'))`,
    );

    await ctx.key('KeyU');
    await onlyOn(true);
    await ctx.server.post(`api/sessions/${copy}/done`, { done: true });
    await ctx.waitFor(`${card(copy)}?.classList.contains('pdone')`, { what: 'the ticked one in its slot' });
    await ctx.evaluate(`document.querySelector('#sessions').style.width = '300px'`);
    await ctx.settle();

    out.head = await ctx
      .evaluate(
        `JSON.stringify((h => { const gap = head => head.querySelector('b').getBoundingClientRect().left - head.querySelector('.ln').getBoundingClientRect().right; const box = h.getBoundingClientRect(); const [ln, n, tally, clr] = ['.ln', 'b', '.tally', '.clr'].map(sel => h.querySelector(sel)); const btn = clr.getBoundingClientRect(); const at = document.elementFromPoint(btn.left + btn.width / 2, btn.top + btn.height / 2); return { tally: tally.textContent, cut: tally.scrollWidth > tally.clientWidth, beside: n.previousElementSibling === ln && Math.abs(gap(h) - ${laneGap}) < 1, inside: btn.left >= box.left && btn.right <= box.right && btn.top >= box.top && btn.bottom <= box.bottom, whole: clr.scrollWidth <= clr.clientWidth && btn.width > 0, onTop: at === clr || clr.contains(at), text: clr.textContent }; })(document.querySelector('#slist > .gsep.lane.prio')))`,
      )
      .then(JSON.parse);

    ctx.assert.deepEqual(
      out.head,
      {
        tally: '1 asking · 1 clauding · 1 done',
        cut: true,
        beside: true,
        inside: true,
        whole: true,
        onTop: true,
        text: 'Clear done',
      },
      'the head on a narrow list',
    );

    await ctx.shot('head-narrow', { x: 0, y: 0, width: 420, height: 380 });
    await ctx.evaluate(`document.querySelector('#slist > .gsep.lane.prio .clr').click()`);
    await until(order, [cache, asker, worker], 'Clear done, pressed there');
    await until(server, [cache, asker, worker], 'and the server has it'); // before the PUT below, or it lands over it

    // ---- an answer later than a newer order: the newer one stays ----
    await ctx.evaluate(
      `(real => { window.fetch = async (url, init) => { const answer = await real(url, init); if (init?.method === 'PUT' && String(url).includes('/api/priority')) { window.fetch = real; window.heldAnswer = true; await new Promise(done => (window.letAnswer = done)); setTimeout(() => (window.answerRead = true), 200); } return answer; }; })(window.fetch)`,
    );

    await ctx.evaluate(`${card(worker)}.querySelector('.ax.pin').click()`);
    await ctx.waitFor(`window.heldAnswer`, { what: 'the unpin, its answer held' });

    // ---- none pinned: the pinned alone says so, and how to pin one ----
    await ctx.server.api('api/priority', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [] }),
    });

    await ctx.waitFor(`document.querySelector('#slist > .gsep.pempty')`, { what: 'the empty place' });

    await ctx.evaluate(`window.letAnswer()`);
    await ctx.waitFor(`window.answerRead`, { what: 'the late answer, read' });
    ctx.assert.deepEqual(await order(), [], 'a late answer does not bring the pins back');

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#slist > .gsep.pempty').textContent`),
      'Nothing pinned — ⌥⌘U shows every chat again, then a card’s pin or ⌥⌘I pins one',
    );
  } finally {
    for (const sleeper of sleeps) sleeper.kill();
  }

  return out;
}
