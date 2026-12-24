// Links a plugin claims (2026-12-20, API 4: plugins.js's `schemes`): `acmeapp:` links in a reply — its own markdown, and
// what the plugin's `links` matcher makes of words — survive the sanitiser and, clicked, are the plugin's `open`, told
// the chat; so is its card line with an `href`. A scheme no one claims loses its link, as before; the web's, an editor's
// or one claimed already cannot be claimed. A plugin's link over the whole of one of the board's — a path, a page the
// markdown made a link of — wins it (API 5); one inside a board link does not.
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
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'envs', api: 8, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  window.acmeOpened = [];
  window.peix.ext.register('envs', {
    schemes: [
      { scheme: 'acmeapp', open: (url, { chat }) => window.acmeOpened.push([url, chat && chat.id]) },
      { scheme: 'vscode', open: () => window.acmeOpened.push(['stolen']) },
    ],
    links: [
      { re: /ENV-(\\d+)/g, href: match => 'acmeapp://env/' + match[1], title: () => 'its environment' },
      { re: /acme-api:([\\w/.-]+:\\d+)/g, href: match => 'acmeapp://code/' + match[1] },
      { re: /https:\\/\\/acme\\.slack\\.com\\/archives\\/\\S+/g, href: match => 'acmeapp://slack/' + encodeURIComponent(match[0]) },
      { re: /run\\.js/g, href: () => 'acmeapp://inside' },
    ],
    under: () => ({ text: '▸ acme-dev', href: 'acmeapp://env/dev' }),
  });
  window.peix.ext.register('rival', { schemes: [{ scheme: 'acmeapp', open: () => window.acmeOpened.push(['rival']) }] });
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

mkdirSync(join(work, 'lib'), { recursive: true });
writeFileSync(join(work, 'lib', 'run.js'), 'run();\n'); // a path is a link where its file is

const fixture = makeFixture(join(box, 'claude'), [
  {
    cwd: work,
    title: 'A chat',
    prompt: 'where does it run?',
    reply:
      'On [acme-dev](acmeapp://env/7), see ENV-9; not [this](otherapp://x) nor [that](javascript:alert(1)). It broke in acme-api:src/app.js:12, said https://acme.slack.com/archives/C01/p123 and lib/run.js:3 too.',
  },
]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const [chat] = fixture.chats;
  const out = {};

  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelector('#log a[href^="acmeapp:"]')`, { what: 'the claimed links' });
  await ctx.waitFor(`document.querySelector('#log a[href^="vscode:"]')`, { what: 'the file found' });

  out.links = await ctx.evaluate(
    `[...document.querySelectorAll('#log .msg a')].map(a => [a.textContent, a.getAttribute('href')])`,
  );

  ctx.assert.deepEqual(out.links, [
    ['acme-dev', 'acmeapp://env/7'],
    ['ENV-9', 'acmeapp://env/9'],
    ['this', null],
    ['that', null],
    // a plugin's link over the whole of the board's wins it (API 5): a path inside its own reference, a page; one
    // inside the board's, or across its edge, does not
    ['acme-api:src/app.js:12', 'acmeapp://code/src/app.js:12'],
    [
      'https://acme.slack.com/archives/C01/p123',
      `acmeapp://slack/${encodeURIComponent('https://acme.slack.com/archives/C01/p123')}`,
    ],
    ['lib/run.js:3', out.links.at(-1)?.[1]],
  ]);

  ctx.assert.match(out.links.at(-1)[1], /^vscode:/, 'a plugin link inside a board link loses');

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
