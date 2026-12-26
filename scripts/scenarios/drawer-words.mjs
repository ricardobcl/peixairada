// The transcript's links on the terminal that covers it (term-read.js). A path Claude Code broke at the end of a row, a
// PR's short name and a ticket were links in the transcript and plain words in the drawer. The fake claude draws a reply
// as the real one does at that width (its own wrap, `words (address)` for a file's link, list marks, a table's frame).
// What this checks: each row carries the anchors that stand there, one broken over two rows a link on both; the same name
// twice in a reply goes, each time, where that one goes; a row the transcript has not (a tool's) has the chat's PRs by its
// own words and no link of another place; and a click on a broken path opens the whole of it.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = realpathSync(tmpDir('peix-words-'));
const cwd = join(dir, 'widgets');
const screen = join(dir, 'screen.json');
const prs = join(dir, 'prs.json');

writeFileSync(prs, JSON.stringify({ 'acme/widgets#12': { state: 'OPEN', title: 'The totals' } }));

const LONG = `${cwd}/packages/orders/src/server/repositories/order-totals.integration.test.mjs:118:7`;

for (const file of [
  'src/orders/totals.mjs',
  'api/index.mjs',
  'docs/run.md',
  'src/todo.mjs',
  'web/index.mjs',
  'src/cart.mjs',
  LONG.slice(cwd.length + 1, -6),
]) {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), 'x\n');
}

const reply = `Found it. The join in \`src/orders/totals.mjs:42\` counts refunds twice; see [totals.mjs:42](src/orders/totals.mjs#L42) and ${LONG} for the test, on widgets#12.

First, the API:

- [index.mjs](api/index.mjs)
- [run it](docs/run.md)
- [ ] [todo.mjs](src/todo.mjs)

Then the web:

- [index.mjs](web/index.mjs)

| file | why |
|---|---|
| [cart.mjs](src/cart.mjs) | rounding |`;

writeFileSync(
  screen,
  JSON.stringify({
    screen: [
      '⏺ Update(src/orders/totals.mjs)',
      '  ⎿  Merged widgets#12 into main',
      '',
      '⏺ Found it. The join in src/orders/totals.mjs:42 counts refunds twice; see totals.mjs:42',
      '  (src/orders/totals.mjs#L42) and',
      `  ${LONG.slice(0, LONG.indexOf('ories/'))}`,
      '  ories/order-totals.integration.test.mjs:118:7 for the test, on widgets#12.',
      '',
      '  First, the API:',
      '',
      '  - index.mjs (api/index.mjs)',
      '  - run it (docs/run.md)',
      '  - [ ] todo.mjs (src/todo.mjs)',
      '',
      '  Then the web:',
      '',
      '  - index.mjs (web/index.mjs)',
      '',
      '  ┌─────────────────────────┬──────────┐',
      '  │          file           │   why    │',
      '  ├─────────────────────────┼──────────┤',
      '  │ cart.mjs (src/cart.mjs) │ rounding │',
      '  └─────────────────────────┴──────────┘',
      '',
    ],
  }),
);

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: {
    FAKE_SCREEN: screen,
    FAKE_TUI: 'fullscreen',
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: prs,
  },
};

