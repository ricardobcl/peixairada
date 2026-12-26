// Settings › Updates where an update is not simply there to take: on releases, a checkout with commits of its own and
// others on the remote, none a release, has moved apart from it, with the way to put them together. The server's side is
// test/update*.test.mjs; the checkout is their throwaway one (test/update-project.mjs).
import { project } from '../../test/update-project.mjs';

const repo = project();

export const meta = {
  server: true,
  env: { ...repo.env, UPDATE_CHANNEL: 'releases', UPDATE_QUIET_MS: '0', APP_LOOK_MS: '300' },
};

export default async function (ctx) {
  const out = {};

  const row = () =>
    ctx.evaluate(`({
      word: document.querySelector('#updWord').textContent,
      say: document.querySelector('#updSay').textContent,
      more: document.querySelector('#updMore div').textContent,
      button: document.querySelector('#updBtn').textContent,
      bar: document.querySelector('#sbRight .upg')?.textContent ?? null,
    })`);

  const look = async (body = {}) => {
    const from = new Date().toISOString();

    await ctx.server.post('api/update', body);

    await ctx.waitFor(`!window.peix.update()?.busy && window.peix.update()?.checkedAt > ${JSON.stringify(from)}`, {
      what: 'a look',
    });

    return row();
  };

  const shot = async name => {
    await ctx.evaluate(`document.querySelector('#updMore').open = true`);
    await ctx.evaluate(`document.querySelector('#updRow').scrollIntoView({ block: 'center' })`);
    await ctx.settle();

    await ctx.shot(
      name,
      await ctx.evaluate(
        `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('#settings').getBoundingClientRect())`,
      ),
    );
  };

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stSystem').click()`);

  repo.push({ 'README.md': 'theirs\n' }, 'theirs');
  repo.push({ 'README.md': 'theirs again\n' }, 'theirs again');
  repo.commit({ 'notes.md': 'mine\n' }, 'mine');
  out.apart = await look();
  ctx.assert.deepEqual([out.apart.word, out.apart.bar], ['Diverged', null]);
  ctx.assert.match(out.apart.say, /^1 commit here and 2 on origin\/main since, none a release · looked/);
  ctx.assert.match(out.apart.more, /git pull --rebase puts the one here on top, then Check now/);
  await shot('1-apart');

  return out;
}
