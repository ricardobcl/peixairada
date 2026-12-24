// A long diff in the changes tab, drawn as it is scrolled (chat/diff.js). 3,600 changed lines over 12 files: what this
// checks is that a few hundred rows are on the page and yet the bar at the side is as long as all of them; that wherever
// it is scrolled the lines are there; ⌘F finds a word on the last line of the last file, counts over every file, and
// steps to a line not drawn; the same diff read again draws nothing anew, a comment being typed left alone; another one
// keeps the place, and a comment far down is under its line; a copy has the lines that were never drawn; and a long line
// scrolled sideways leaves the file's name in sight.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const FILES = 12;
const ROWS = 300;
const repo = join(realpathSync(tmpDir('peix-big-')), 'shop');

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { stdio: 'pipe' });

const path = file => `src/part${String(file).padStart(2, '0')}.js`;

const rows = file =>
  Array.from(
    { length: ROWS },
    (_, row) =>
      `export const value${row} = (items, tax = ${row}) => items.reduce((sum, item) => sum + item.price, ${file}); // f${file}r${row}`,
  );

const write = (file, lines) => writeFileSync(join(repo, path(file)), `${lines.join('\n')}\n`);

mkdirSync(join(repo, 'src'), { recursive: true });
git('init', '-q', '-b', 'main');
for (let file = 0; file < FILES; file++) writeFileSync(join(repo, path(file)), '');
git('add', '.');
git('commit', '-q', '-m', 'base');
for (let file = 0; file < FILES; file++) write(file, rows(file));

