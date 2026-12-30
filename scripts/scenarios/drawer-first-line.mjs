// A new shell's first line, printed while the window is drawn narrower (2026-12-30). zsh fills a row with blanks, as wide
// as its PTY, before its first prompt. The page's grid was narrower at once and the PTY told only once the window had
// stopped, so that row wrapped: the prompt stood a row lower than in the holder, on the page alone, until the chat was
// opened again. drawer-soak met it about one run in six on a loaded Mac. Here the shell starts at a word of ours, as one
// with a long .zshrc would, with the window on the move.
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { holderRows } from '../../lib/framewatch.mjs';

export const meta = { realMotion: true, server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const { ZDOTDIR } = ctx.server.env;
  const word = join(ZDOTDIR, 'start');

  const width = px =>
    ctx.send('Emulation.setDeviceMetricsOverride', { width: px, height: 900, deviceScaleFactor: 0, mobile: false });

  writeFileSync(join(ZDOTDIR, '.zshrc'), `while [[ ! -e ${JSON.stringify(word)} ]]; do sleep 0.01; done\n`);
  await width(1500);
  await ctx.openChat(ctx.fixture.chats[1].id);
  await ctx.key('KeyT');

  await ctx.waitFor(`/^shell:/.test(window.peix.state().tab) && window.peix.term().ws === 1`, { what: 'a zsh' });
  const half = await ctx.peix('state().focusG');
  const wide = await ctx.fitted(half);

  ctx.assert.deepEqual(await ctx.screen(half), [], 'nothing printed yet');

  let px = 1500;

  for (let step = 0; step < 60 && !(await ctx.screen(half)).length; step++) {
    await width((px -= 6));
    if (step === 3 && !existsSync(word)) writeFileSync(word, '');
    await ctx.sleep(40); // on the move still: the PTY hears of a size once it has stood 120 ms
  }

  await ctx.waitFor(`window.peix.screen(${half}).some(row => row.includes('%'))`, { what: 'its prompt' });
  await ctx.sleep(300);
  const narrow = await ctx.fitted(half);
  const page = (await ctx.peix(`screen(${half})`)).map(row => row.trimEnd());
  const held = (await holderRows(ctx.server, narrow.id)).rows.map(row => row.trimEnd());

  await ctx.shot('first-line');
  ctx.assert.ok(narrow.cols < wide.cols, `narrower: ${narrow.cols} columns, ${wide.cols} before`);
  ctx.assert.match(page[0], /%$/, 'its prompt is on the first row');
  ctx.assert.deepEqual(page, held, 'the page’s screen is the holder’s');
  return { wide: wide.cols, narrow: narrow.cols, first: page[0] };
}
