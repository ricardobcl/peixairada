// Links a plugin claims (2026-12-20, API 4: plugins.js's `schemes`): `acmeapp:` links in a reply — its own markdown, and
// what the plugin's `links` matcher makes of words — survive the sanitiser and, clicked, are the plugin's `open`, told
// the chat; so is its card line with an `href`. A scheme no one claims loses its link, as before; the web's, an editor's
// or one claimed already cannot be claimed.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plscheme-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'envs');
const config = join(box, 'config.json');

mkdirSync(work);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'envs', api: 4, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  window.acmeOpened = [];
  window.peix.ext.register('envs', {
    schemes: [
      { scheme: 'acmeapp', open: (url, { chat }) => window.acmeOpened.push([url, chat && chat.id]) },
      { scheme: 'vscode', open: () => window.acmeOpened.push(['stolen']) },
    ],
    links: [{ re: /ENV-(\\d+)/g, href: match => 'acmeapp://env/' + match[1], title: () => 'its environment' }],
    under: () => ({ text: '▸ acme-dev', href: 'acmeapp://env/dev' }),
  });
  window.peix.ext.register('rival', { schemes: [{ scheme: 'acmeapp', open: () => window.acmeOpened.push(['rival']) }] });
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

const fixture = makeFixture(join(box, 'claude'), [
  {
    cwd: work,
    title: 'A chat',
    prompt: 'where does it run?',
    reply: 'On [acme-dev](acmeapp://env/7), see ENV-9; not [this](otherapp://x) nor [that](javascript:alert(1)).',
  },
]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const [chat] = fixture.chats;
  const out = {};

  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelector('#log a[href^="acmeapp:"]')`, { what: 'the claimed links' });

  out.links = await ctx.evaluate(
    `[...document.querySelectorAll('#log .msg a')].map(a => [a.textContent, a.getAttribute('href')])`,
  );

  ctx.assert.deepEqual(out.links, [
    ['acme-dev', 'acmeapp://env/7'],
    ['ENV-9', 'acmeapp://env/9'],
    ['this', null],
    ['that', null],
  ]);

  await ctx.evaluate(`document.querySelector('#log a[href="acmeapp://env/7"]').click()`);
  await ctx.evaluate(`document.querySelector('#log a[href="acmeapp://env/9"]').click()`);
  await ctx.evaluate(`document.querySelector('#slist > .card .xund[data-href]').click()`);

  out.opened = await ctx.evaluate(`window.acmeOpened`);

  ctx.assert.deepEqual(out.opened, [
    ['acmeapp://env/7', chat.id],
    ['acmeapp://env/9', chat.id],
    ['acmeapp://env/dev', chat.id],
  ]);

  ctx.assert.equal(await ctx.evaluate(`location.href.startsWith('http')`), true, 'the page went nowhere');
  return out;
}