export default async function (ctx) {
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'The totals drift',
      prompt: 'why? https://github.com/acme/widgets/pull/12',
      reply,
      at: new Date(Date.now() - 60_000),
    },
  ]);

  const { id } = chats[0];

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'its card' });
  await ctx.openChat(id);

  await ctx.waitFor(`document.querySelector('#log a.plnk')`, {
    what: 'the PR linked in the transcript',
    timeout: 15_000,
  });

  await ctx.key('KeyC');
  await ctx.waitFor(`window.peix.screen().some(row => row.includes('rounding'))`, { what: 'the reply on the screen' });
  await ctx.waitPrompt(30_000, 0);
  await ctx.settle();

  // the links of the row that says `words`, as `text → where`
  const linksAt = words =>
    ctx.evaluate(`(async () => {
      const xt = window.peix.xt(0), buffer = xt.buffer.active;
      for (let at = 0; at < buffer.length; at++) {
        if (!buffer.getLine(at).translateToString(true).replaceAll('\\u00a0', ' ').includes(${JSON.stringify(words)})) continue;
        return (await window.peix.links(at + 1, 0)).map(link => link.text + ' → ' + link.href.replace('vscode://file', '').replace(${JSON.stringify(cwd)}, '.') + ' @' + (link.range.start.y - at - 1) + '..' + (link.range.end.y - at - 1));
      }
      return null;
    })()`);

  const pr = 'widgets#12 → https://github.com/acme/widgets/pull/12 @0..0';

  out.first = await linksAt('Found it.');

  ctx.assert.ok(
    out.first.includes('src/orders/totals.mjs:42 → ./src/orders/totals.mjs:42 @0..0'),
    'a path of its text',
  );

  ctx.assert.ok(out.first.includes('totals.mjs:42 → ./src/orders/totals.mjs:42 @0..1'), 'a link over two rows');
  out.second = await linksAt('(src/orders/totals.mjs#L42)');
  ctx.assert.ok(out.second.includes('totals.mjs:42 → ./src/orders/totals.mjs:42 @-1..0'), 'and on the second of them');
  const long = `${LONG} → ${LONG.replace(cwd, '.')}`;

  ctx.assert.ok(
    (await linksAt('/server/reposit')).includes(`${long} @0..1`),
    'the path cut at the end of the row, whole',
  );

  out.third = await linksAt('ories/order-totals');

  ctx.assert.deepEqual(
    out.third.filter(link => !link.startsWith('ories')),
    [`${long} @-1..0`, pr],
    'its other half, and the PR by its short name',
  );

  // the same name twice, each its own
  const own = async words => (await linksAt(words))[0];

  ctx.assert.equal(await own('(api/index.mjs)'), 'index.mjs → ./api/index.mjs @0..0');
  ctx.assert.equal(await own('(web/index.mjs)'), 'index.mjs → ./web/index.mjs @0..0');
  ctx.assert.equal(await own('(docs/run.md)'), 'run it → ./docs/run.md @0..0');
  ctx.assert.equal(await own('(src/todo.mjs)'), 'todo.mjs → ./src/todo.mjs @0..0', 'a task');
  ctx.assert.equal(await own('(src/cart.mjs)'), 'cart.mjs → ./src/cart.mjs @0..0', 'in a table');

  // a tool's row: its own words
  out.tool = await linksAt('Merged widgets#12');
  ctx.assert.deepEqual(out.tool, [pr]);

  // the second half pressed, the whole path: ⌥ in the editor, a click beside. The attach's repaint moves the rows:
  // pressed again until it opens
  const opened = () => ctx.evaluate(`window.__posts.filter(post => post.type === 'external').map(post => post.url)`);

  const beside = () =>
    ctx.evaluate(`[...document.querySelectorAll('.ptab[data-tab^="file:"]')].map(tab => tab.dataset.tab.slice(5))`);

  const press = async (modifiers, done) => {
    for (let attempt = 0; attempt < 30 && !(await done()).length; attempt++) {
      const at = await ctx.evaluate(`(() => {
        const rows = window.peix.screen(0), y = rows.findIndex(row => row.includes('ories/order-totals'));
        const box = document.querySelector('#termBody .xterm-screen').getBoundingClientRect(), grid = window.peix.grid();
        return { x: box.left + 10.5 * box.width / grid.cols, y: box.top + (y + 0.5) * box.height / grid.rows };
      })()`);

      for (const dx of [-60, 0]) {
        await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + dx, y: at.y });
      }

      await ctx.sleep(200);
      if ((await ctx.evaluate(`window.peix.xt(0)._core.linkifier.currentLink?.link.text`)) !== LONG) continue;

      if (!out.says) {
        await ctx.sleep(500); // it waits a moment; a repaint meanwhile let the link go, and the tip with it
        out.says = await ctx.evaluate(`document.querySelector('#tip:popover-open')?.innerText`);
        if (!out.says) continue;
        await ctx.shot('says');
      }

      for (const type of ['mousePressed', 'mouseReleased']) {
        await ctx.send('Input.dispatchMouseEvent', {
          type,
          x: at.x,
          y: at.y,
          button: 'left',
          clickCount: 1,
          modifiers,
        });
      }
    }

    return done();
  };

  out.opened = await press(1, opened);
  ctx.assert.deepEqual(out.opened, [`vscode://file${LONG}`], '⌥-click: the whole path in the editor, once');
  ctx.assert.match(out.says, /order-totals\.integration\.test\.mjs:118:7\nclick: beside · ⌘: behind · ⌥: in VS Code$/);
  ctx.assert.deepEqual(await beside(), []);
  out.beside = await press(0, beside);
  ctx.assert.deepEqual(out.beside, [LONG.slice(0, -6)], 'a click: beside');
  return out;
}
