// The status bar's fish as an agent (2026-12-24, Settings › General › The fish), on the made-up GitHub of scripts/pr-desk.mjs.
// What this checks: nothing of it till it is switched on; then who has waited on you said once, in the lane, never as you
// type nor over a dialog, and counted on the bar, not in red; its box over the list's foot, inside the list, with the keys
// in it, on what waits; Later, *Open the review* and *Never for PRs* with its undo; Esc, a press elsewhere and its × giving
// the keys back, a draft kept; the talk: a question answered, the button to what it is about, words for a chat sent by a
// press alone, an answer with the box shut said by the bar, Start over and its Undo; and after ten minutes away its line
// with who waits, each chat a press away in the box. WebGL is taken away here, so the fish keeps its pixels; alive, it is fish-alive.mjs.
import { appendFileSync, writeFileSync } from 'node:fs';
import { replyLines } from '../fixture.mjs';
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard({ env: { DESK_MS: '1000', FISH_WAITED_MS: '0', FISH_TICK_MS: '300' } });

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

  const noWebGL = () =>
    run(
      `(get => { HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return kind === 'webgl2' ? null : get.call(this, kind, ...more); }; })(HTMLCanvasElement.prototype.getContext)`,
    );

  const answers = (reads, more = {}) =>
    writeFileSync(ctx.server.env.FAKEREADER_FILE, JSON.stringify({ reads, ...more }));

  const press = (key, more = {}) =>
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
    await press('Enter', { text: '\r' });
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
  assert.equal(await run(`!!document.querySelector('#sbSwim .fhit') || !!document.querySelector('.fishseg')`), false);
  await run(`document.querySelector('#sbSwim .swimmer').click()`);
  assert.equal(await open(), false, 'off, a press on it opens nothing');

  // …and there is no WebGL here
  await noWebGL();

  // ---- on, as Settings does it: the line waits for the dialog to go
  await run(`document.querySelector('#rail [data-code="Comma"]').click()`);
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await run(`document.querySelector('#fishOn').click()`);

  await ctx.waitFor(`document.querySelector('#sbLeft .fishseg')?.textContent.startsWith('2 PRs')`, {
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
  for (let second = 0; second < 7; second++) {
    await press('Shift');
    await ctx.sleep(1000);

    assert.equal(
      await run(`!!document.querySelector('.fline')`),
      false,
      `nothing said as you type, ${second + 1} s on`,
    );
  }

  await ctx.waitFor(`document.querySelector('.fline')`, { what: 'its line', timeout: 12_000 });
  assert.match(await text('.fline'), /^2 PRs wait for your review, the first since /);
  await ctx.settle();
  await ctx.shot('line');

  const reds = await run(
    `(probe => { probe.style.color = 'var(--needs)'; document.querySelector('#sbar').append(probe); const red = getComputedStyle(probe).color; probe.remove(); return [...document.querySelectorAll('.fishseg, .fishseg *')].some(el => getComputedStyle(el).color === red); })(document.createElement('i'))`,
  );

  assert.equal(reds, false, 'its count is not a question');

  // ---- its box: the line pressed
  await run(`document.querySelector('#fishAsk').value = ''`);
  await click('.fline');
  assert.equal(await open(), true);
  assert.equal(await focus(), 'fishAsk', 'the keys in it');

  const boxes = JSON.parse(
    await run(
      `JSON.stringify(['#fishBox', '#sessions', '#sbar'].map(s => (r => [r.left, r.right, r.top, r.bottom, r.height])(document.querySelector(s).getBoundingClientRect())))`,
    ),
  );

  assert.ok(boxes[0][0] >= boxes[1][0] && boxes[0][1] <= boxes[1][1], 'over the list alone');
  assert.ok(boxes[0][3] <= boxes[2][2], 'over the bar, not on it');
  assert.ok(boxes[0][4] <= boxes[1][4] / 2 + 1, 'half the list at most');
  assert.equal(await run(`document.querySelectorAll('#fishBox .fbw').length`), 2);
  assert.match(await text('#fishBox .fbw b'), / waits for your review of (widgets#72|bravo#18)$/);
  await ctx.settle();
  await ctx.shot('box');

  // …Later, and the count stays; said once
  await act('later');
  assert.equal(await open(), false);
  assert.match(await text('.fishseg'), /^2 PRs/);
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: USAGE });
  await ctx.reload();
  await ctx.waitFor(`document.querySelector('.fishseg')`, { what: 'the count after a reload' });

  await noWebGL();

  await ctx.sleep(3500);
  assert.equal(await run(`!!document.querySelector('.fline')`), false, 'said once, over a reload too');

  // ---- the keys come back to what had them; a draft stays
  await run(`document.querySelector('#sbSwim .fhit').focus()`);
  await click('#sbSwim .fhit');
  await ctx.send('Input.insertText', { text: 'half a word' });
  await press('Escape');
  assert.equal(await open(), false, 'Esc');
  assert.equal(await focus(), 'fhit');
  await click('.fishseg');
  assert.equal(await run(`document.querySelector('#fishAsk').value`), 'half a word');
  await run(`document.querySelector('#fishAsk').focus()`);
  assert.equal(await run(`window.peixKey('KeyW', 'cmd')`), true, '⌘W in it is the box’s, not the window’s');
  assert.equal(await open(), false, 'and shuts it');
  await click('.fishseg');
  await run(`document.querySelector('#fishAsk').value = ''`);
  await act('shut');
  assert.equal(await open(), false, 'its ×');

  // …also where a press on a button leaves the keys on nothing, as WebKit's does
  await run(`document.querySelector('#sbSwim .fhit').focus()`);
  await click('#sbSwim .fhit');

  assert.equal(
    await run(
      `document.querySelector('#fishBox [data-fb="shut"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))`,
    ),
    false,
    'a press on it takes the keys from nothing',
  );

  await run(`document.activeElement.blur()`);
  await act('shut');
  assert.equal(await focus(), 'fhit', 'the keys back from nowhere');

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

  await press('Enter');
  await ctx.waitFor(`!document.querySelector('#fishBox').hidden`, { what: 'the box, by its name' });
  assert.equal(await run(`document.querySelector('#fishOn').checked`), true, 'and still on');
  await act('shut');

  await click('.fishseg');
  await ctx.send('Input.insertText', { text: 'half a word' });
  await hotkey('K');
  await ctx.waitFor(`document.querySelector('dialog[open]')`, { what: 'the picker' });
  await press('Escape');
  await ctx.waitFor(`!document.querySelector('dialog[open]')`, { what: 'it gone' });
  assert.equal(await open(), true, 'a dialog over it leaves it');
  assert.equal(await focus(), 'fishAsk');
  await hotkey('Y');
  await ctx.waitFor(`document.querySelector('#main').classList.contains('prs')`, { what: 'PRs' });
  await ctx.waitFor(`document.querySelector('#fishBox').hidden`, { what: 'the box put away' });
  await press('Escape');
  await ctx.waitFor(`!document.querySelector('#main').classList.contains('prs')`, { what: 'PRs left' });
  await run(`document.querySelector('#fishAsk').value = ''`);

  // ---- Never for PRs, and its undo
  await click('.fishseg');
  await act('never');

  await ctx.waitFor(`!document.querySelector('.fishseg') && document.querySelector('#fishBox [data-fb="undo"]')`, {
    what: 'no more of PRs',
  });

  await act('undo');

  await ctx.waitFor(`document.querySelector('.fishseg') && document.querySelectorAll('#fishBox .fbw').length === 2`, {
    what: 'them back',
  });

  // ---- a question, and what its answer is about
  answers({ 'What about it?': { say: 'It is done, as far as the board says.', show: 'c1' } });
  await ask('What about it?');
  await ctx.waitFor(`document.querySelector('#fishBox .fbm.wait')`, { what: 'it thinks' }).catch(() => {}); // it may have answered
  await answered('It is done, as far as the board says.');
  await ctx.waitFor(`document.querySelector('#slist > .card.fishlit')`, { what: 'its card lit' });
  assert.equal(await run(`!!document.querySelector('.fishcv')`), false, 'no WebGL here: the pixels do for it');

  assert.equal(
    await run(`document.querySelectorAll('#fishBox .fbw.brief').length`),
    2,
    'what waits is a line each now',
  );

  await ctx.settle();
  await ctx.shot('talk');
  const chat = await run(`document.querySelector('#fishBox [data-fb="go"]').dataset.id`);

  await act('go');
  assert.equal(await open(), false, 'on your way there');
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(chat)}`, { what: 'the chat' });

  // ---- words for a chat: nothing goes but by a press
  answers({
    'Have it checked': { say: 'I would ask for this.', propose: { to: 'new', words: 'Check the staging alerts' } },
  });

  const before = await run(`window.peix.state().sessions`);

  await click('#sbSwim .fhit');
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
  const to = ctx.fixture.chats.find(one => one.id === chat);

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
  await click('.fishseg');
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

  answers({ 'How much is spent?': { say: 'The usage says.', show: 'g5' } });
  await ask('How much is spent?');
  await answered('The usage says.');
  await act('go', last);
  await ctx.sleep(300);
  assert.equal(await run(`document.querySelector('#sbPanel').childElementCount`), 1, 'the usage, open');
  await press('Escape');
  await click('#sbSwim .fhit');

  // ---- what the settings say goes with a question, but no plugin's rows and no path; the row it opens is lit
  const told = await run(`window.told.settings`);

  assert.ok(told.length > 60, `${told.length} settings`);
  assert.ok(!JSON.stringify(told).includes('acme.example'), 'a row a plugin drew stays here');
  assert.match(told.find(row => row.id === 'sfilePath').name, /› The setup file$/);
  await run(`document.querySelector('#xAcme').parentElement.remove()`);
  answers({ 'Where are the sounds?': { say: 'There.', show: `s${told.findIndex(row => row.id === 'soundsOn') + 1}` } });
  await ask('Where are the sounds?');
  await answered('There.');
  await act('go', last);

  assert.ok(
    await run(`document.querySelector('#soundsOn').closest('.srow').classList.contains('sflash')`),
    'its row, lit',
  );

  await run(`document.querySelector('#settings').close()`);
  await click('#sbSwim .fhit');

  // ---- a question stopped: its words are back in the box
  answers({}, { hold: 'Hold on' });
  await ask('Hold on');
  await ctx.waitFor(`document.querySelector('#fishBox [data-fb="stop"]')`, { what: 'it thinks' });
  await ctx.settle();
  await ctx.shot('thinks');
  await act('stop');
  await answered('Stopped.');
  assert.equal(await run(`document.querySelector('#fishAsk').value`), 'Hold on');
  assert.equal(await run(`document.querySelector('#fishGo').disabled`), false);
  await run(`document.querySelector('#fishAsk').value = ''`);

  // ---- an answer with the box shut
  answers({ 'And now?': { say: 'Nothing new.' } });
  await ask('And now?');
  await press('Escape');

  await ctx.waitFor(`/it answered you/.test(document.querySelector('.fishseg')?.textContent)`, {
    what: 'the bar says so',
    timeout: 15_000,
  });

  await click('.fishseg');
  await answered('Nothing new.');
  assert.doesNotMatch(await text('.fishseg'), /answered/);

  // ---- Start over, and its Undo
  await act('over');
  await ctx.waitFor(`!document.querySelector('#fishBox .fbm')`, { what: 'the talk gone' });
  assert.equal(await text('#fishOver'), 'Undo');
  await act('over');
  await ctx.waitFor(`document.querySelectorAll('#fishBox .fbm').length === 16`, { what: 'the talk back' });
  await act('over');
  await ctx.waitFor(`!document.querySelector('#fishBox .fbm')`, { what: 'gone again' });

  // …a press elsewhere puts the box away
  await run(`document.querySelector('#slist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
  assert.equal(await open(), false);

  // ---- the review itself
  await click('.fishseg');
  await act('review');
  assert.equal(await open(), false);

  await ctx.waitFor(
    `document.querySelector('#main').classList.contains('prs') && document.querySelector('.pprow.sel, .pprow[aria-selected="true"], .pprow.on')`,
    { what: 'PRs, at it' },
  );

  const at = await run(`document.querySelector('.pprow.sel, .pprow[aria-selected="true"], .pprow.on').dataset.url`);

  assert.ok([prUrl('acme/widgets#72'), prUrl('acme/bravo#18')].includes(at), at);
  await press('Escape');

  // ---- while you were out
  await run(`window.peixFront(false, Date.now() - 30 * 60000)`);
  const [landed] = ctx.fixture.chats;

  appendFileSync(
    landed.file,
    `${replyLines({ id: landed.id, cwd: landed.cwd, text: 'Done, have a look.', at: new Date() })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`window.peix.session(${JSON.stringify(landed.id)}).lastReply?.includes('have a look')`, {
    what: 'the reply',
    timeout: 15_000,
  });

  await run(`window.peixFront(true)`);
  await ctx.waitFor(`document.querySelector('.fline')`, { what: 'its line' });
  assert.match(await text('.fline'), /landed.*2 PRs wait$/);
  await click('.fline');
  assert.equal(await text('#fishBox .fbw b'), 'While you were out');
  await ctx.settle();
  await ctx.shot('back');
  await click(`#fishBox .fbgo[data-id="${landed.id}"]`);
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(landed.id)}`, { what: 'the chat that landed' });

  // ---- off again: gone, box and all
  await click('.fishseg');
  await run(`document.querySelector('#fishOn').click()`);

  await ctx.waitFor(`!document.querySelector('.fishseg') && !document.querySelector('.fhit')`, {
    what: 'nothing of it left',
  });

  assert.equal(await open(), false);
}
