// A link to a heading (2026-12-31), as a document's table of contents is written: a press in a file's tab goes to the
// heading, the second of the same words by its -1, and one with no heading says so; none of them opens a window or moves
// the board's own address. In a chat's reply, where there is no heading to go to, it is its words.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto' };

const HEADS = ['Install', "What's new — `v2`?", 'Install', 'Último passo'];
const LINKS = ['#install', '#whats-new--v2', '#install-1', '#%C3%BAltimo-passo', '#nowhere'];

export default async function (ctx) {
  const { assert } = ctx;
  const cwd = join(realpathSync(tmpDir('peix-heads-')), 'widgets');

  mkdirSync(cwd);

  writeFileSync(
    join(cwd, 'GUIDE.md'),
    [
      '# Guide',
      LINKS.map((href, index) => `- [Go ${index}](${href})`).join('\n'),
      ...HEADS.map(head => `## ${head}\n\n${'Words of it.\n\n'.repeat(40)}`),
    ].join('\n\n'),
  );

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Guide', prompt: 'where?', reply: 'In GUIDE.md, under [Install](#install).', at: new Date() },
  ]);

  const { id } = chats[0];
  const opened = [];

  ctx.on('Target.targetCreated', ({ targetInfo }) => targetInfo.type === 'page' && opened.push(targetInfo.url));
  await ctx.send('Target.setDiscoverTargets', { discover: true });
  opened.length = 0; // the page's own
  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelector('#log a[data-path][href]')`, { what: 'the file, found' });

  assert.equal(
    await ctx.evaluate(
      `[...document.querySelectorAll('#log .msg a')].some(link => /Install/.test(link.textContent) || /#/.test(link.getAttribute('href')))`,
    ),
    false,
    'words in a reply',
  );

  assert.match(await ctx.evaluate(`document.querySelector('#log').innerText`), /under Install\./);
  await ctx.evaluate(`document.querySelector('#log a[data-path][href]').click()`);
  await ctx.waitFor(`document.querySelector('.fvdoc h2')`, { what: 'the document' });
  await ctx.settle();
  const at = await ctx.evaluate('location.href');

  /** A press on the link, and the heading then at the top. */
  const press = async index => {
    await ctx.evaluate(`document.querySelector('.fvdoc').parentElement.scrollTop = 0`);

    const { x, y } = await ctx.evaluate(
      `(rect => ({ x: rect.x + 8, y: rect.y + rect.height / 2 }))([...document.querySelectorAll('.fvdoc a')].find(link => link.textContent === 'Go ${index}').getBoundingClientRect())`,
    );

    for (const type of ['mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }

    return ctx.evaluate(
      `(body => ({ top: body.scrollTop, head: [...body.querySelectorAll('h2')].findIndex(head => Math.abs(head.getBoundingClientRect().top - body.getBoundingClientRect().top) < 40) }))(document.querySelector('.fvdoc').parentElement)`,
    );
  };

  for (const index of HEADS.keys()) {
    const { head } = await press(index);

    assert.equal(head, index, `${LINKS[index]} goes to its heading`);
    if (index === 1) await ctx.shot('at');
  }

  assert.equal((await press(HEADS.length)).top, 0, 'no such heading: it stays');
  await ctx.waitFor(`/No heading here/.test(document.querySelector('.note')?.textContent)`, { what: 'and says so' });
  assert.equal(await ctx.evaluate('location.href'), at, 'the board’s address');
  assert.deepEqual(opened, [], 'no window');
}
