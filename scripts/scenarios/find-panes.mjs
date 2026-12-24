// ⌘F in the changes and in the timeline (2026-12-21). What this checks: with the changes tab clicked last ⌘F searches
// every file of it, a count on each file's head and in the list, ⏎ from one file into the next, the match in sight; the
// same diff read again keeps them; esc leaves nothing. With the timeline clicked it lights what was said and done there, the newest
// first, its folds open meanwhile and folded again after.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chatLines, makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const repo = join(realpathSync(tmpDir('peix-fnd-')), 'shop');

mkdirSync(join(repo, 'src'), { recursive: true });

const git = (...args) =>
  execFileSync('git', ['-C', repo, ...args], {
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@t',
    },
  });

const filler = Array.from({ length: 80 }, (_, index) => `export const row${index} = ${index};`);

git('init', '-q', '-b', 'main');
writeFileSync(join(repo, 'README.md'), '# shop\n');
git('add', '.');
git('commit', '-q', '-m', 'base');
writeFileSync(join(repo, 'README.md'), '# shop\n\nNow with Tax.\n');
writeFileSync(join(repo, 'src', 'cart.js'), `${filler.join('\n')}\nexport const withTax = tax => tax;\n`);
writeFileSync(join(repo, 'src', 'other.js'), 'export const other = 1;\n');

export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const now = Date.now();
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd: repo,
      title: 'Add tax',
      prompt: 'add a tax to the cart total',
      reply: 'Done — the total takes a tax rate.',
      at: new Date(now - 3_600_000),
      lines: id =>
        chatLines({
          id,
          cwd: repo,
          at: new Date(now - 1_800_000),
          prompt: 'and the row numbers?',
          reply: 'No tax there.',
        }),
    },
  ]);

  const [chat] = chats;

  const look = pane =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const pane = document.querySelector(${JSON.stringify(pane)});
          const now = [...(CSS.highlights.get('findnow') || [])][0];
          const range = document.createRange();
          if (now) { range.setStart(now.startContainer, now.startOffset); range.setEnd(now.endContainer, now.endOffset); }
          const at = now && range.getBoundingClientRect(), box = pane.getBoundingClientRect();
          return {
            count: document.querySelector('.fnum')?.textContent ?? null, lit: CSS.highlights.get('find')?.size || 0, ticks: document.querySelectorAll('.fticks i').length,
            heads: Object.fromEntries([...document.querySelectorAll('#chg .fh[data-found]')].map(el => [el.parentElement.dataset.path, el.dataset.found])), files: [...document.querySelectorAll('#chg .cf[data-found]')].map(el => el.dataset.path),
            now: now ? now.startContainer.parentElement.closest('.dl, .fh, .tvr').textContent : null, file: now?.startContainer.parentElement.closest('.cfile')?.dataset.path || null,
            seen: !!at && at.top > box.top && at.bottom < box.bottom, wide: pane.getBoundingClientRect().width,
          };
        })())`,
      )
      .then(JSON.parse);

  const press = (key, mods = {}) =>
    ctx.evaluate(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify(key.length === 1 ? `Key${key.toUpperCase()}` : key)}, bubbles: true, cancelable: true, ...${JSON.stringify(mods)} }))`,
    );

  const type = word =>
    ctx.evaluate(
      `(el => { el.value = ${JSON.stringify(word)}; el.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('.fbox input'))`,
    );

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${chat.id}"]')`, { what: 'its card' });
  await ctx.openChat(chat.id);
  await ctx.key('KeyD');

  await ctx.waitFor(`document.querySelector('#chg [data-bar="scope"]')`, {
    what: 'the changes',
    timeout: 10_000,
  });

  await ctx.evaluate(
    `document.querySelector('#chg [data-bar="scope"]').click(); [...document.querySelectorAll('#ctxm button')].find(row => row.textContent.startsWith('uncommitted')).click()`,
  );

  await ctx.waitFor(`document.querySelectorAll('#chg .cf').length === 3`, { what: 'every uncommitted file' });
  await ctx.settle();

  // the changes
  await press('f', { metaKey: true });
  await type('tax');
  out.first = await look('#chg .cdiff');

  ctx.assert.deepEqual(
    [out.first.count, out.first.heads, out.first.files, out.first.file],
    ['1 of 4', { 'README.md': '1', 'src/cart.js': '3' }, ['README.md', 'src/cart.js'], 'README.md'],
    'across every file',
  );

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[getComputedStyle(document.querySelector('#chg .fh[data-found]'), '::before').content, getComputedStyle(document.querySelector('#chg .cf[data-found]'), '::after').content]`,
    ),
    ['"1"', '"1"'],
    'said on its head and in the list',
  );

  await press('Enter');
  out.next = await look('#chg .cdiff');
  ctx.assert.deepEqual([out.next.file, out.next.seen], ['src/cart.js', true], 'into the next file, in sight');
  ctx.assert.ok(out.next.ticks > 1, 'marked down the edge');
  await ctx.settle();
  await ctx.shot('changes');
  await ctx.evaluate(`document.querySelector('#chg [data-bar="reload"]').click()`);
  await ctx.sleep(500);
  out.again = await look('#chg .cdiff');
  ctx.assert.deepEqual([out.again.count, out.again.lit], ['2 of 4', 4], 'read again, and where you were');
  await press('Escape');
  out.shut = await look('#chg .cdiff');
  ctx.assert.deepEqual([out.shut.lit, out.shut.ticks, out.shut.heads], [0, 0, {}], 'nothing left');

  // the timeline
  await ctx.key('KeyJ');
  await ctx.waitFor(`document.querySelectorAll('#tv .tvr').length > 1`, { what: 'the timeline' });
  await ctx.settle();

  const folded = await ctx.evaluate(`document.querySelector('#tv [data-bar="all"]').getAttribute('aria-pressed')`);

  await press('f', { metaKey: true });
  out.line = await look('#tv .tvl');
  ctx.assert.match(out.line.count, /^1 of [3-9]$/, 'the last word, looked for here');
  ctx.assert.match(out.line.now, /No tax there/, 'the newest first');
  await press('Enter');
  ctx.assert.match((await look('#tv .tvl')).now, /takes a tax rate|add a tax/, '⏎ an older one');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#tv [data-bar="all"]').getAttribute('aria-pressed')`),
    'true',
    'nothing folded meanwhile',
  );

  await ctx.settle();
  await ctx.shot('timeline');
  await press('Escape');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#tv [data-bar="all"]').getAttribute('aria-pressed')`),
    folded,
    'folded again',
  );

  return { changes: out.first.count, timeline: out.line.count };
}
