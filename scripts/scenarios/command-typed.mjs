// A command of Claude's reply typed where it belongs, never run (chat/type-in.js), in a real zsh. What this checks: its
// lines kept, as one paste, none run till ⏎ and then each as written; its comments left out, an apostrophe in one with
// them, a # inside quotes kept; a `<blank>` selected at the prompt, the first thing typed taking its place, and one run
// unfilled a wrong name, no file read or made; a block drawn with prompts typed without them or what it printed; a second
// command on a zsh of its own while the first waits; one with characters that don't show, shown whole first, each marked,
// and typed without them; one that starts with "!" in Claude's prompt, unsent, and never after words of yours.
// A runner's login shell, bash 3, has no paste mode: several lines are refused there, the command copied.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join } from 'node:path';
import { IS_LINUX } from '../../lib/platform.mjs';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-typed-');
const cwd = join(dir, 'orders');
const zdot = join(dir, 'zsh');
const zsh = basename(userInfo().shell || 'zsh') === 'zsh';

mkdirSync(cwd);
mkdirSync(zdot);
writeFileSync(join(zdot, '.zshrc'), "PROMPT='%# '\nunset RPROMPT\n");

const blocks = [
  "# don't run this twice\necho one > a.txt \\\n  && echo 'two # not a note'\n\nprintf 'three\\n'  # the last",
  'wc -c <file name>/x -l "<other>"',
  '$ echo first\nfirst\n$ echo \\\n> second\nsecond',
  'echo left\u200bover\u00a0\u202een\ufe0fd \u2764\ufe0f',
  '! npm test',
];

