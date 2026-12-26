// A terminal that connects takes the keys, but never out of a box you are writing in: what follows would be Claude's, and
// ⏎ would send it. Written on in the fish's box here while its own Send it resumes the chat in front, and while the
// server starts again. A terminal you ask for from a box has the keys as ever: ⌥⌘C, and a chat opened by the list's Find.
import { writeFileSync } from 'node:fs';
import { deskBoard } from '../pr-desk.mjs';

const desk = deskBoard({ env: { DESK_MS: '1000' } });

export const meta = { ...desk.meta, fixture: 'auto', fake: true };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);

  const holds = () =>
    run(`(on => (on?.closest('.xterm') ? 'terminal' : on?.id || on?.localName))(document.activeElement)`);

  const attached = () => ctx.waitFor(`window.peix.term(0).ws === 1`, { what: 'the drawer attached', timeout: 20_000 });

  /** Words written a letter at a time, as a hand does. */
  const write = async words => {
    for (const letter of words) {
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', text: letter, key: letter });
      await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: letter });
      await ctx.sleep(60);
    }
  };

  const enter = async () => {
    for (const type of ['keyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', {
        type,
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 13,
        ...(type === 'keyDown' && { text: '\r' }),
      });
    }
  };

  const inFish = async () => {
    if (await run(`document.querySelector('#fishBox').hidden`)) await run(`document.querySelector('.fhit').click()`);
    await run(`document.querySelector('#fishAsk').value = ''; document.querySelector('#fishAsk').focus()`);
  };

  const wrote = selector => run(`document.querySelector(${JSON.stringify(selector)}).value`);

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: { prs: false } }),
  });

  await ctx.waitFor(`document.querySelector('.fhit')`, { what: 'the fish, awake', timeout: 20_000 });

  // ---- the fish's words for the chat in front, which had ended: its drawer comes while you write on
  const reads = { 'tell it': { say: 'I would tell it this.', propose: { to: 'c1', words: 'Add the test too' } } };

  writeFileSync(ctx.server.env.FAKEREADER_FILE, JSON.stringify({ reads }));
  await inFish();
  await ctx.send('Input.insertText', { text: 'tell it to add the test' });
  await enter();
  await ctx.waitFor(`document.querySelector('.fbp [data-fb="send"]')`, { what: 'words for a chat', timeout: 15_000 });

  const named = await run(`document.querySelector('.fbp b').textContent`);
  const titles = await Promise.all(ctx.fixture.chats.map(one => run(`window.peix.session('${one.id}').title`)));
  const chat = ctx.fixture.chats[titles.findIndex(title => named.includes(title))].id;

  await ctx.openChat(chat);
  await inFish();
  await run(`document.querySelector('.fbp [data-fb="send"]').click()`);
  await run(`document.querySelector('#fishAsk').focus()`);
  const on = 'and what else waits on me';
  const writing = write(on);

  await attached();
  await writing;
  await ctx.sleep(400);
  assert.equal(await holds(), 'fishAsk', 'sent: the keys stay in its box');
  assert.equal(await wrote('#fishAsk'), on);

  // ---- the server starts again while you write there
  await ctx.waitPrompt();
  await inFish();
  const asked = 'which chats are waiting on me since this morning';
  const typing = write(asked);

  await ctx.sleep(500);
  await ctx.server.restart();
  await typing;
  await attached();
  await ctx.sleep(400);
  assert.equal(await holds(), 'fishAsk', 'the server back: the keys stay in its box');
  assert.equal(await wrote('#fishAsk'), asked);
  assert.equal((await ctx.screen()).filter(row => /this morning/.test(row)).length, 0, 'none of it is Claude’s');
  await ctx.shot('box');

  // ---- asked for from that box, the terminal has them
  await ctx.key('KeyC');

  await ctx.waitFor(`document.activeElement.closest('.xterm')`, {
    what: '⌥⌘C from the box: the terminal has the keys',
  });

  await run(`document.querySelector('#fishBox').hidden || document.querySelector('#fishBox [data-fb="shut"]').click()`);

  // ---- and a chat opened from a box: the list's Find, its ⏎
  const other = ctx.fixture.chats.find(one => one.id !== chat);

  await ctx.openChat(other.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await run(`document.querySelector('#gbar [data-bar="find"]').click()`);

  await ctx.fill(
    '#flist input',
    titles.find(title => named.includes(title)),
  );

  await ctx.waitFor(`document.querySelector('#slist > .card.fnow')?.dataset.id === ${JSON.stringify(chat)}`, {
    what: 'its card found',
  });

  assert.equal(await run(`!!document.activeElement.closest('#flist')`), true);
  await enter();
  await ctx.waitFor(`window.peix.state().current === ${JSON.stringify(chat)}`, { what: 'the chat found' });
  await ctx.waitFor(`document.activeElement.closest('.xterm')`, { what: 'its terminal with the keys' });
}
