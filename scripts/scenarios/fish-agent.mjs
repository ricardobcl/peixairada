// The status bar's fish as an agent (2026-12-24, Settings › General › The fish), on the made-up GitHub of scripts/pr-desk.mjs.
// What this checks: nothing of it while it is switched off; on, who has waited on you said once, in the lane, never as you
// type nor over a dialog, and counted on the bar, not in red. Its box over the list's foot (its rows, 2026-12-27), at the
// list's narrowest, as it comes and wide, and in a short window: three other chats that ask, the newest first, a button each and one solid at
// most, one row for the reviews, the rest unfolded in it; a row unfolded by a press on it,
// the code its question is about in it; one place a stuck PR's; a yes and a word for a PR gone into
// their chats and counted, the row going with a word and the next taking its place (where presses go: fish-press.mjs); what the server refuses said in the
// row; a change of its height eased, its foot still; and small, with one sentence, when nothing waits. Esc, a press
// elsewhere, its × and the launcher's row for it, the keys back where they were, also where a press takes them from
// everything (WebKit), a draft kept. The talk: the rows folded into its sentence, a question answered, what it names a
// press from it, words for a chat sent by a press alone, one too long not asked and none of it lost, an answer with the
// box shut said by the bar, Start over and its Undo, and yesterday's as one line. WebGL is taken away here, so the fish
// keeps its pixels; alive, it is fish-alive.mjs. What it says as you come back is while-out.mjs's.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { makeFixture, prLinkLine, replyLines } from '../fixture.mjs';
import { deskBoard, prUrl } from '../pr-desk.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const desk = deskBoard({
  setup: { fish: null },
  env: { DESK_MS: '1000', FISH_WAITED_MS: '0', FISH_TICK_MS: '300', REGISTRY_POLL_MS: '500' },
});

const ago = minutes => new Date(Date.now() - minutes * 60_000);

const LONG =
  'Shall I open the PR now, with the index made while the table is in use, so that no export waits on it, and drop the old one a week from then?';

const AMOUNTS = 'Round amounts the same way everywhere'; // the chat of a PR whose checks fail

// the plan's use, as the server would say it: no page asks for it here
const USAGE = `(real => { window.fetch = (url, more) => String(url).includes('/api/usage') ? Promise.resolve(new Response(JSON.stringify({ windows: [{ key: 'seven_day', label: 'week · all models', percent: 40, resetsAt: new Date(Date.now() + 9e7).toISOString() }], other: [], fetchedAt: new Date().toISOString() }), { headers: { 'content-type': 'application/json' } })) : real(url, more); })(window.fetch)`;

