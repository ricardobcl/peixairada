// Pinned (2026-11-24, round XXX; Top priority till 2026-11-25). What this checks, on compact cards at same height (the
// owner's board): no switch, a board saved with it off too, and no section while none is pinned; a card held brings it
// up empty, a place to drop, gone again when the card is let go elsewhere; dropped there, a right-click, ⌥⌘I and a
// card's pin put chats in it, each place said to a reader and no number pushing a title out of line, the properties
// saying where and moving it, a chat's pin and its project's worded alike side by side (2026-12-14); the pin, the moon
// and the ✓ 2 px apart under the pointer; ⌥⌘⇧↑ and the menu's rows move one, each move said to a reader; a reply in one
// moves nothing in it, while the same reply outside it climbs its lane; a drag between two of its cards places, onto a
// card's middle it folds, as anywhere; a chat ticked in it stays, dimmed, and Clear done takes it out; ⌥⌘U or the
// rail's Pinned, there while something is, is the section alone, the place pressed and the list bar's chip saying the
// others are quiet, its × or the place the way back; a reload keeps it. The head reads as a lane's, its count by its
// name; on the narrowest list, with a chat asking, one clauding and one ticked, its tally gives way and Clear done
// stays whole (2026-12-14).
import { spawn } from 'node:child_process';
import { appendFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';

export const meta = {
  server: true,
  fixture: 'auto',
  // a board saved while the section had a switch, and it off
  prefs: { cards: 'compact', cardsEven: true, lanesShut: ['done', 'idle', 'snoozed'], prio: false },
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

  // ---- no switch (2026-12-14): a board saved with it off has pins all the same, the key swept; none pinned no section ----
  ctx.assert.deepEqual(
    await ctx.evaluate(
      `['prio' in window.peix.prefs(), !!document.querySelector('#prioOn'), 'prio' in JSON.parse(localStorage.getItem('peixairada-prefs'))]`,
    ),
    [false, false, false],
    'no switch, and the old key gone from the saved prefs',
  );

  ctx.assert.equal(await head(), false, 'none pinned, no section');

  const railPin = () =>
    ctx.evaluate(
      `(b => ({ hidden: b.hidden, pressed: b.getAttribute('aria-pressed'), lit: getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)', name: b.getAttribute('aria-label').split(' ·')[0] }))(document.querySelector('#rail [data-place="pinned"]'))`,
    );

  ctx.assert.equal((await railPin()).hidden, true, 'nor a Pinned place on the rail');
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

  // ---- a card held: the section comes up empty, a place to drop; let go elsewhere, it goes ----
  await lift(cache);
  await ctx.waitFor(`document.querySelector('#slist > .gsep.pempty')`, { what: 'the empty section, a card held' });

  const far = await ctx
    .evaluate(
      `JSON.stringify((r => [r.right + 200, r.top + 200])(document.querySelector('#slist').getBoundingClientRect()))`,
    )
    .then(JSON.parse);

  await mouse('mouseMoved', ...far);
  await mouse('mouseReleased', ...far, 0); // out of the list, on the chat's column

  await ctx.waitFor(`!document.querySelector('#slist > .gsep.lane.prio, #cdghost')`, {
    what: 'let go elsewhere, the section gone',
  });

  await ctx.settle();
  await lift(notes);
  await ctx.waitFor(`document.querySelector('#slist > .gsep.pempty')`, { what: 'the empty section again' });
  await ctx.sleep(400);

  const emptyRect = await ctx
    .evaluate(`JSON.stringify(document.querySelector('#slist > .gsep.pempty').getBoundingClientRect())`)
    .then(JSON.parse);

  await mouse('mouseMoved', emptyRect.x + emptyRect.width / 2, emptyRect.y + emptyRect.height / 2);
  await ctx.sleep(80);

  out.empty = await ctx.evaluate(
    `(l => ({ first: l.firstElementChild?.matches('.gsep.lane.prio'), drop: l.querySelector('.gsep.pempty')?.textContent }))(document.querySelector('#slist'))`,
  );

  out.empty.say = await ghost();

  ctx.assert.deepEqual(
    out.empty,
    { first: true, drop: 'Drop a card here to pin it — or click its pin', say: 'Pin it, 1st' },
    'the section heads the list, empty, and takes the drop',
  );

  await ctx.shot('empty', { x: 0, y: 0, width: 460, height: 420 });
  await mouse('mouseReleased', emptyRect.x + emptyRect.width / 2, emptyRect.y + emptyRect.height / 2, 0);
  await until(order, [notes], 'dropped there, pinned');
  await ctx.waitFor(`!document.querySelector('#slist > .gsep.pempty, #cdghost')`, { what: 'the empty line gone' });

  // ---- the card's pin: under the pointer beside the moon and the ✓, 2 px apart; a click pins, again unpins ----
  const c0 = await rect(cache);

  await mouse('mouseMoved', c0.x + c0.width / 2, c0.y + c0.height / 2, 0);
  await ctx.settle();

  out.marks = await ctx
    .evaluate(
      `JSON.stringify((c => { const [p, z, a] = ['.ax.pin', '.ax.zz', '.act'].map(x => c.querySelector('.top ' + x).getBoundingClientRect()); return { seen: p.width > 0 && z.width > 0 && a.width > 0, gaps: [Math.round(z.left - p.right), Math.round(a.left - z.right)] }; })(${card(cache)}))`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(out.marks, { seen: true, gaps: [2, 2] }, 'the three marks close together');
  await ctx.shot('marks', { x: 0, y: Math.max(0, c0.y - 10), width: 460, height: c0.height + 20 });
  await ctx.evaluate(`${card(cache)}.querySelector('.ax.pin').click()`);
  await until(order, [notes, cache], 'its pin pinned it');
  await ctx.evaluate(`${card(cache)}.querySelector('.ax.pin').click()`);
  await until(order, [notes], 'again, unpinned');
  await mouse('mouseMoved', 5, 5, 0);

  // ---- ⌥⌘I on the open chat, its properties saying so ----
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

  await until(
    sec,
    [
      [notes, 'Pinned, 1st of 2'],
      [copy, 'Pinned, 2nd of 2'],
    ],
    'in that order in the section, each place said to a reader',
  );

  out.titles = await ctx.evaluate(
    `[${card(notes)}, ${card(cache)}].map(c => Math.round(c.querySelector('.title').getBoundingClientRect().left))`,
  );

  ctx.assert.equal(out.titles[0], out.titles[1], 'a pinned title in line with every other row’s');

  ctx.assert.deepEqual(await server(), [notes, copy], 'the server keeps the order');

  // ---- ⌥⌘⇧↑ moves the open chat's card up, said to a reader ----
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

  // ---- a reply moves nothing in it; the same reply outside climbs its lane ----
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
    { what: 'the reply in the section heard' },
  );

  await ctx.settle();

  ctx.assert.deepEqual(
    (await sec()).map(slot => slot[0]),
    [copy, notes],
    'its slot holds',
  );

  land(cache, await file(cache));

  await ctx.waitFor(
    `${card(cache)} && [...document.querySelectorAll('#slist > .card:not(.inprio)')][0] === ${card(cache)}`,
    { what: 'the reply outside it at the top of its lane' },
  );

  // ---- a drag: between two of its cards places; onto one's middle is Fold into… ----
  await lift(cache);
  const [r1, r2] = [await rect(copy), await rect(notes)];

  await mouse('mouseMoved', r1.x + r1.width / 2, r1.y + r1.height / 2);
  await ctx.sleep(80);
  out.onto = await ghost();
  ctx.assert.equal(out.onto, `Fold into “Checkout copy for 4.2”`, 'the middle of a card folds, as anywhere');
  await mouse('mouseMoved', r1.x + r1.width / 2, (r1.bottom + r2.top) / 2);
  await ctx.sleep(80);
  out.between = await ghost();
  ctx.assert.equal(out.between, 'Pin it, 2nd', 'between two cards places it');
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

  // ---- ticked in it: it stays, dimmed, the head counts it, Clear done takes it out ----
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

  // ---- same height: a card in the section is as tall as one outside ----
  out.heights = await ctx.evaluate(
    `[...new Set([...document.querySelectorAll('#slist > .card:not(.asking)')].map(c => Math.round(c.getBoundingClientRect().height)))]`,
  );

  ctx.assert.equal(out.heights.length, 1, `every card one height: ${out.heights}`);

  // ---- Focus: the rail's Pinned, there now, or ⌥⌘U — the section alone, the bar's chip and the place saying so ----
  out.railOff = await railPin();

  ctx.assert.deepEqual(
    out.railOff,
    {
      hidden: false,
      pressed: 'false',
      lit: false,
      name: 'Pinned — only the chats you pinned, the others quiet but for their questions',
    },
    'a place on the rail, not pressed',
  );

  await ctx.key('KeyU');
  await ctx.settle();

  out.focus = await ctx.evaluate(
    `(c => ({ cards: [...document.querySelectorAll('#slist > .card')].map(c => c.dataset.id), chip: c.textContent, name: c.querySelector('.gcn').textContent, whole: c.querySelector('.gcn').scrollWidth <= c.querySelector('.gcn').clientWidth, bell: !!c.querySelector('svg'), n: document.querySelector('#gbar .gbn').textContent.trim() }))(document.querySelector('#gbar .gct[data-bar="filter"]'))`,
  );

  ctx.assert.deepEqual(
    out.focus,
    { cards: [cache, copy], chip: 'Pinned, the others quiet', name: 'Pinned', whole: true, bell: true, n: '2' },
    'the section alone, the chip whole, its bell struck through said in words',
  );

  out.railOn = await railPin();
  ctx.assert.deepEqual([out.railOn.pressed, out.railOn.lit], ['true', true], 'the rail’s Pinned pressed and lit');
  ctx.assert.match(out.railOn.name, /^Pinned — on:/, 'and its name says so');
  await ctx.shot('focus', { x: 0, y: 0, width: 460, height: 360 });

  // + Filter's row says the same, and the key
  await ctx.evaluate(`document.querySelector('#gbar .gbb.add').click()`);
  await ctx.waitFor(row('/^Pinned only/'), { what: 'the Filter menu' });
  out.filterRow = await ctx.evaluate(`${row('/^Pinned only/')}.textContent`);

  ctx.assert.equal(
    out.filterRow,
    'Pinned only⌥⌘Uonly the chats you pinned, in your order — the others quiet but for their questions',
  );

  await ctx.evaluate(`document.querySelector('#ctxm').close()`);

  // the rest is quiet as when fishing, but a question still rings; the section's own alerts as ever
  const posted = async (sid, kind) => {
    await ctx.evaluate(
      `window.peix.alert({ kind: '${kind}', sessionId: ${JSON.stringify(sid)}, project: 'x', title: 't', snippet: '' })`,
    );

    return ctx.evaluate(
      `(m => m && { quiet: m.quiet, kind: m.kind })(window.__posts.filter(m => m.type === 'alert').pop())`,
    );
  };

  const plain = ctx.fixture.chats[1].id;

  out.hush = {
    out: await posted(plain, 'reply'),
    ask: await posted(plain, 'needs-input'),
    in: await posted(cache, 'reply'),
  };

  ctx.assert.deepEqual(
    out.hush,
    {
      out: { quiet: true, kind: 'reply' },
      ask: { quiet: false, kind: 'needs-input' },
      in: { quiet: false, kind: 'reply' },
    },
    'out of the section held, its questions and the section heard',
  );

  // the rail's Pinned again is every chat; pressed once more it is Focus, and the chip's × lets it go
  const everyChat = () =>
    ctx.evaluate(
      `document.querySelectorAll('#slist > .card').length >= 4 && !document.querySelector('#gbar .gct[data-bar="filter"]') && document.querySelector('#rail [data-place="pinned"]').getAttribute('aria-pressed') === 'false'`,
    );

  await ctx.evaluate(`document.querySelector('#rail [data-place="pinned"]').click()`);
  await ctx.settle();
  ctx.assert.equal(await everyChat(), true, 'the rail’s Pinned again: every chat');
  await ctx.evaluate(`document.querySelector('#rail [data-place="pinned"]').click()`);
  await ctx.waitFor(`window.peix.prefs().listFilter === 'prio'`, { what: 'Focus from the rail' });
  await ctx.evaluate(`document.querySelector('#gbar .gcx[data-x="filter"]').click()`);
  await ctx.settle();
  ctx.assert.equal(await everyChat(), true, 'the chip’s ×: every chat again');

  // ---- a reload keeps it ----
  await ctx.reload();

  await ctx.waitFor(`document.querySelectorAll('#slist > .card.inprio').length === 2`, {
    what: 'the section after a reload',
  });

  ctx.assert.deepEqual(
    (await sec()).map(slot => slot[0]),
    [cache, copy],
    'a reload keeps it',
  );

  await ctx.shot('kept', { x: 0, y: 0, width: 460, height: 460 });

  // ---- snoozed, a chat keeps its slot out of sight, the head saying so; awake, it is back in it ----
  await ctx.server.post(`api/sessions/${cache}/snooze`, { until: new Date(Date.now() + 3_600_000).toISOString() });
  await until(async () => (await sec()).map(slot => slot[0]), [copy], 'snoozed, out of sight');

  out.zz = await ctx.evaluate(
    `document.querySelector('#slist > .gsep.lane.prio').textContent.replace(/\\s+/g, ' ').trim()`,
  );

  ctx.assert.match(out.zz, /\+1 snoozed/, 'the head says so');
  await ctx.server.post(`api/sessions/${cache}/snooze`, { undo: true });
  await until(async () => (await sec()).map(slot => slot[0]), [cache, copy], 'awake, back in its slot');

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
    await ctx.server.post(`api/sessions/${copy}/done`, { done: true });
    await ctx.waitFor(`${card(copy)}?.classList.contains('pdone')`, { what: 'the ticked one in its slot' });
    await ctx.evaluate(`document.querySelector('#sessions').style.width = '300px'`);
    await ctx.settle();

    out.head = await ctx
      .evaluate(
        `JSON.stringify((h => { const gap = head => head.querySelector('b').getBoundingClientRect().left - head.querySelector('.ln').getBoundingClientRect().right; const box = h.getBoundingClientRect(); const [ln, n, tally, clr] = ['.ln', 'b', '.tally', '.clr'].map(sel => h.querySelector(sel)); const btn = clr.getBoundingClientRect(); const at = document.elementFromPoint(btn.left + btn.width / 2, btn.top + btn.height / 2); return { tally: tally.textContent, cut: tally.scrollWidth > tally.clientWidth, beside: n.previousElementSibling === ln && Math.abs(gap(h) - gap(document.querySelector('#slist > .gsep.lane[data-lane="ready"]'))) < 1, inside: btn.left >= box.left && btn.right <= box.right && btn.top >= box.top && btn.bottom <= box.bottom, whole: clr.scrollWidth <= clr.clientWidth && btn.width > 0, onTop: at === clr || clr.contains(at), text: clr.textContent }; })(document.querySelector('#slist > .gsep.lane.prio')))`,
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
  } finally {
    for (const sleeper of sleeps) sleeper.kill();
  }

  return out;
}
