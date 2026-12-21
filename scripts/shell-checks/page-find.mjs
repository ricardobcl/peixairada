// ⌘F over a page in the pane (2026-12-21): the app's bar in the box's place and colours, on the board's one word, and how
// many matches there are, which one this is. The keys on the board, the same menu item is the board's own box.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

const PAGE = `<!doctype html><title>acme</title><body style="margin:0;font:16px sans-serif;background:#fff">
  <h1>Taxes</h1><p>The <b>ta</b>x of a cart, and what is not shown:</p><p style="display:none">tax tax</p>
  <script>const tax = 1;</script><div style="height:3000px"></div><p>Café, then the last tax.</p></body>`;

export default async function (ctx) {
  const site = createServer((req, res) => {
    // a page that lets no script in but its own: the count runs all the same
    res.setHeader('content-security-policy', "script-src 'none'");
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(PAGE);
  });

  await new Promise(up => site.listen(0, '127.0.0.1', () => up(true)));

  try {
    const url = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (site.address()).port}/cart`;
    const [, plain] = ctx.fixture.chats;
    const act = (name, fields = {}) => ctx.ask('find', { act: name, ...fields });

    const says = (count, what) =>
      waitFor(
        async () => {
          const bar = await act('look');

          return bar.on && bar.count === count ? bar : null;
        },
        { what: `${what}: ${count}`, timeout: 8000, every: 80 },
      );

    await ctx.board();
    await ctx.openChat(plain.id);

    // the board has the keys: the item is its own box
    await act('open');
    await ctx.until(`document.activeElement?.matches('.fbox input')`, "the board's box, from the menu");
    ctx.assert.equal((await act('look')).on, false, 'and no bar');

    await ctx.js(
      `const box = document.activeElement; box.value = 'tax'; box.dispatchEvent(new Event('input', { bubbles: true })); return true`,
    );

    await ctx.link(url);
    const { key } = await ctx.halfOf(url);

    await waitFor(async () => (await ctx.win()).panes[key]?.up, { what: 'the page up', every: 100 });

    await waitFor(() => ctx.page(key, `return document.readyState === 'complete' && !!document.querySelector('h1')`), {
      what: 'the page read',
      every: 100,
    });

    // the page has them: the bar, on the word the board had
    await act('keys', { key });
    await act('open');
    const bar = await says('1 of 3', 'the word the board had, what does not show left out');

    ctx.assert.equal(bar.word, 'tax');
    ctx.assert.equal(await ctx.js(`return document.querySelectorAll('.fbox').length`), 0, 'the box on the board gone');
    ctx.assert.equal(bar.typing, true, 'the keys in it');
    ctx.assert.deepEqual([Math.round(bar.right), Math.round(bar.top), bar.high], [14, 8, 34], "in the box's place");

    const inks = await ctx.js(
      `const hex = name => { const [r, g, b] = window.peixFindBar()[name]; return [r, g, b].map(part => part.toString(16).padStart(2, '0')).join(''); }; return [hex('ink'), hex('raise'), hex('muted'), hex('miss')]`,
    );

    ctx.assert.deepEqual([bar.ink, bar.ground, bar.said], inks.slice(0, 3), "in the board's colours");
    await ctx.shot('bar');

    await act('next');
    await says('2 of 3', '⌘G, a word cut in two by a tag');
    await act('next');
    await says('3 of 3', '⌘G again');
    ctx.assert.ok((await ctx.page(key, `return scrollY`)) > 1000, 'scrolled to it');
    await act('next');
    await says('1 of 3', 'round to the first');
    await act('previous');
    await says('3 of 3', '⇧⌘G, back round');

    await act('type', { word: 'cafe' });
    await says('1 of 1', 'an accent aside');

    ctx.assert.equal(
      await ctx.js(`return window.peixFindBar().word`),
      'cafe',
      "the board's word is the one typed here",
    );

    await act('type', { word: 'nowhere' });
    ctx.assert.equal((await says('None', 'a miss')).said, inks[3], "in the board's red");

    await act('done');
    const shut = await act('look');

    ctx.assert.deepEqual([shut.on, shut.onPage], [false, true], 'esc: the bar gone, the page has the keys');
    ctx.assert.equal(await ctx.page(key, `return String(getSelection())`), '', 'nothing left lit');
    return { inks, wide: bar.wide };
  } finally {
    site.close();
  }
}
