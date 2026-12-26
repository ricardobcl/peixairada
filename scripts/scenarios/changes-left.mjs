// The changes tab of a chat you leave. While git is still being read: the answer is not drawn over another chat, and the
// chat has it when you are back, the first time and again once its folder has changed. With a comment half written: it
// waits in its box, whatever is written in another chat's diff, over a reload too, till you cancel it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const repo = join(realpathSync(tmpDir('peix-chg-left-')), 'shop');

const git = (...args) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });

mkdirSync(repo);
writeFileSync(join(repo, 'cart.js'), 'one\n');
git('init', '-q', '-b', 'main');
git('add', '.');
git('commit', '-qm', 'base');
writeFileSync(join(repo, 'cart.js'), 'two\n');

export const meta = { server: true, fixture: 'auto', prefs: { changesScope: 'uncommitted' } };

export default async function (ctx) {
  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: repo, title: 'The cart', prompt: 'x', reply: 'Done.', at: new Date(Date.now() - 60_000) },
    { cwd: repo, title: 'Another', prompt: 'y', reply: 'Hi.', at: new Date(Date.now() - 90_000) },
  ]);

  const [cart, other] = chats.map(chat => chat.id);

  await ctx.waitFor(`window.peix.session('${cart}') && window.peix.session('${other}')`, { what: 'the chats' });
  await ctx.openChat(cart);

  // the diff's answers held on their way, till let go; the header's own counts are not
  await ctx.evaluate(`(() => {
    const asked = window.fetch;

    window.__hold = () => { window.__held = 0; window.__gate = new Promise(done => { window.__letGo = done; }); };
    window.__hold();
    window.fetch = async (url, ...rest) => {
      const answer = await asked(url, ...rest);
      if (!String(url).includes('/api/sessions/${cart}/changes?scope=')) return answer;
      const body = await answer.text();
      window.__held++;
      await window.__gate;
      return new Response(body, { status: answer.status, headers: answer.headers });
    };
  })()`);

  /** Away while the answer is on its way, and back once it has come. */
  const awayAndBack = async () => {
    await ctx.waitFor(`window.__held === 1`, { what: 'git’s answer, on its way' });
    await ctx.openChat(other);
    await ctx.evaluate(`window.__letGo()`);
    await ctx.settle();
    await ctx.openChat(cart);
  };

  const shows = line =>
    ctx.waitFor(
      `!document.querySelector('#chg').hidden && document.querySelector('#chg .dl.add')?.textContent.includes('${line}')`,
      { what: `${line} in the diff` },
    );

  await ctx.key('KeyD');
  await awayAndBack();
  await shows('two');

  // read again after an edit, and left meanwhile: what stood there is not taken for the answer
  await ctx.evaluate(`window.__hold()`);
  writeFileSync(join(repo, 'cart.js'), 'three\n');
  await ctx.evaluate(`document.querySelector('#chg [data-bar="reload"]').click()`);
  await awayAndBack();
  await shows('three');

  // ---- a comment begun in each of two chats, then a reload
  const boxHas = (words, what) =>
    ctx.waitFor(`document.querySelector('#chg .lnote textarea')?.value === ${JSON.stringify(words)}`, { what });

  const begin = async words => {
    await ctx.waitFor(`document.querySelector('#chg .dl.add .dlp')`, { what: 'the diff' });
    await ctx.evaluate(`document.querySelector('#chg .dl.add .dlp').click()`);
    await boxHas('', 'an empty box');
    await ctx.fill('#chg .lnote textarea', words);
  };

  await begin('should it be three?');
  await ctx.openChat(other);
  await ctx.key('KeyD');
  await shows('three');
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#chg .lnote')`), false, 'none of the other chat’s');
  await begin('why three?');
  await ctx.openChat(cart);
  await boxHas('should it be three?', 'the first chat’s words');
  await ctx.reload();
  await boxHas('should it be three?', 'the same after a reload');
  await ctx.settle();
  await ctx.shot('box-after-reload');
  await ctx.openChat(other);
  await boxHas('why three?', 'and the other chat’s');
  await ctx.evaluate(`document.querySelector('#chg .lnote [data-note="cancel"]').click()`);
  await ctx.reload();
  await shows('three');
  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#chg .lnote')`), false, 'cancelled, it is gone');
  return { ok: true };
}
