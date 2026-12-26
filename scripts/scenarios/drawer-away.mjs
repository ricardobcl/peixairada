// The server starts again while you type at a drawer. What this checks: the drawer's last screen stays up and says it is
// reconnecting, with what is kept; back, every key is there once and in order, a line's ⏎ sending that line alone; with
// Claude asking by then, nothing is typed into its question, and the words wait over the terminal for a press; a zsh's
// keys are counted, never shown, and typed; a chat left with some kept says so, and has them once you are back in it.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const { assert } = ctx;
  const [other, chat] = ctx.fixture.chats;
  const said = () => ctx.evaluate(`document.querySelector('.taway')?.innerText.replace(/\\s+/g, ' ').trim() ?? null`);

  const back = () =>
    ctx.waitFor(`window.peix.term(window.peix.state().half ?? 0).ws === 1`, {
      what: 'the drawer back',
      timeout: 20_000,
    });

  /** Keys as a hand presses them, one every 60 ms; '\r' is ⏎. */
  const press = async (keys, gap = 60) => {
    for (const key of keys) {
      const enter = key === '\r';
      const rub = key === '\x7f';
      const name = enter ? 'Enter' : rub ? 'Backspace' : key;
      const code = { ...(enter && { windowsVirtualKeyCode: 13 }), ...(rub && { windowsVirtualKeyCode: 8 }) };

      await ctx.send('Input.dispatchKeyEvent', {
        type: rub ? 'rawKeyDown' : 'keyDown',
        key: name,
        ...(!rub && { text: key }),
        ...code,
      });

      await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, ...code });
      await ctx.sleep(gap);
    }
  };

  /** The server gone, `during` it, then back. */
  const away = async during => {
    const { proc } = ctx.server;
    const ended = new Promise(resolve => proc.once('exit', resolve));

    proc.kill('SIGTERM');
    await ended;
    await ctx.waitFor(`window.peix.term(0).ws !== 1`, { what: 'the drawer lost' });
    await during();
    await ctx.server.restart();
    await back();
  };

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.settle();

  // ---- a sentence through it, a word of it rubbed out, and a first line sent
  await press('do not delete ');
  const before = (await ctx.screen()).length;

  await away(async () => {
    await press('the oldd\x7f ledger rows\ronly mark ');
    await ctx.sleep(600);
    assert.ok((await ctx.screen()).length >= before - 1, 'its last screen stays up');
    assert.equal(await said(), 'Reconnecting… Kept till it is back: “the old ledger rows⏎only mark”');
    await ctx.shot('away');
  });

  await press('them as moved');

  await ctx.waitFor(`window.peix.screen(0).some(row => row.includes('You said: do not delete the old ledger rows'))`, {
    what: 'the first line, whole and sent',
  });

  await ctx.waitFor(`window.peix.screen(0).some(row => /^❯ only mark them as moved$/.test(row.trim()))`, {
    what: 'the second at the prompt, unsent',
  });

  assert.equal(await said(), null, 'nothing more to say');

  // ---- Claude asks by the time it is back: nothing goes into its question
  await press('\r');

  await ctx.waitFor(`window.peix.screen(0).some(row => row.includes('You said: only mark them as moved'))`, {
    what: 'it sent',
  });

  await ctx.waitFor(`window.peix.session()?.status !== 'working'`, { what: 'its turn done' });

  const [entry] = readdirSync(join(ctx.fixture.dir, 'sessions')).filter(name => /^\d+\.json$/.test(name));
  const registry = join(ctx.fixture.dir, 'sessions', entry);

  const status = to =>
    writeFileSync(registry, JSON.stringify({ ...JSON.parse(readFileSync(registry, 'utf8')), status: to }));

  await away(async () => {
    await press('yes do it\r');
    status('waiting');
  });

  await ctx.waitFor(`document.querySelector('.taway button')`, { what: 'what was not typed' });
  assert.equal(await said(), 'Not typed “yes do it⏎”: it is asking you something — answer it first Type it Drop it');
  await ctx.waitFor(`window.peix.screen(0).some(row => /^❯\\s*$/.test(row))`, { what: 'none of it at the prompt' });
  await ctx.settle();
  await ctx.shot('asks');

  status('idle');
  await ctx.evaluate(`document.querySelector('.taway [data-kept="type"]').click()`);

  await ctx.waitFor(`window.peix.screen(0).some(row => row.includes('You said: yes do it'))`, {
    what: 'it typed at the press',
  });

  assert.equal(await said(), null);

  await ctx.waitFor(`!['working', 'needs-input'].includes(window.peix.session()?.status)`, {
    what: 'its turn done, asking nothing',
  });

  // ---- a chat left meanwhile: said, and typed once back in it
  await away(async () => {
    await press('and the index');
    await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${other.id}"] .title').click()`);
    await ctx.waitFor(`document.querySelector('.note')`, { what: 'that they are kept' });

    assert.equal(
      await ctx.evaluate(`document.querySelector('.note').textContent`),
      'Not typed yet, till you are back in its terminal: “and the index”',
    );

    await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${chat.id}"] .title').click()`);
  });

  await ctx.waitFor(`window.peix.screen(0).some(row => /^❯ and the index$/.test(row.trim()))`, { what: 'them typed' });

  // ---- a zsh
  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.term(1).ws === 1`, { what: 'a zsh' });
  await ctx.sleep(1500);
  await ctx.evaluate(`document.querySelector('#termBodyB textarea').focus()`);
  await press('echo se');

  await away(async () => {
    await press('cret-42');

    assert.equal(
      await ctx.evaluate(`document.querySelector('#gbodyB .taway').innerText.replace(/\\s+/g, ' ').trim()`),
      'Reconnecting… Kept till it is back: 7 keys',
    );
  });

  await ctx.waitFor(`window.peix.screen(1).some(row => row.includes('echo secret-42'))`, {
    what: 'the zsh’s line whole',
  });

  await press('\r');
  await ctx.waitFor(`window.peix.screen(1).some(row => row.trim() === 'secret-42')`, { what: 'it run' });
}
