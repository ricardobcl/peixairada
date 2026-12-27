// The keys go where the active line is (pane-keys.js). ⌥⌘D and the timeline lit their pane and left the keyboard in
// Claude's terminal: what was typed at the diff went into the prompt. What this checks, with real key events: after ⌥⌘D
// the diff has the keys, the arrows and space scroll it, and Claude gets none of them; Esc gives them back to Claude;
// ⌘2 to the diff's pane, the timeline and a click in the diff put them there too; a letter typed at the diff is a word to
// Claude, whole, with the keys; while Claude asks, the keys go and the letter does not; and a note's box keeps its own.
// ? opens the sheet of keys and is no letter to Claude. And a place left, by its own key or Esc, gives them back to what had them.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const repo = join(realpathSync(tmpDir('peix-keys-')), 'shop');

mkdirSync(repo, { recursive: true });

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'pipe' });

const lines = word => Array.from({ length: 200 }, (_, index) => `export const ${word}${index} = ${index};\n`).join('');

git('init', '-q', '-b', 'main');
writeFileSync(join(repo, 'long.js'), lines('was'));
git('add', '.');
git('commit', '-q', '-m', 'base');
writeFileSync(join(repo, 'long.js'), lines('now'));

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { changesScope: 'uncommitted' } };

const KEYS = {
  ArrowDown: ['ArrowDown', 40],
  Escape: ['Escape', 27],
  Space: [' ', 32, ' '],
  KeyH: ['h', 72, 'h'],
  KeyI: ['i', 73, 'i'],
  Digit1: ['1', 49, '1'],
  Slash: ['?', 191, '?'],
};

export default async function (ctx) {
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: repo, title: 'Rename them', prompt: 'rename them', reply: 'Done.', at: new Date(Date.now() - 60_000) },
  ]);

  const press = async code => {
    const [key, windowsVirtualKeyCode, text] = KEYS[code];

    await ctx.send('Input.dispatchKeyEvent', {
      type: text ? 'keyDown' : 'rawKeyDown',
      code,
      key,
      windowsVirtualKeyCode,
      ...(text && { text }),
    });

    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode });
  };

  const holds = () =>
    ctx.evaluate(
      `(() => { const on = document.activeElement; return on?.closest('#chg, #tv, #agv')?.id || (on?.closest('.tbody') ? 'terminal' : on?.localName); })()`,
    );

  const top = () => ctx.evaluate(`document.querySelector('#chg .cdiff')?.scrollTop`);
  const prompt = () => ctx.screen(0).then(rows => rows.findLast(row => /^\s*❯/.test(row))?.trim());

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${chats[0].id}"]')`, { what: 'its card' });
  await ctx.openChat(chats[0].id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000, 0);
  ctx.assert.equal(await holds(), 'terminal', 'Claude has the keys');
  out.empty = await prompt();

  await ctx.key('KeyD');
  await ctx.waitFor(`document.querySelector('#chg .cdiff')?.scrollHeight > 300 * 19`, { what: 'the diff' });
  ctx.assert.equal(await holds(), 'chg', '⌥⌘D: the diff has them');
  await press('ArrowDown');
  await press('Space');
  await ctx.settle();
  out.scrolled = await top();
  ctx.assert.ok(out.scrolled > 200, `the arrow and space scrolled it: ${out.scrolled}`);
  ctx.assert.equal(await prompt(), out.empty, 'and Claude had neither');

  await press('Escape');
  ctx.assert.equal(await holds(), 'terminal', 'Esc: Claude again');
  ctx.assert.equal((await ctx.peix('state()')).tab, 'chat');
  ctx.assert.deepEqual((await ctx.peix('state()')).halves, ['chat', 'changes'], 'the diff stays beside it');

  await ctx.cmd('Digit2');
  ctx.assert.equal(await holds(), 'chg', '⌘2: the diff');

  await press('Slash');
  await ctx.waitFor(`document.querySelector('#keysheet').open`, { what: '?: the sheet of keys' });
  await press('Escape');
  ctx.assert.equal(await holds(), 'chg', 'and the diff has the keys after it');
  ctx.assert.equal(await prompt(), out.empty, 'no ? in the prompt');

  await press('KeyH');
  ctx.assert.equal(await holds(), 'terminal', 'a letter takes the keys back to Claude');
  await press('KeyI');

  await ctx.waitFor(`window.peix.screen(0).some(row => /❯\\s*hi\\s*$/.test(row))`, {
    what: 'both letters in the prompt, the first too',
  });

  await ctx.key('KeyJ');
  ctx.assert.equal(await holds(), 'tv', 'the timeline has the keys as it opens');
  await press('Escape');

  // PRs, Loops and Skills, left by their key or by Esc
  for (const [name, toggle] of Object.entries({
    PRs: () => ctx.key('KeyY'),
    Loops: () => ctx.evaluate('window.peix.loops()'),
    Skills: () => ctx.key('KeyA'),
  })) {
    for (const leave of [toggle, () => press('Escape')]) {
      ctx.assert.equal(await holds(), 'terminal');
      await toggle();
      await ctx.settle();
      ctx.assert.notEqual(await holds(), 'terminal', `${name}: the place has the keys, or nothing has`);
      await leave();
      ctx.assert.equal(await holds(), 'terminal', `${name}: left, Claude has them again`);
    }
  }

  await press('KeyI');

  await ctx.waitFor(`window.peix.screen(0).some(row => /❯\\s*hii\\s*$/.test(row))`, {
    what: 'the next letter in the prompt',
  });

  // while it asks, a letter could be the answer
  await ctx.evaluate(`window.peix.xt(0).input('\\x15/permission\\r')`);
  await ctx.waitFor(`window.peix.session('${chats[0].id}')?.status === 'needs-input'`, { what: 'the chat asking' });
  await ctx.key('KeyD');
  ctx.assert.equal(await holds(), 'chg');
  await press('Digit1');
  ctx.assert.equal(await holds(), 'terminal', 'the keys go to the question');
  await ctx.sleep(600);

  ctx.assert.equal(
    await ctx.evaluate(`window.peix.session('${chats[0].id}').status`),
    'needs-input',
    'the digit did not answer it',
  );

  await press('Escape'); // the question's own, now that it has the keys

  // a note's box keeps what is typed in it
  await ctx.cmd('Digit2');
  await ctx.evaluate(`document.querySelector('#chg .dl.del .dlp').click()`);
  await ctx.waitFor(`document.activeElement?.matches('.lnote textarea')`, { what: "the note's box" });
  await press('KeyH');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('.lnote textarea').value`), 'h', 'its letter its own');
  return out;
}