const reply = `Here:\n\n${blocks.map(text => `\`\`\`bash\n${text}\n\`\`\``).join('\n\nand\n\n')}`;

export const meta = { server: true, fake: true, fixture: 'auto', env: { ZDOTDIR: zdot } };

export default async function (ctx) {
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Commands', prompt: 'how?', reply, at: new Date(Date.now() - 60_000) },
  ]);

  const { id } = chats[0];

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelectorAll('#log pre').length === ${blocks.length}`, { what: 'its blocks' });
  out.offers = await ctx.evaluate(`window.peix.offers().then(all => all.map(block => block.offers[0].label))`);

  // keys, with no ⏎ after them
  const keys = (text, half) =>
    ctx.evaluate(
      `document.querySelector('#termBody${half ? 'B' : ''} textarea').dispatchEvent(new InputEvent('input', { data: ${JSON.stringify(text)}, inputType: 'insertText', bubbles: true }))`,
    );

  const press = at => ctx.evaluate(`window.peix.offerPress(${at})`);

  // a prompt with nothing at it aside: zsh draws one again when its terminal takes its size
  const line = async () =>
    (await ctx.evaluate(`window.peix.screen()`)).filter(row => row.trim() && row.trim() !== '%').join('\n');

  const says = (words, what) =>
    ctx.waitFor(`(window.peix.screen() || []).join('\\n').includes(${JSON.stringify(words)})`, { what });

  if (!zsh) {
    await press(0);
    await ctx.waitFor(`/takes one line at a time/.test(document.querySelector('.note')?.textContent)`, { what: 'why' });
    return out;
  }

  ctx.assert.deepEqual(out.offers, [...Array(4).fill('Type in zsh'), 'Type in Claude']);

  // several lines, one paste
  await press(0);
  await says("printf 'three", 'the command at the prompt');
  await ctx.sleep(400); // run, it would have said so by now
  out.typed = await line();

  ctx.assert.equal(
    out.typed,
    "% echo one > a.txt \\\n  && echo 'two # not a note'\nprintf 'three\\n'",
    'its lines, its notes left out',
  );

  ctx.assert.ok(!existsSync(join(cwd, 'a.txt')), 'nothing ran');
  await ctx.shot('1-typed');

  // another while that one waits: a zsh of its own
  await press(2);
  await says('echo \\', 'the second, in a fresh zsh');
  out.prompted = await line();
  ctx.assert.equal(out.prompted, '% echo first\necho \\\nsecond', 'no prompts, nothing it printed');
  ctx.assert.equal(await ctx.evaluate(`window.peix.session('${id}').shells.length`), 2);
  await ctx.type('', 1);
  await ctx.waitFor(`(window.peix.screen() || []).filter(row => row === 'second').length === 2`, { what: 'both run' });

  // a blank: selected, typed over
  await press(1);
  await ctx.waitFor(`window.peix.xt().getSelection() === "'<file name>'"`, { what: 'the blank selected' });
  await ctx.settle();
  await ctx.shot('2-blank');
  await keys('a.txt', 1);
  await says('wc -c a.txt/x -l "<other>"', 'the blank filled');
  ctx.assert.equal(await ctx.evaluate(`window.peix.xt().hasSelection()`), false);
  await keys('\x03', 1);

  // the keys the board sends itself: ⌘→ leaves the blank as it is, and the next letter is only a letter; a composed @ fills it
  const board = init =>
    ctx.evaluate(
      `document.querySelector('#termBodyB textarea').dispatchEvent(new KeyboardEvent('keydown', ${JSON.stringify({ bubbles: true, cancelable: true, ...init })}))`,
    );

  for (const [init, then, what] of [
    [
      { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39, metaKey: true },
      `'<file name>'/x -l "<other>"X`,
      'at the end',
    ],
    [{ key: '@', code: 'Digit2', keyCode: 50, altKey: true }, 'wc -c @X/x -l "<other>"', 'in the blank’s place'],
  ]) {
    await press(1);
    await ctx.waitFor(`window.peix.xt().getSelection() === "'<file name>'"`, { what: 'the blank selected' });
    await board(init);
    ctx.assert.equal(await ctx.evaluate(`window.peix.xt().hasSelection()`), false, 'no longer selected');
    await ctx.sleep(200);
    await keys('X', 1);
    await says(then, what);
    await keys('\x03', 1);
    await ctx.sleep(300);
  }

  // a file dropped on the zsh is typed over it too
  await press(1);
  await ctx.waitFor(`window.peix.xt().getSelection() === "'<file name>'"`, { what: 'the blank selected' });
  await ctx.evaluate(`window.peixDrop(['/tmp/a file.txt'])`);
  await says(`wc -c '/tmp/a file.txt' /x -l "<other>"`, 'the file in the blank’s place');
  await keys('\x03', 1);
  await ctx.sleep(300);

  // and run as it is: a wrong name, no redirect
  await press(1);
  await ctx.waitFor(`window.peix.xt().getSelection() === "'<file name>'"`, { what: 'the blank selected again' });
  await ctx.type('', 1);
  await says(IS_LINUX ? "wc: '<file name>/x'" : 'wc: <file name>/x', 'a name wc does not have'); // GNU's quotes it

  // what does not show is shown first
  void press(3);
  await ctx.waitFor(`document.querySelector('#hidDlg').open`, { what: 'the sheet' });
  await ctx.settle();
  out.marked = await ctx.evaluate(`document.querySelector('#hidText').textContent`);
  ctx.assert.equal(out.marked, 'echo leftU+200Bover␣ U+00A0U+202EenU+FE0Fd \u2764\ufe0f');
  await ctx.shot('3-hidden');
  await ctx.evaluate(`document.querySelector('#hidGo').click()`);
  await says('% echo leftover end', 'typed without them');

  // Claude's own: in its prompt, unsent
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await keys('my words', 0);
  await says('my words', 'a draft');
  await press(4);

  await ctx.waitFor(`/a draft of yours/.test(document.querySelector('.note')?.textContent)`, {
    what: 'refused over a draft',
  });

  await keys('\x15', 0);
  await ctx.waitFor(`!(window.peix.screen() || []).join(' ').includes('my words')`, { what: 'the draft gone' });
  await press(4);
  await says('! npm test', 'in its prompt');
  await ctx.sleep(600);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#log .msg.user').length`), 1, 'not sent');
  ctx.assert.ok(!existsSync(join(cwd, 'a.txt')), 'the first still waits for its ⏎');
  return out;
}
