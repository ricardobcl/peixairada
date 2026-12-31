// Where macOS refuses the app's notifications the board says so: the shell tells the page as the app comes forward and as
// the board loads, the bar and Settings › General say it, and either's press asks the shell for System Settings.
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

const CHIP = `document.querySelector('#sbLeft .mute')`;
const ROW = `document.querySelector('#notifySay')`;

export default async function (ctx) {
  await ctx.board();
  ctx.assert.equal(await ctx.js(`return !${CHIP} && ${ROW}.hidden`), true, 'allowed: no word of it');

  await ctx.ask('refuse', { on: true });
  await ctx.until(`${CHIP}?.dataset.quiet === 'refused' && !${ROW}.hidden`, 'the word of it');
  await ctx.js(`${CHIP}.click(); document.querySelector('#notifyAsk').click(); return true`);
  await waitFor(async () => (await ctx.ask('refuse')) === 2, { what: 'System Settings asked for at each' });

  await ctx.board(); // loaded again
  await ctx.until(`${CHIP}?.dataset.quiet === 'refused'`, 'said to a page loaded since');

  await ctx.ask('refuse', { on: false });
  await ctx.until(`!${CHIP} && ${ROW}.hidden`, 'allowed since: gone');
}
