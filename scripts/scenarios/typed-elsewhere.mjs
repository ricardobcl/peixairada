// A command typed into a chat's zsh takes a moment to be in, and another chat opened meanwhile has the same half, so the
// same terminal. What this checks, a block's Type in zsh pressed and the other chat opened a little after, its own zsh in
// that half: the command is in neither, it is said why, and the first chat gets no second zsh; stayed with, it is typed.
import { mkdirSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join } from 'node:path';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-elsewhere-');
const zdot = join(dir, 'zsh');

for (const name of ['zsh', 'orders', 'wallet']) mkdirSync(join(dir, name));
writeFileSync(join(zdot, '.zshrc'), "PROMPT='%# '\nunset RPROMPT\n");

export const meta = { server: true, fake: true, fixture: 'auto', env: { ZDOTDIR: zdot } };

export default async function (ctx) {
  if (basename(userInfo().shell || 'zsh') !== 'zsh') return { skipped: 'no paste mode in the login shell here' };
  const at = new Date(Date.now() - 60_000);

  const { chats } = makeFixture(ctx.fixture.dir, [
    { cwd: join(dir, 'orders'), title: 'Orders', prompt: 'how?', reply: 'Run:\n\n```bash\necho from-orders\n```', at },
    { cwd: join(dir, 'wallet'), title: 'Wallet', prompt: 'hello', reply: 'Hi.', at },
  ]);

  const [orders, wallet] = chats.map(chat => chat.id);
  const card = id => `document.querySelector('#slist > .card[data-id="${id}"] .title')`;

  const prompt = () =>
    ctx.waitFor(`(window.peix.screen(1) || []).some(row => row.startsWith('%'))`, { what: 'its zsh', timeout: 15_000 });

  await ctx.waitFor(`!!${card(wallet)} && !!${card(orders)}`, { what: 'the cards' });

  for (const id of [wallet, orders]) {
    await ctx.openChat(id);
    await ctx.key('KeyT');
    await prompt();
    await ctx.sleep(300);
  }

  await ctx.waitFor(`document.querySelectorAll('#log pre').length === 1`, { what: 'the block' });
  await ctx.evaluate(`window.peix.offers().then(all => all.length)`);

  await ctx.evaluate(`(async () => {
    const pressed = window.peix.offerPress(0);
    await new Promise(resolve => setTimeout(resolve, 150));
    ${card(wallet)}.click();
    await pressed;
  })()`);

  await prompt();
  await ctx.sleep(600);
  ctx.assert.equal(await ctx.evaluate(`window.peix.state().current`), wallet);
  const typedIn = async () => (await ctx.screen(1)).some(row => row.includes('from-orders'));

  ctx.assert.equal(await typedIn(), false, 'not in the other chat’s zsh');

  await ctx.waitFor(`/you went elsewhere/.test(document.querySelector('.note')?.textContent)`, {
    what: 'why it is not in',
  });

  ctx.assert.equal(
    await ctx.evaluate(`window.peix.session('${orders}').shells.length`),
    1,
    'no second zsh in the first',
  );

  await ctx.openChat(orders);
  await prompt();
  ctx.assert.equal(await typedIn(), false, 'nor in its own, which you had left');
  await ctx.evaluate(`window.peix.offers().then(() => window.peix.offerPress(0))`);

  await ctx.waitFor(`window.peix.screen(1).some(row => row.includes('% echo from-orders'))`, {
    what: 'it typed, stayed with',
  });
}
