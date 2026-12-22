// What plugins say on the cards of the chat list (js/plugin/card.js), by made-up plugins. What this checks: while ⌘F
// narrows the list, a card that shows the words that matched shows them in the place of its own lines, a plugin's
// among them.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plcard-'));
const work = join(box, 'acme');
const config = join(box, 'config.json');

/** A plugin of one page script. */
function plugin(name, api, hooks) {
  const dir = join(box, 'plugins', name);

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name, api, page: 'page.js' }));
  writeFileSync(join(dir, 'page.js'), `window.peix.ext.register('${name}', { ${hooks} });\n`);
}

mkdirSync(work);
plugin('deploy', 8, `under: chat => 'on acme-dev'`);
writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

const fixture = makeFixture(join(box, 'claude'), [
  { cwd: work, title: 'Plain', prompt: 'Look at the parser', reply: 'Hi.' },
]);

const [plain] = fixture.chats;

export const meta = {
  server: true,
  fixture: fixture.dir,
  env: { CONFIG_FILE: config },
  prefs: { cards: 'compact', cardsEven: true },
};

export default async function (ctx) {
  const out = {};
  const card = chat => `document.querySelector('#slist > .card[data-id="${chat.id}"]')`;

  await ctx.waitFor(`${card(plain)}?.querySelector('.xund')`, { what: 'a plugin’s words' });

  // ⌘F: the card says what matched, in the place of its own lines
  await ctx.evaluate(
    `document.querySelector('#slist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`,
  );

  await ctx.cmd('KeyF');
  await ctx.fill('#flist input', 'parser');
  await ctx.waitFor(`${card(plain)}?.querySelector('.fwhy')`, { what: 'the words that matched' });

  out.found = await ctx.evaluate(
    `(el => [el.querySelector('.fwhy').textContent, el.querySelector('.xund').checkVisibility()])(${card(plain)})`,
  );

  ctx.assert.deepEqual(out.found, ['Look at the parser', false], 'what matched, and no plugin’s words under it');
  return out;
}
