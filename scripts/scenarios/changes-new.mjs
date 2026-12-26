// New files in the changes tab that are not read whole (server/changes.mjs): one of 1 MB or more says it is too long, a
// picture that it is one, neither +0 −0; with nothing but such files the header still has its button, which counts them;
// and past the 200 read, the foot and the count say how many more there are.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const repo = join(realpathSync(tmpDir('peix-chg-new-')), 'shop');

mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
writeFileSync(join(repo, 'orders.json'), '{ "id": 1 }\n'.repeat(100_000));
writeFileSync(join(repo, 'shot.png'), Buffer.concat([Buffer.from([0x89, 0x50, 0]), Buffer.alloc(1_200_000, 1)]));

export const meta = { server: true, fixture: 'auto', size: [1500, 940] };

export default async function (ctx) {
  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: repo, title: 'The orders', prompt: 'x', reply: 'Done.', at: new Date() },
  ]);

  const [{ id }] = chats;
  const chip = `document.querySelector('#diffBtn')?.textContent`;

  await ctx.waitFor(`window.peix.session('${id}')`, { what: 'the chat' });
  await ctx.openChat(id);
  await ctx.waitFor(`${chip} === '2 files'`, { what: 'the header’s button, of files alone' });
  await ctx.evaluate(`document.querySelector('#diffBtn').click()`);

  await ctx.waitFor(`document.querySelectorAll('#chg .cfile').length === 2`, { what: 'both' });

  const rows = await ctx.evaluate(
    `[...document.querySelectorAll('#chg .cfile')].map(sec => [...sec.querySelectorAll('.fp, em, .cempty')].map(el => el.textContent))`,
  );

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#chg .cdiff > .cempty').length`),
    0,
    'nothing else left out',
  );

  ctx.assert.deepEqual(rows, [
    ['orders.json', 'long', 'too long to show here'],
    ['shot.png', 'bin', 'a binary file'],
  ]);

  await ctx.settle();
  await ctx.shot('not-read');

  for (let count = 100; count < 310; count++) writeFileSync(join(repo, `n${count}.txt`), 'x\n');
  await ctx.evaluate(`document.querySelector('#chg [data-bar="reload"]').click()`);
  const foot = `[...document.querySelectorAll('#chg .cdiff > .cempty')].at(-1)?.textContent`;

  await ctx.waitFor(`/12 more new files/.test(${foot})`, { what: 'how many more' });
  ctx.assert.match(await ctx.evaluate(`document.querySelector('#chg').textContent`), /212 files/);
  await ctx.evaluate(`document.querySelector('#chg .cdiff').scrollTop = 1e6`);
  await ctx.settle();
  await ctx.shot('more');
  return { rows };
}