export const meta = { ...desk.meta, fixture: 'auto', fake: true, size: [1440, 900] };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const open = () => run(`!document.querySelector('#fishBox').hidden`);
  const focus = () => run(`document.activeElement?.id || document.activeElement?.className || ''`);
  const act = (name, at = '') => click(`#fishBox ${at} [data-fb="${name}"]`);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);

  /** A press as the mouse makes it, which moves the keys where a click() alone moves none. */
  const press = async selector => {
    const at = await read(
      `(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    }
  };

  /** Its rows as they stand: the chat's title, what it says, its buttons. */
  const rows = () =>
    read(
      `[...document.querySelectorAll('#fishBox .fbrow')].map(row => ({ title: row.querySelector('.fbwho').textContent, says: [...row.querySelectorAll('.fbhead .fbq')].map(one => one.textContent).join(' / '), btns: [...row.querySelectorAll('.btn')].map(one => one.textContent), open: row.classList.contains('open') }))`,
    );

  const rowOf = title =>
    run(
      `[...document.querySelectorAll('#fishBox .fbrow')].find(row => row.querySelector(row.dataset.id ? '.fbwho' : '.fbq').textContent === ${JSON.stringify(title)})?.dataset.key`,
    ).then(key => `.fbrow[data-key="${key}"]`);

  const noWebGL = () =>
    run(
      `(get => { HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return kind === 'webgl2' ? null : get.call(this, kind, ...more); }; })(HTMLCanvasElement.prototype.getContext)`,
    );

  const answers = (reads, more = {}) =>
    writeFileSync(ctx.server.env.FAKEREADER_FILE, JSON.stringify({ reads, ...more }));

  const type = (key, more = {}) =>
    ctx
      .send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key,
        code: key,
        windowsVirtualKeyCode: { Escape: 27, Enter: 13 }[key],
        ...more,
      })
      .then(() => ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key }));

  const ask = async words => {
    await run(`document.querySelector('#fishAsk').focus()`);
    await ctx.send('Input.insertText', { text: words });
    await type('Enter', { text: '\r' });
  };

  const answered = words =>
    ctx.waitFor(
      `document.querySelector('#fishBox .fbm.fish:last-child:not(.wait) p')?.textContent === ${JSON.stringify(words)}`,
      {
        what: `the answer “${words}”`,
        timeout: 15_000,
      },
    );

  // ---- off: the fish only swims
  await ctx.waitFor(`document.querySelector('#sbSwim .swimmer')`, { what: 'the fish' });
  assert.equal(await run(`!!document.querySelector('#sbSwim .fhit')`), false);
  await run(`document.querySelector('#sbSwim .swimmer').click()`);
  assert.equal(await open(), false, 'off, a press on it opens nothing');

  // …and there is no WebGL here
  await noWebGL();

  // ---- on, as Settings does it: the line waits for the dialog to go
  await run(`document.querySelector('#rail [data-code="Comma"]').click()`);
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  assert.equal(await text('#fishRow b'), 'The fish has what waits on you');
  await run(`document.querySelector('#fishOn').click()`);

  await ctx.waitFor(`/2\\s(?:PRs|reviews)/.test(document.querySelector('#sbar').textContent)`, {
    what: 'the two reviews counted',
    timeout: 20_000,
  });

  assert.equal(
    await run(`document.querySelector('#fishPrs').checked && document.querySelector('#fishBack').checked`),
    true,
  );

  await ctx.sleep(3500);
  assert.equal(await run(`!!document.querySelector('.fline')`), false, 'nothing said over a dialog');
  await run(`document.querySelector('#settings').close()`);

  // …nor while you type, though it is due: it looks again every three seconds
  for (let second = 0; second < 5; second++) {
    await type('Shift');
    await ctx.sleep(1000);

    assert.equal(
      await run(`!!document.querySelector('.fline')`),
      false,
      `nothing said as you type, ${second + 1} s on`,
    );
  }

  // …then said, whatever the day: with no wait asked for (FISH_WAITED_MS), its hours are all of them
  await ctx.waitFor(`document.querySelector('.fline')`, { what: 'its line', timeout: 9000 });
  assert.match(await text('.fline'), /^(joel|priya) has waited on .+, (joel|priya) on /);
  await ctx.settle();
  await ctx.shot('line');
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: USAGE });
  await ctx.reload();
  await noWebGL();
  await ctx.waitFor(`document.querySelector('.fhit')`, { what: 'it after a reload' });
  await ctx.sleep(3500);
  assert.equal(await run(`!!document.querySelector('.fline')`), false, 'said once, over a reload too');

  // ---- nothing but the reviews waits: they are its sentence, a press each, and there is no more to it
  await run(`document.querySelector('.fhit').focus()`);
  await press('.fhit');
  assert.equal(await open(), true);
  assert.equal(await focus(), 'fishAsk', 'the keys in it');
  assert.match(await text('#fishFirst'), /^2 reviews wait on you/);
  assert.deepEqual(await rows(), []);
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbone').length`), 2);
  await ctx.settle();
  await ctx.shot('reviews');
  await type('Escape');
  assert.equal(await focus(), 'fhit', 'Esc: the keys back on what had them');

  // ---- a full morning: five chats ask, one PR of yours is stuck, and one of the five is in front
  const cwd = tmpDir('peix-acme-');
  const pr = key => id => [prLinkLine({ id, url: prUrl(key), at: ago(300) })];

  const [retry, index, budget, hooks, amounts, front] = makeFixture(
    ctx.fixture.dir,
    [
      {
        title: 'Retry a failed export',
        reply:
          'Mara is right on both: I changed `__init__.py`, and the **tests pass**. This is what goes:\n\n```sh\ngit push origin retry # `__init__.py`\n```\n\nWant me to push it?',
        at: ago(6),
      },
      { title: 'Index the ledger', reply: `It takes 40 s on a copy.\n\n${LONG}`, at: ago(19) },
      { title: 'Approve the retry budget', reply: 'It holds up.\n\nWant me to approve it?', at: ago(33) },
      {
        title: 'Move webhooks',
        reply: 'SQS costs less, and Redis is there already.\n\nWhich of the two do you want?',
        at: ago(48),
      },
      {
        title: AMOUNTS,
        reply: 'One function rounds now.',
        at: ago(95),
        lines: pr('acme/alpha#40'),
      },
      { title: 'Rename the job', reply: 'It is renamed.\n\nShould I push it?', at: ago(2) },
    ].map(chat => ({ cwd, prompt: chat.title.toLowerCase(), ...chat })),
  ).chats;

  await ctx.waitFor(
    `${JSON.stringify([retry.id, index.id, budget.id, front.id])}.every(id => peix.session(id)?.foot?.ask) && peix.session('${amounts.id}')?.prs?.[0]?.step?.k === 'fix'`,
    { what: 'who asks, and the PR read', timeout: 20_000 },
  );

  await ctx.openChat(front.id);

  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ uses: true }),
  });

  await run(`document.querySelector('.fhit').focus()`);
  await press('.fhit');
  await ctx.settle();

  assert.match(
    await text('#fishFirst'),
    /^4 other chats ask you3 only need a yes · 1 PR needs you$/,
    'and the one in front, at its foot',
  );

  // ---- the list away: over the chat, clear of the row that says what it asks
  const list = () => run(`document.querySelector('#rail [data-rail="list"]').click()`);

  await list();
  await ctx.settle();

  assert.ok(
    await run(
      `document.querySelector('#waitline').offsetHeight > 0 && document.querySelector('#fishBox').getBoundingClientRect().bottom <= document.querySelector('#waitline').getBoundingClientRect().top`,
    ),
    'what the chat in front asks is not under it',
  );

  await list();
  await ctx.settle();

  assert.deepEqual(await rows(), [
    { title: 'Retry a failed export', says: 'Want me to push it?', btns: ['Yes'], open: false },
    { title: 'Index the ledger', says: LONG, btns: ['Yes'], open: false },
    { title: AMOUNTS, says: 'alpha#40: checks failing', btns: ['Fix it'], open: false },
    { title: 'priya, joel', says: '2 reviews wait', btns: ['Review'], open: false },
  ]);

  assert.equal(await text('#fishBox .fbfoot'), '2 more chats');

  // …at the list's narrowest, as it comes and wide: inside the list, its words clear of the fish, nothing cut at a side,
  // and every question whole
  for (const width of [300, 372, 440]) {
    await run(`document.querySelector('#sessions').style.width = '${width}px'`);
    await ctx.settle();

    const at = await read(
      `(({ box, list, bar, words, wide, solid, cut, over }) => ({ in: box.left >= list.left && box.right <= list.right, foot: box.bottom <= bar.top, half: box.height <= Math.max(280, list.height / 2) + 1, words: words.left - box.left, wide, solid, cut, over }))({ box: document.querySelector('#fishBox').getBoundingClientRect(), list: document.querySelector('#sessions').getBoundingClientRect(), bar: document.querySelector('#sbar').getBoundingClientRect(), words: document.querySelector('#fishFirst b').getBoundingClientRect(), wide: document.querySelector('#fishBox').offsetWidth, solid: document.querySelectorAll('#fishBox .btn.main:not(:disabled)').length, cut: [...document.querySelectorAll('#fishBox .fbq.asks, #fishBox .fbwaits')].some(el => el.scrollHeight > el.clientHeight + 1), over: [...document.querySelectorAll('#fishBox, #fishBox .fbwaits, #fishBox .fbrow, #fishBox .fbfoot, #fishBox .fbtop')].filter(el => el.scrollWidth > el.clientWidth).map(el => el.className || el.id) })`,
    );

    assert.deepEqual(
      { ...at, words: at.words >= 110 },
      {
        in: true,
        foot: true,
        half: true,
        words: true,
        wide: Math.min(460, width - 16),
        solid: 0,
        cut: false,
        over: [],
      },
      `${width} px: ${JSON.stringify(at)}`,
    );

    await ctx.shot(`full-${width}`);
  }

  await run(`document.querySelector('#sessions').style.width = '372px'`);
  await ctx.settle();

  // …and in a short window as many rows as stand whole
  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1100,
    height: 700,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.waitFor(`document.querySelectorAll('#fishBox .fbrow').length === 3`, { what: 'two chats and the reviews' });
  await ctx.settle();
  assert.equal(await text('#fishBox .fbfoot'), '3 more chats');
  assert.equal((await rows())[1].title, AMOUNTS, 'one of the two is the PR’s');

  assert.equal(
    await run(`(box => box.scrollHeight > box.clientHeight)(document.querySelector('#fishBox .fbwaits'))`),
    false,
    'none cut',
  );

  await ctx.shot('short');
  await ctx.send('Emulation.clearDeviceMetricsOverride');
  await ctx.waitFor(`document.querySelectorAll('#fishBox .fbrow').length === 4`, { what: 'the three again' });
  await ctx.settle();

  // ---- a row, pressed anywhere, unfolds: what it had said before it asked; the keys stay where they are
  const first = await rowOf('Retry a failed export');

  /** One change of its height: how long it eases for, and how far its foot and its water strayed from their places. */
  const eased = js =>
    run(
      `(async () => { const box = document.querySelector('#fishBox'), foot = box.getBoundingClientRect().bottom, was = box.offsetHeight; ${js}; const eases = () => box.getAnimations({ subtree: true }).filter(one => one.effect.getKeyframes().some(frame => frame.height)); const ms = eases()[0]?.effect.getTiming().duration; let off = 0; while (eases().length) { await new Promise(requestAnimationFrame); const now = box.getBoundingClientRect(); off = Math.max(off, Math.abs(now.bottom - foot), Math.abs(now.top - box.querySelector('.fbtop').getBoundingClientRect().top)); } return JSON.stringify({ ms, off, by: box.offsetHeight - was }); })()`,
    ).then(JSON.parse);

  await press(`#fishBox ${first} .fbq`);
  await ctx.waitFor(`document.querySelector('#fishBox .fbmore p')`, { what: 'what it said before' });

  assert.deepEqual(
    await read(
      `[...document.querySelectorAll('#fishBox .fbmore p > *')].map(part => [part.localName, part.textContent])`,
    ),
    [
      ['span', 'Mara is right on both: I changed __init__.py, and the tests pass. This is what goes:'],
      ['code', 'git push origin retry # `__init__.py`'],
    ],
    'its code as it was written',
  );

  assert.equal(await run(`document.querySelector('#fishBox ${first} .fbhead').getAttribute('aria-expanded')`), 'true');
  assert.deepEqual((await rows())[0].btns, ['Yes'], 'still the one button');
  assert.equal(await focus(), 'fishAsk');
  await ctx.settle();
  await ctx.shot('unfolded');

  const back = await eased(`document.querySelector('#fishBox ${first} .fbhead').click()`);

  assert.ok(back.ms > 0 && back.ms < 200, `it eases in ${back.ms} ms`);
  assert.ok(back.by < -30, `${back.by} px smaller`);
  assert.ok(back.off <= 1.5, `its foot still, its water on its top: ${back.off} px off`);
  assert.equal((await rows())[0].open, false, 'pressed again, folded');

  // ---- Yes: into the chat, said in the row, which goes; the next one takes its very place
  const told = chat =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('"type":"user"'))
      .map(line => JSON.parse(line).message.content)
      .map(words => (typeof words === 'string' ? words : words.map(block => block.text).join('')))
      .at(-1);

  await ctx.sleep(400); // it folded: a press as the rows move answers nobody
  await press(`#fishBox ${first} [data-fb="say"]`);

  // …Undo in its button's place while it swims to the fish, Sent once the chat has it, the card lit; what it answered stands
  assert.equal(await text(`#fishBox ${first}.said .btn`), 'Undo');
  assert.match(await text(`#fishBox ${first} .fbhead`), /Want me to push it\?“yes” goes to it$/);
  await ctx.shot('sending');

  await ctx.waitFor(`document.querySelector('#fishBox ${first} .fbsent')?.textContent === 'Sent'`, {
    what: 'the row saying so',
    timeout: 20_000,
  });

  assert.equal(await text('#fishSay'), 'You said “yes” to Retry a failed export');

  assert.equal(await run(`document.querySelector('#slist > .card.fishlit')?.dataset.id`), retry.id, 'its card, lit');

  assert.equal(await focus(), 'fishAsk', 'the keys where they were');
  assert.equal(await open(), true);
  assert.match(await text('#fishFirst'), /^3 other chats ask you2 only need a yes · 1 PR needs you$/);
  await ctx.shot('said');
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 200 });
  await ctx.waitFor(`!document.querySelector('#fishBox ${first}')`, { what: 'the row gone with the pointer' });
  await waitFor(() => told(retry) === 'yes', { what: 'the yes in the chat', timeout: 10_000 });

  assert.deepEqual(
    (await rows()).map(row => row.title),
    ['Approve the retry budget', AMOUNTS, 'Index the ledger', 'priya, joel'],
  );

  // …and the rest, in the box itself: those there were stay where they are
  await act('all');

  assert.deepEqual(
    (await rows()).map(row => row.title),
    ['Approve the retry budget', AMOUNTS, 'Index the ledger', 'Move webhooks', 'priya, joel'],
  );

  assert.deepEqual((await rows())[3].btns, ['Open'], 'a question a yes does not answer');
  assert.equal(await text('#fishBox .fbfoot'), 'Fewer');
  await ctx.settle();
  await ctx.shot('all');
  await act('all');
  assert.equal(await text('#fishBox .fbfoot'), '1 more chat', 'under the reviews, and no review');

  const used = what => ctx.server.api('api/uses').then(({ body }) => body.uses.find(use => use.what === what)?.times);

  await waitFor(async () => (await used('yes:fish')) === 1, { what: 'it counted', timeout: 10_000 });

  // …one the server refuses: why, in the row, and the chat a press away
  const second = await rowOf('Index the ledger');

  // a second press as the row unfolds under the pointer is not a yes
  await ctx.sleep(400);

  await run(
    `(row => { row.querySelector('.fbhead').click(); row.querySelector('[data-fb="say"]').click(); })(document.querySelector('#fishBox ${second}'))`,
  );

  await ctx.sleep(400);
  assert.equal(await run(`document.querySelector('#fishBox ${second}').classList.contains('open')`), true, 'unfolded');
  assert.equal(await run(`!!document.querySelector('#fishBox ${second}.said')`), false);
  assert.equal(told(index), 'index the ledger', 'and nothing said');
  await act('row', second);

  await ctx.sleep(400);

  await run(
    `(real => { window.fetch = (url, more) => { if (!String(url).endsWith('/say')) return real(url, more); window.fetch = real; return real(url, { ...more, body: JSON.stringify({ ...JSON.parse(more.body), at: '2026-01-01T00:00:00.000Z' }) }); }; })(window.fetch)`,
  );

  await press(`#fishBox ${second} [data-fb="say"]`);
  await ctx.waitFor(`document.querySelector('#fishBox ${second} .no')`, { what: 'the refusal' });
  assert.equal(await text(`#fishBox ${second} .no`), 'The chat went on since: read it first');
  assert.deepEqual((await rows())[2].btns, ['Open']);
  assert.equal(told(index), 'index the ledger', 'nothing went');
  await ctx.settle();
  await ctx.shot('refused');

  // …and a word for a PR of yours: what goes is said first
  for (const chat of [index, budget, hooks]) {
    await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });
  }

  await ctx.waitFor(`document.querySelector('#fishBox .fbrow .fbwho').textContent === '${AMOUNTS}'`, {
    what: 'the PR',
  });

  assert.match(await text('#fishFirst'), /^1 PR needs you/);

  assert.deepEqual((await rows())[0], {
    title: AMOUNTS,
    says: 'alpha#40: checks failing',
    btns: ['Fix it'],
    open: false,
  });

  const third = await rowOf(AMOUNTS);

  await ctx.settle();
  await press(`#fishBox ${third} .fbwho`);
  await ctx.waitFor(`document.querySelector('#fishBox .fbmore p')`, { what: 'what goes' });

  assert.equal(
    await text('#fishBox .fbmore p'),
    'Its chat is told: “The checks fail on alpha#40: see why, and fix it”',
  );

  await ctx.settle();
  await ctx.shot('mend');
  await ctx.sleep(400);
  await press(`#fishBox ${third} [data-fb="say"]`);

  await waitFor(() => told(amounts)?.startsWith('The checks fail on alpha#40'), {
    what: 'it told',
    timeout: 20_000,
  });

  await ctx.waitFor(`!document.querySelector('#fishBox .fbrow')`, { what: 'the row gone', timeout: 10_000 });
  await waitFor(async () => (await used('fish:mend')) === 1, { what: 'it counted', timeout: 15_000 });
  assert.deepEqual([await used('fish:pr'), await used('yes:fish')], [1, 1], 'once an opening, and no yes');

  // ---- the keys come back to what had them; a draft stays
  await type('Escape');
  await run(`document.querySelector('#sbSwim .fhit').focus()`);
  await press('.fhit');
  await ctx.send('Input.insertText', { text: 'half a word' });
  await type('Escape');
  assert.equal(await open(), false, 'Esc');
  assert.equal(await focus(), 'fhit');
  await press('.fhit');
  assert.equal(await run(`document.querySelector('#fishAsk').value`), 'half a word');
  await press('.fhit');
  assert.equal(await focus(), 'fhit', 'the fish pressed again');
  await press('.fhit');
  await press('#fishBox [data-fb="shut"]');
  assert.equal(await open(), false, 'its ×');
  assert.equal(await focus(), 'fhit');

  // …also where a press on a button leaves the keys on nothing, as WebKit's does
  await press('.fhit');

  assert.equal(
    await run(
      `!document.querySelector('#fishBox [data-fb="shut"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`,
    ),
    true,
    'a press on it takes the keys from nothing',
  );

  await run(`document.activeElement.blur()`);
  await act('shut');
  assert.equal(await focus(), 'fhit', 'the keys back from nowhere');
  await press('.fhit');
  await run(`document.querySelector('#fishAsk').focus()`);
  assert.equal(await run(`window.peixKey('KeyW', 'cmd')`), true, '⌘W in it is the box’s, not the window’s');
  assert.equal(await open(), false, 'and shuts it');
  assert.equal(await focus(), 'fhit');

  // …a key that takes them elsewhere puts it away too, what you wrote kept; a dialog gives them back to it
  const hotkey = async letter => {
    const more = {
      key: letter.toLowerCase(),
      code: `Key${letter}`,
      windowsVirtualKeyCode: letter.charCodeAt(0),
      modifiers: 5,
    };

    await ctx.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...more });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...more });
  };

  // …and the launcher opens it by name, where the switch of that name once answered
  await hotkey('L');
  await ctx.waitFor(`document.querySelector('dialog[open] input')`, { what: 'the launcher' });
  await ctx.send('Input.insertText', { text: 'ask the fish' });

  await ctx.waitFor(`/^Ask the fish/.test(document.querySelector('#picklist .pkrow.sel .n')?.textContent)`, {
    what: 'its row',
  });

  await type('Enter');
  await ctx.waitFor(`!document.querySelector('#fishBox').hidden`, { what: 'the box, by its name' });
  assert.equal(await run(`document.querySelector('#fishOn').checked`), true, 'and still on');
  await act('shut');

  await press('.fhit');
  await hotkey('K');
  await ctx.waitFor(`document.querySelector('dialog[open]')`, { what: 'the picker' });
  await type('Escape');
  await ctx.waitFor(`!document.querySelector('dialog[open]')`, { what: 'it gone' });
  assert.equal(await open(), true, 'a dialog over it leaves it');
  assert.equal(await focus(), 'fishAsk');
  assert.equal(await run(`document.querySelector('#fishAsk').value`), 'half a word');
  await hotkey('Y');
  await ctx.waitFor(`document.querySelector('#main').classList.contains('prs')`, { what: 'PRs' });
  await ctx.waitFor(`document.querySelector('#fishBox').hidden`, { what: 'the box put away' });
  await type('Escape');
  await ctx.waitFor(`!document.querySelector('#main').classList.contains('prs')`, { what: 'PRs left' });
  await run(`document.querySelector('#fishAsk').value = ''`);

  // …and the launcher's row for it opens it: it was the switch, which it put off
  await hotkey('L');
  await ctx.waitFor(`document.querySelector('dialog[open]')`, { what: 'the launcher' });
  await ctx.fill('#pickq', 'ask the fish');

  await ctx.waitFor(`/^Ask the fish/.test(document.querySelector('#picklist .pkrow.sel .n')?.textContent.trim())`, {
    what: 'its row',
  });

  await type('Enter', { text: '\r' });
  await ctx.waitFor(`!document.querySelector('#fishBox').hidden`, { what: 'the box, from the launcher' });
  assert.equal(await focus(), 'fishAsk');
  assert.ok((await ctx.server.api('api/config')).body.fish, 'and it is still on');

  // ---- a question, and what its answer is about
  answers({ 'What about it?': { say: 'It is done, as far as the board says.', show: 'c1' } });
  await ask('What about it?');
  await ctx.waitFor(`document.querySelector('#fishBox .fbm.wait')`, { what: 'it thinks' }).catch(() => {}); // it may have answered
  await answered('It is done, as far as the board says.');
  await ctx.waitFor(`document.querySelector('#slist > .card.fishlit')`, { what: 'its card lit' });
  assert.equal(await run(`!!document.querySelector('.fishcv')`), false, 'no WebGL here: the pixels do for it');

  // …what waits folds into its sentence, and out of it again
  assert.equal(await text('#fishFirst .fbsays'), '2 reviews wait');
  assert.equal(await run(`document.querySelector('#fishBox .fbwaits').hidden`), true);
  await ctx.settle(); // the box still grows for the answer, and takes the sentence with it
  await press('#fishFirst .fbsays');
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbone').length`), 2);
  await ctx.settle();
  await press('#fishFirst .fbsays');
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbone').length`), 0);
  await ctx.settle();
  await ctx.shot('talk');
  const chat = await run(`document.querySelector('#fishBox [data-fb="go"]').dataset.id`);

  // …and what an answer names is a press from it, with no button beside
  const { title } = await read(`peix.session('${chat}')`);

  answers({ 'And that one?': { say: `“${title}” is done. ⌥⌘G goes to the next.`, show: 'c1' } });
  await ask('And that one?');
  await answered(`${title} is done. ⌥⌘G goes to the next.`);

  assert.deepEqual(
    await read(
      `(last => ({ names: [...last.querySelectorAll('.fbn')].map(one => [one.textContent, one.dataset.id]), keys: last.querySelector('kbd')?.textContent, btns: last.querySelectorAll('.btn').length }))(document.querySelector('#fishBox .fbm:last-child'))`,
    ),
    { names: [[title, chat]], keys: '⌥⌘G', btns: 0 },
  );

  // …the arrow is lit only while there are words
  assert.equal(await run(`document.querySelector('#fishGo').disabled`), true);
  await ctx.send('Input.insertText', { text: 'x' });
  assert.equal(await run(`document.querySelector('#fishGo').disabled`), false);
  await run(`document.querySelector('#fishAsk').value = ''`);
  await act('go', '.fbm:last-child');
  assert.equal(await open(), false, 'on your way there');
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(chat)}`, { what: 'the chat' });

  // ---- words for a chat: nothing goes but by a press
  answers({
    'Have it checked': { say: 'I would ask for this.', propose: { to: 'new', words: 'Check the staging alerts' } },
  });

  const before = await run(`window.peix.state().sessions`);

  await press('.fhit');
  await ask('Have it checked');
  await answered('I would ask for this.');
  assert.match(await text('#fishBox .fbp'), /^A new chat, in no folder\s*Check the staging alerts/);
  assert.equal(await run(`window.peix.state().sessions`), before, 'nothing started');
  await ctx.settle();
  await ctx.shot('propose');
  await act('send');

  await ctx.waitFor(`document.querySelector('#fishBox .fbp [data-fb="chat"]')`, {
    what: 'it started',
    timeout: 20_000,
  });

  assert.match(await text('#fishBox .fbp'), /Started/);
  assert.equal(await run(`window.peix.state().current`), chat, 'nothing taken from under you');

  // …one longer than the talk is read from its top, and its button names the chat it goes to
  const long = Array.from({ length: 30 }, (_, line) => `Line ${line + 1} of what to look at.`).join('\n');

  answers({ 'At length': { say: 'All of this.', propose: { to: 'c1', words: long } } });
  await ask('At length');
  await answered('All of this.');
  await ctx.settle();

  const seen = JSON.parse(
    await run(
      `JSON.stringify((log => { const card = [...log.querySelectorAll('.fbp')].at(-1), top = log.getBoundingClientRect().top; return { taller: card.offsetHeight > log.clientHeight, head: card.querySelector('b').getBoundingClientRect().top - top, to: card.querySelector('b').textContent, go: card.querySelector('[data-fb="send"]').textContent }; })(document.querySelector('#fishBox .fblog')))`,
    ),
  );

  assert.ok(seen.taller, 'longer than the talk');
  assert.ok(seen.head >= 0, `where it goes is in sight: ${seen.head}`);
  assert.match(seen.to, /^To “.+” in \S/, 'its chat and its folder');
  assert.ok(seen.to.startsWith(seen.go.replace('Send to', 'To')), `${seen.go}: ${seen.to}`);
  await ctx.shot('long');

  // …its chat gone on since: told so, with the way there, and a second press sends it
  const last = '.fbm:last-child';
  const to = [...ctx.fixture.chats, retry, amounts, front].find(one => one.id === chat);

  appendFileSync(
    to.file,
    `${replyLines({ id: to.id, cwd: to.cwd, text: 'One more thing.', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`window.peix.session(${JSON.stringify(chat)}).lastReply?.includes('One more')`, {
    what: 'the reply',
    timeout: 15_000,
  });

  await run(`(log => { log.scrollTop = log.scrollHeight; })(document.querySelector('#fishBox .fblog'))`);
  await act('send', last);
  await ctx.waitFor(`document.querySelector('#fishBox .fbp .no')`, { what: 'the refusal' });
  assert.equal(await text('#fishBox .fbp .no'), 'Not sent: the chat has gone on since');
  await ctx.settle();
  await ctx.shot('gone-on');
  await act('chat', last);
  assert.equal(await open(), false, 'on your way there');
  await press('.fhit');
  await ctx.waitFor(`document.querySelector('#fishBox .fbp .no')`, { what: 'it, still there' });
  assert.match(await text(`#fishBox ${last} [data-fb="send"]`), /^Send anyway to “.+”$/);
  await act('send', last);

  await ctx.waitFor(`/Sent/.test(document.querySelector('#fishBox ${last} .fbacts').textContent)`, {
    what: 'it sent',
    timeout: 20_000,
  });

  // …and one that begins as a command does is not sent from here, only copied
  answers({ 'Clean it': { say: 'It would be this.', propose: { to: 'c1', words: '!rm -r build' } } });
  await ask('Clean it');
  await answered('It would be this.');
  assert.match(await text(`#fishBox ${last} .no`), /^It begins with “!”/);

  assert.ok(
    await run(
      `(said => [...document.querySelectorAll('#slist > .card')].some(card => said.startsWith('To “' + window.peix.session(card.dataset.id).title + '” in ')))(document.querySelector('#fishBox ${last} .fbp b').textContent)`,
    ),
    'a chat goes by its card’s title, one that is only your first words too',
  );

  assert.deepEqual(
    JSON.parse(
      await run(`JSON.stringify([...document.querySelectorAll('#fishBox ${last} .btn')].map(btn => btn.textContent))`),
    ),
    ['Copy it', 'Drop it'],
  );

  await ctx.settle();
  await ctx.shot('command');

  // ---- a button to what the bar opens: it stays up past the press that opened it
  await run(`(real => {
    window.fetch = (url, more) => {
      if (String(url).includes('/api/fish/ask')) window.told = JSON.parse(more.body).page;
      return real(url, more);
    };
    document.querySelector('#sbody .spane').insertAdjacentHTML('beforeend',
      '<div class="xset"><div class="srow set" id="xAcme"><span class="sl"><b>Account</b><small>ana@acme.example</small></span></div></div>');
  })(window.fetch)`);

  answers({ 'How much is spent?': { say: 'The usage says.', show: 'g6' } });
  await ask('How much is spent?');
  await answered('The usage says.');
  await act('go', last);
  await ctx.sleep(300);
  assert.equal(await run(`document.querySelector('#sbPanel').childElementCount`), 1, 'the usage, open');
  await type('Escape');
  await press('.fhit');

  // ---- what the settings say goes with a question, but no plugin's rows and no path; the row it opens is lit
  const given = await run(`window.told.settings`);

  assert.ok(given.length > 60, `${given.length} settings`);
  assert.ok(!JSON.stringify(given).includes('acme.example'), 'a row a plugin drew stays here');
  assert.match(given.find(row => row.id === 'sfilePath').name, /› The setup file$/);
  await run(`document.querySelector('#xAcme').parentElement.remove()`);

  answers({
    'Where are the sounds?': { say: 'There.', show: `s${given.findIndex(row => row.id === 'soundsOn') + 1}` },
  });

  await ask('Where are the sounds?');
  await answered('There.');
  await act('go', last);

  assert.ok(
    await run(`document.querySelector('#soundsOn').closest('.srow').classList.contains('sflash')`),
    'its row, lit',
  );

  await run(`document.querySelector('#settings').close()`);
  await press('.fhit');

  // …and a pane with no such row, from its top
  const jira = given.findIndex(row => row.name === 'Settings › Jira');

  answers({ 'Where is Jira set?': { say: 'In its own.', show: `s${jira + 1}` } });
  await ask('Where is Jira set?');
  await answered('In its own.');
  await act('go', last);

  assert.equal(
    await run(
      `document.querySelector('#settings').open && document.querySelector('#sbody .spane:not([hidden]) .sph').textContent`,
    ),
    'Jira',
  );

  assert.equal(await run(`document.querySelector('#sbody').scrollTop`), 0);
  await run(`document.querySelector('#settings').close()`);
  await press('.fhit');

  // ---- a question stopped: its words are back in the box
  answers({}, { hold: 'Hold on' });
  await ask('Hold on');
  await ctx.waitFor(`document.querySelector('#fishBox [data-fb="stop"]')`, { what: 'it thinks' });
  await ctx.settle();

  assert.ok(
    (await run(
      `document.querySelector('#fishFirst b').getBoundingClientRect().left - document.querySelector('#fishBox').getBoundingClientRect().left`,
    )) >= 150,
    'its words out of the way of its stars',
  );

  await ctx.shot('thinks');
  await act('stop');
  await answered('Stopped.');
  assert.equal(await run(`document.querySelector('#fishAsk').value`), 'Hold on');
  assert.equal(await run(`document.querySelector('#fishGo').disabled`), false);
  await run(`document.querySelector('#fishAsk').value = ''`);

  // ---- one too long: not asked, why under it, and not a word of it lost
  const talked = await run(`document.querySelectorAll('#fishBox .fbm').length`);
  const much = 'word '.repeat(1000).trim();

  await ask(much);
  await ctx.waitFor(`!document.querySelector('#fishBox .fbno').hidden`, { what: 'the refusal' });
  assert.equal(await text('#fishBox .fbno'), 'Not asked: it is 4,999 characters, and I read 4,000 at most');
  assert.equal(await run(`document.querySelector('#fishAsk').value`), much);
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbm').length`), talked);
  await ctx.settle();
  await ctx.shot('too-long');
  await ctx.fill('#fishAsk', '');
  assert.equal(await run(`document.querySelector('#fishBox .fbno').hidden`), true, 'gone as you write');

  // ---- an answer with the box shut
  answers({ 'And now?': { say: 'Nothing new.' } });
  await ask('And now?');
  await type('Escape');

  await ctx.waitFor(`/answered/.test(document.querySelector('#sbar').textContent)`, {
    what: 'the bar says so',
    timeout: 15_000,
  });

  await press('.fhit');
  await answered('Nothing new.');
  assert.doesNotMatch(await text('#sbar'), /answered/);

  // …one that failed is not called an answer, nor is one that never got to the server
  for (const [words, lost] of [
    ['Is it so?', false],
    ['Is it so, then?', true],
  ]) {
    answers({}, { fail: words });

    if (lost) {
      await run(
        `(real => { window.fetch = (url, more) => (String(url).includes('/api/fish/ask') ? new Promise((_, no) => setTimeout(() => no(new TypeError('Load failed')), 700)) : real(url, more)); window.back = () => { window.fetch = real; }; })(window.fetch)`,
      );
    }

    await ask(words);
    await type('Escape');

    await ctx.waitFor(`/could not answer/.test(document.querySelector('.fishseg')?.textContent)`, {
      what: 'the bar says it failed',
      timeout: 15_000,
    });

    if (lost) await run(`window.back()`);
    await press('.fhit');

    await ctx.waitFor(`document.querySelector('#fishAsk').value === ${JSON.stringify(words)}`, {
      what: 'its words back',
    });

    assert.equal(await text('.fishseg'), '2 reviews');
    await run(`document.querySelector('#fishAsk').value = ''`);
  }

  // ---- Start over, and its Undo
  await act('over');
  await ctx.waitFor(`!document.querySelector('#fishBox .fbm')`, { what: 'the talk gone' });
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbone').length`), 2, 'what waits, back');
  assert.equal(await text('#fishOver'), 'Undo');
  await act('over');
  await ctx.waitFor(`document.querySelectorAll('#fishBox .fbm').length === ${talked + 4}`, { what: 'the talk back' });

  // …a press elsewhere puts the box away
  await run(`document.querySelector('#slist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  assert.equal(await open(), false);

  // ---- a day on, it is one line at the foot, unfolded by a press
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(real => { window.fetch = async (url, more) => { const got = await real(url, more); if (!String(url).includes('/api/fish/talk')) return got; const talk = await got.json(); for (const one of talk.said) one.at = new Date(Date.parse(one.at) - 25 * 3_600_000).toISOString(); return new Response(JSON.stringify(talk), { headers: { 'content-type': 'application/json' } }); }; })(window.fetch)`,
  });

  await ctx.reload();

  await ctx.waitFor(`document.querySelector('.fhit') && document.querySelector('#slist > .card')`, {
    what: 'the board',
  });

  await noWebGL();
  await ctx.waitFor(`document.activeElement.closest('#term')`, { what: 'the keys in the chat, as the page comes up' });
  await ctx.settle();
  await press('.fhit');
  await ctx.waitFor(`document.querySelector('#fishBox [data-fb="old"]')`, { what: 'the talk of yesterday' });
  assert.equal(await text('#fishBox .fbfoot'), 'Our talk, yesterday');
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbm').length`), 0);
  assert.match(await text('#fishFirst'), /^2 reviews wait on you/);
  await ctx.settle();
  await ctx.shot('yesterday');
  await press('#fishBox [data-fb="old"]');
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbm').length`), talked + 4);
  assert.equal(await text('#fishBox .fbday'), 'Yesterday');
  await type('Escape');

  // ---- the review itself
  await press('.fhit');
  await press('#fishBox .fbone');
  assert.equal(await open(), false);

  await ctx.waitFor(
    `document.querySelector('#main').classList.contains('prs') && document.querySelector('.pprow.sel, .pprow[aria-selected="true"], .pprow.on')`,
    { what: 'PRs, at it' },
  );

  const at = await run(`document.querySelector('.pprow.sel, .pprow[aria-selected="true"], .pprow.on').dataset.url`);

  assert.ok([prUrl('acme/widgets#72'), prUrl('acme/bravo#18')].includes(at), at);
  await type('Escape');

  // ---- nothing waits: one sentence and the field
  desk.write(prs => {
    for (const key of Object.keys(prs)) delete prs[key];
  });

  await press('.fhit');

  await ctx.waitFor(`/^Nothing waits on you/.test(document.querySelector('#fishFirst b').textContent)`, {
    what: 'nothing waiting',
    timeout: 20_000,
  });

  await ctx.settle();
  await ctx.shot('nothing');

  const small = await run(
    `document.querySelector('#fishBox').offsetHeight - (document.querySelector('#fishBox .fbfoot').offsetHeight || 0)`,
  );

  assert.ok(small >= 104 && small <= 116, `${small} px high`);

  // ---- off again: gone, box and all
  await run(`document.querySelector('#fishOn').click()`);

  await ctx.waitFor(`!document.querySelector('.fhit')`, {
    what: 'nothing of it left',
  });

  assert.equal(await open(), false);
}