export const meta = { server: true, fixture: 'auto', prefs: { changesScope: 'uncommitted' } };

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: repo, title: 'Price everything', prompt: 'price them', reply: 'Done.', at: new Date(Date.now() - 60_000) },
  ]);

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${chats[0].id}"]')`, { what: 'its card' });
  await ctx.openChat(chats[0].id);
  await ctx.key('KeyD');
  await ctx.waitFor(`document.querySelector('#chg .dl')`, { what: 'the diff' });
  await ctx.settle();

  const drawn = () => ctx.evaluate(`document.querySelectorAll('#chg .dl').length`);

  out.tall = await ctx.evaluate(`document.querySelector('#chg .cdiff').scrollHeight`);
  out.first = await drawn();
  assert.ok(out.tall >= FILES * (ROWS + 1) * 19, `as tall as every line: ${out.tall}`);
  assert.ok(out.first < 400, `and few of them drawn: ${out.first}`);

  // each place it is scrolled to has its lines, in the frame that shows it
  const seen = to =>
    ctx.evaluate(
      `(async () => {
        const box = document.querySelector('#chg .cdiff');
        box.scrollTop = ${to};
        await new Promise(requestAnimationFrame);
        const { left, top, height } = box.getBoundingClientRect();
        return [0.2, 0.5, 0.9].map(part => document.elementFromPoint(left + 150, top + height * part)?.closest('.dl, .fh')?.textContent || 'nothing');
      })()`,
    );

  for (const part of [0.5, 0.97, 0.1]) {
    const there = await seen(Math.round(out.tall * part));

    assert.ok(!there.includes('nothing'), `lines at ${part}: ${JSON.stringify(there)}`);
  }

  // the rows are the height the blocks said they would be
  assert.equal(
    await ctx.evaluate(`document.querySelector('#chg .cdiff').scrollHeight`),
    out.tall,
    'no taller once drawn',
  );

  await seen(0);

  // ⌘F: a word on the last line, not drawn yet or not; and one on every line
  const type = word =>
    ctx.evaluate(
      `(el => { el.value = ${JSON.stringify(word)}; el.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('.fbox input'))`,
    );

  const now = () =>
    ctx.evaluate(
      `(() => {
        const hit = [...(CSS.highlights.get('findnow') || [])][0];
        const row = hit?.startContainer.parentElement.closest('.dl, .fh');
        const at = row?.getBoundingClientRect();
        const box = document.querySelector('#chg .cdiff').getBoundingClientRect();
        return { count: document.querySelector('.fnum')?.textContent, on: row?.querySelector('code')?.textContent.slice(-6) || null, seen: !!at && at.top > box.top && at.bottom < box.bottom, ticks: document.querySelectorAll('.fticks i').length };
      })()`,
    );

  await ctx.evaluate(`document.querySelector('#chg .fh').click()`);

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', metaKey: true, bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`document.querySelector('.fbox input')`, { what: 'the find box' });
  await type('F7R299');
  await ctx.waitFor(`document.querySelector('.fnum')?.textContent === '1 of 1'`, { what: 'one match' });
  await ctx.settle();
  out.far = await now();
  assert.deepEqual(out.far, { count: '1 of 1', on: 'f7r299', seen: true, ticks: 1 });
  await ctx.shot('found');
  await type('r150');

  await ctx.waitFor(`document.querySelector('.fnum')?.textContent.endsWith('of ${FILES}')`, {
    what: 'one in each file',
  });

  assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#chg .fh[data-found="1"]').length`),
    FILES,
    'each file’s count on its head, drawn or not',
  );

  await ctx.evaluate(
    `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.settle();
  out.step = await now();
  assert.ok(out.step.seen && /r150$/.test(out.step.on), `the next one, in sight: ${JSON.stringify(out.step)}`);

  await ctx.evaluate(
    `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
  );

  // a comment far down, and one half written; the same diff read again
  await seen(out.tall);

  const last = `document.querySelector('#chg .cfile[data-path="${path(FILES - 1)}"] .dl[data-b="${ROWS - 1}"]')`;

  await ctx.evaluate(`${last}.querySelector('.dlp').click()`);

  await ctx.evaluate(
    `(el => { el.value = 'round it'; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, cancelable: true })); })(document.querySelector('#chg .lnote textarea'))`,
  );

  await ctx.waitFor(`document.querySelector('#chg .lcmt')`, { what: 'the comment' });
  await ctx.settle();
  await ctx.shot('comment');
  await ctx.evaluate(`${last}.previousElementSibling.querySelector('.dlp').click()`);

  await ctx.evaluate(
    `(el => { el.value = 'half a tho'; el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); window.wasRow = ${last}; window.wasBox = el; })(document.querySelector('#chg .lnote textarea'))`,
  );

  const reload = `document.querySelector('#chg [data-bar="reload"]')`;

  const asked = await ctx.evaluate(
    `performance.getEntriesByType('resource').filter(one => /changes\\?scope/.test(one.name)).length`,
  );

  await ctx.evaluate(`${reload}.click()`);

  await ctx.waitFor(
    `performance.getEntriesByType('resource').filter(one => /changes\\?scope/.test(one.name)).length > ${asked}`,
    { what: 'the diff read again' },
  );

  await ctx.sleep(150);

  assert.deepEqual(
    await ctx.evaluate(
      `[window.wasRow === ${last}, window.wasBox === document.activeElement, document.querySelector('#chg .lnote textarea').value]`,
    ),
    [true, true, 'half a tho'],
    'nothing drawn anew, the box with its keys',
  );

  // another diff: the place kept, the comment under its line though all above it is not drawn
  await ctx.evaluate(`document.querySelector('#chg .lnote [data-note="cancel"]').click()`);
  const was = await ctx.evaluate(`document.querySelector('#chg .cdiff').scrollTop`);

  write(0, [...rows(0), '// one more']);
  await ctx.evaluate(`${reload}.click()`);
  await ctx.waitFor(`window.wasRow !== ${last} && !window.wasRow.isConnected`, { what: 'the diff drawn again' });
  assert.equal(await ctx.evaluate(`document.querySelector('#chg .cdiff').scrollTop`), was, 'its place kept');
  await seen(0);
  await ctx.evaluate(`window.wasRow = null`);
  write(0, rows(0));
  await ctx.evaluate(`window.wasRow = document.querySelector('#chg .dl'); ${reload}.click()`);
  await ctx.waitFor(`!window.wasRow.isConnected`, { what: 'and again, from the top' });

  assert.match(
    await ctx.evaluate(`document.querySelector('#chg .lcmt').previousElementSibling.textContent`),
    new RegExp(`f${FILES - 1}r${ROWS - 2}$`),
    'the comment under its line',
  );

  assert.ok((await drawn()) < 500, 'and still few of them drawn');

  // everything selected and copied: the lines never drawn are in it, once each
  const copied = await ctx.evaluate(
    `(() => {
      getSelection().selectAllChildren(document.querySelector('#chg .cdiff'));
      const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true });
      document.querySelector('#chg .cdiff').dispatchEvent(copy);
      getSelection().removeAllRanges();
      return copy.clipboardData.getData('text/plain').split('\\n');
    })()`,
  );

  assert.equal(copied.length, FILES * (ROWS + 2), 'a row a line, a hunk’s head and a name a file');
  assert.equal(copied.filter(line => /\/\/ f6r\d+$/.test(line)).length, ROWS, 'a file never seen, whole');

  // sideways: the name stays, and the comment is as wide as the pane has room for
  out.side = await ctx.evaluate(
    `(async () => {
      const box = document.querySelector('#chg .cdiff');
      box.scrollLeft = 300;
      await new Promise(requestAnimationFrame);
      const { left, right } = box.getBoundingClientRect();
      const head = document.querySelector('#chg .fh').getBoundingClientRect();
      return { by: box.scrollLeft, left: Math.round(head.left - left), right: Math.round(head.right - right) };
    })()`,
  );

  assert.ok(out.side.by > 100, 'the lines are longer than the pane');
  assert.deepEqual([out.side.left, out.side.right], [0, 0], 'the file’s name and counts where they were');
  await ctx.shot('sideways');
  return out;
}
