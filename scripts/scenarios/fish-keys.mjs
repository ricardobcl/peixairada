// The keys while the fish's box is up (2026-12-28), a drawer with Claude in front. What this checks: a press on its water,
// on what it answered or on the dot of a word on its way takes the keys nowhere, and what is typed next is the field's,
// never Claude's, wherever in the box the keys stand; a link pasted there starts no review. ⌥⏎ and ⌃⏎ ask nothing, nor
// does an ⏎ held on a Yes or pressed twice; the arrows go on from a Yes, Space presses a name; two presses on the bar's
// fish open it. What its water says by itself is said to who can't see it.
import { readFileSync, writeFileSync } from 'node:fs';
import { makeFixture } from '../fixture.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const ago = minutes => new Date(Date.now() - minutes * 60_000);

export const meta = { fixture: 'auto', fake: true, size: [1440, 900], env: { REGISTRY_POLL_MS: '500' } };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const field = () => run(`document.querySelector('#fishAsk').value`);

  const words = value =>
    run(`(ask => { ask.value = ${JSON.stringify(value)}; ask.focus(); })(document.querySelector('#fishAsk'))`);

  const keysAt = () => run(`(at => at.id || at.closest('.fbrow')?.dataset.id || at.className)(document.activeElement)`);
  const asked = () => run(`document.querySelectorAll('#fishBox .fbm.user').length`);

  const press = async (selector, clickCount = 1) => {
    const at = JSON.parse(
      await run(
        `(box => JSON.stringify({ x: box.x + Math.min(box.width / 2, 60), y: box.y + box.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
      ),
    );

    for (let count = 1; count <= clickCount; count++) {
      for (const type of ['mousePressed', 'mouseReleased']) {
        await ctx.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: count });
      }
    }
  };

  const CODES = { Enter: 13, ' ': 32, ArrowUp: 38, ArrowDown: 40 };

  const key = async (name, more = {}) => {
    const one = { key: name, code: name === ' ' ? 'Space' : name, windowsVirtualKeyCode: CODES[name], ...more };

    await ctx.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      ...(name === 'Enter' && { text: '\r' }),
      ...(name === ' ' && { text: ' ' }),
      ...one,
    });

    if (!more.autoRepeat) await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...one });
  };

  const type = async text => {
    for (const char of text) {
      const one = {
        key: char,
        code: `Key${char.toUpperCase()}`,
        windowsVirtualKeyCode: char.toUpperCase().charCodeAt(0),
      };

      await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', text: char, ...one });
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...one });
    }
  };

  const told = chat =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('"type":"user"')).length - 1;

  const cwd = tmpDir('peix-acme-');

  const chats = makeFixture(
    ctx.fixture.dir,
    ['Front', 'Alpha', 'Bravo', 'Charlie'].map((title, at) => ({
      cwd,
      title,
      prompt: title.toLowerCase(),
      reply: `It is in.\n\n${at ? `Want me to go on with ${title}?` : 'All of it.'}`,
      at: ago(1 + 2 * at),
    })),
  ).chats;

  const [front, alpha, bravo, charlie] = chats;
  const row = chat => `#fishBox .fbrow[data-id="${chat.id}"]`;

  for (const chat of ctx.fixture.chats) await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: { prs: true, back: true } }),
  });

  await ctx.waitFor(
    `${JSON.stringify([alpha.id, bravo.id, charlie.id])}.every(id => peix.session(id)?.foot?.ask) && document.querySelector('.fhit')`,
    { what: 'who asks', timeout: 20_000 },
  );

  await ctx.openChat(front.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  // ---- two presses on the bar's fish are one: it is open
  await press('.fhit', 2);
  await ctx.settle();
  assert.equal(await run(`document.querySelector('#fishBox').hidden`), false);

  // ---- a press on its water, then words: they are the field's
  await press('#fishFirst');
  assert.equal(await keysAt(), 'fishAsk');
  await run(`document.activeElement.blur()`); // …and where a press left them on nothing
  await type('who?');
  assert.equal(await field(), 'who?');
  assert.equal(await run(`!!document.querySelector('dialog[open]')`), false, 'a ? is a word of yours here');
  assert.equal(await run(`document.querySelector('#fishBox').hidden`), false);

  // ---- the ⏎s that ask nothing
  await key('Enter', { modifiers: 1 });
  await key('Enter', { modifiers: 2 });
  assert.deepEqual([await asked(), (await field()).trim()], [0, 'who?']);

  // ---- the arrows, from a Yes on; ⏎ there twice, and held: one chat told, and the words left where they were
  await ctx.sleep(400);
  await run(`document.querySelector('${row(alpha)} .btn').focus()`);
  await key('ArrowDown');
  assert.equal(await keysAt(), bravo.id);
  await key('ArrowUp');
  assert.equal(await run(`document.activeElement.matches('${row(alpha)} .fbhead')`), true);
  await run(`document.querySelector('${row(alpha)} .btn').focus()`);
  await key('Enter');
  await key('Enter');
  for (let count = 0; count < 3; count++) await key('Enter', { autoRepeat: true });
  await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); // let go, or the next is one more of it
  await waitFor(() => told(alpha) === 1, { what: 'the yes in Alpha', timeout: 20_000 });
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 200 }); // its row stands while the pointer is there
  await ctx.waitFor(`!document.querySelector('${row(alpha)}')`, { what: 'its row gone' });
  assert.deepEqual([await asked(), await field()], [0, 'who?']);

  // ---- an answer pressed, then words of yours, and a link
  writeFileSync(
    ctx.server.env.FAKEREADER_FILE,
    JSON.stringify({ reads: { 'What about it?': { say: '“Bravo” asks you.', show: 'c1' } } }),
  );

  await words('What about it?');
  await key('Enter');

  await ctx.waitFor(`document.querySelector('#fishBox .fbm.fish:not(.wait) p')`, {
    what: 'the answer',
    timeout: 15_000,
  });

  await ctx.settle();

  await run(
    `window.pasted = 0; (real => { window.fetch = (url, more) => { window.pasted += String(url).includes('/api/paste'); return real(url, more); }; })(window.fetch)`,
  );

  await run(`document.querySelector('#fishBox .fblog').focus()`);

  await run(
    `(data => { data.setData('text/plain', 'https://github.com/acme/widgets/pull/7'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); })(new DataTransfer())`,
  );

  assert.equal(await run(`window.pasted`), 0, 'no review begun');
  await type('and');
  assert.equal(await field(), 'and');
  await press('#fishBox .fbm.user p');
  assert.equal(await keysAt(), 'fishAsk');

  // ---- Space on a name in it opens what it names
  assert.equal(await run(`document.querySelector('#fishBox .fbn').textContent`), 'Bravo');
  await run(`document.querySelector('#fishBox .fbn').focus()`);
  await key(' ');
  await ctx.waitFor(`peix.state().current === '${bravo.id}'`, { what: 'Bravo' });

  // ---- the last of all there was, told to who can't see it
  await ctx.server.post(`api/sessions/${bravo.id}/done`, { done: true });
  await ctx.openChat(front.id);
  await ctx.server.post('api/fish/over', {});
  await words('');
  await ctx.waitFor(`peix.session('${bravo.id}').done`, { what: 'Bravo put away' });
  await press('.fhit');
  await ctx.settle();
  await ctx.sleep(500);
  await press(`${row(charlie)} .btn`);

  await ctx.waitFor(
    `document.querySelector('#fishSay').textContent === 'You said “yes” to Charlie. That was the last one'`,
    { what: 'the last one, said', timeout: 20_000 },
  );

  assert.equal(told(front), 0, 'nothing of it all went to the Claude in front');

  assert.equal(
    (await ctx.screen()).some(line => /who\?|and/.test(line.split('❯')[1] || '')),
    false,
    'nor into its prompt',
  );

  return { ok: true };
}
