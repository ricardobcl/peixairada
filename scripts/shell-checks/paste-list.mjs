// ⌘V on the list (2026-12-24): WebKit offers Paste to a page with no box only where the page asks for it, so the Edit
// menu's item is live with the keys on the list, and its press reaches the page; a dialog up, it is not the list's. The
// Mac's clipboard is not touched: what is counted is that the page heard.
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

export default async function (ctx) {
  await ctx.board();

  await ctx.js(`
    window.heard = 0;
    document.addEventListener('paste', event => { window.heard++; event.stopImmediatePropagation(); }, true);
    document.activeElement?.blur();
    return true`);

  await waitFor(() => ctx.ask('paste'), { what: 'Paste offered on the list', timeout: 5000, every: 100 });
  await ctx.ask('paste', { press: true });
  await ctx.until(`window.heard === 1`, 'the page heard it');
}
