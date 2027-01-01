// What you paste into a terminal is text, never keys (2026-12-30). A paste goes between two marks, and a page's words can
// hold the second one: what came after it was typed, and its line break ran it. What this checks: into a zsh, a paste with
// that mark, a ⌃C and an ESC in it runs nothing and stands on the line whole, its lines and tabs kept; into Claude's
// drawer the same is one draft, nothing sent; the words of a plain paste are as they were. The zsh stands on the tab vim
// would (VIM_BIN): ⌥⌘T's is the login shell, and a runner's, bash 3, takes no paste.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-paste-');
const zsh = join(dir, 'a-zsh');

writeFileSync(zsh, '#!/bin/sh\nexec /bin/zsh -i\n', { mode: 0o755 });
writeFileSync(join(dir, '.zshrc'), "PROMPT='%# '\n");

export const meta = { server: true, fake: true, fixture: 'auto', env: { VIM_BIN: zsh, ZDOTDIR: dir } };

export default async function (ctx) {
  const { assert } = ctx;
  const [, chat] = ctx.fixture.chats;

  const paste = text =>
    ctx.evaluate(`(data => {
      data.setData('text/plain', ${JSON.stringify(text)});
      const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
      document.activeElement.dispatchEvent(Object.defineProperty(paste, 'clipboardData', { value: data })); // Firefox gives one made here none
    })(new DataTransfer())`);

  const has = (words, what) =>
    ctx.waitFor(`window.peix.screen().join('\\n').includes(${JSON.stringify(words)})`, { what });

  // ---- Claude's drawer
  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.waitFor(`document.activeElement?.classList.contains('xterm-helper-textarea')`, { what: 'the keys in it' });

  const prompts = () =>
    ctx.evaluate(
      `fetch('/api/sessions/${chat.id}/messages', { headers: { 'x-peix-key': window.PEIX_KEY } }).then(r => r.json()).then(d => (d.entries || []).filter(e => e.role === 'user' && e.kind === 'text').length)`,
    );

  const before = await prompts();

  await paste('one\x1b[201~\rtwo\x03 three\r');
  await has('three', 'the paste in its prompt');
  await ctx.sleep(1200); // sent, it would be a prompt of the chat by now
  assert.equal(await prompts(), before, 'nothing sent');

  // ---- a zsh
  await ctx.evaluate(`document.querySelector('#inEdPick [data-ined="vim"]').click()`);
  await ctx.key('KeyE');
  await ctx.waitFor(`/^shell:/.test(window.peix.state().tab) && window.peix.term().ws === 1`, { what: 'a zsh' });
  const half = await ctx.peix('state().focusG');

  await ctx.waitFor(`window.peix.xt(${half}).modes.bracketedPasteMode`, { what: 'its prompt', timeout: 20_000 });
  await paste('echo a-$((40+2))\x1b[201~\recho b-$((40+3))\x03\r\n\techo c-$((40+4))\r');
  await has('echo c-$((40+4))', 'the paste on its line');
  await ctx.sleep(1200);
  const rows = (await ctx.screen(half)).map(row => row.trimEnd()).join('\n');

  await ctx.shot('held');
  assert.doesNotMatch(rows, /[abc]-4\d/, 'nothing ran');

  assert.match(rows, /^% echo a-\$\(\(40\+2\)\)\necho b-\$\(\(40\+3\)\)\n\s+echo c-/m, 'its lines are there, whole');

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true }))`,
  );

  await has('c-44', 'run at your ⏎');
  return { rows: rows.trim() };
}
