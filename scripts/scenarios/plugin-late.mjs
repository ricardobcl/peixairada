// A plugin slow to answer never holds the board (js/plugins.js, extApi): the browser opens six connections to one
// server, and the board's stream keeps one. With seven reads of a plugin's out and none answered, a chat pressed shows
// its words, two of the seven have reached the plugin, and what is pressed for (a POST) is answered past them; answered
// at last, the rest are sent and answered too, each once.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-pllate-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'late');
const config = join(box, 'config.json');
const READS = 7;

mkdirSync(work);
mkdirSync(dir, { recursive: true });

writeFileSync(
  join(dir, 'plugin.json'),
  JSON.stringify({ name: 'late', api: 8, server: 'server.mjs', page: 'page.js' }),
);

writeFileSync(
  join(dir, 'server.mjs'),
  `let answer;
const answered = new Promise(resolve => (answer = resolve));
const asked = [];
export const start = ctx => ctx.route(async ({ method, path }) => {
  if (method === 'POST') {
    if (path === '/answer') answer();
    return { body: { asked } };
  }
  asked.push(path);
  await answered;
  return { body: { path } };
});\n`,
);

writeFileSync(join(dir, 'page.js'), `window.acmeLate = window.peix.ext.register('late', {});\n`);
writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hello there.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const [chat] = fixture.chats;

  await ctx.waitFor(`!!window.acmeLate && !!document.querySelector('#slist > .card')`, {
    what: 'the plugin and a card',
  });

  await ctx.evaluate(`(() => {
    window.acmeGot = [];
    for (let n = 1; n <= ${READS}; n++) window.acmeLate.api('GET', '/read-' + n).then(data => window.acmeGot.push(data.path));
  })()`);

  await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${chat.id}"]').click()`);

  await ctx.waitFor(`document.querySelector('#log')?.textContent.includes('Hello there.')`, {
    timeout: 5000,
    what: "the chat's words, the plugin's reads still out",
  });

  out.before = await ctx.evaluate(`window.acmeLate.api('POST', '/look').then(data => [data.asked, window.acmeGot])`);
  ctx.assert.deepEqual(out.before, [['/read-1', '/read-2'], []], 'two reads out, a press answered past them');

  await ctx.evaluate(`window.acmeLate.api('POST', '/answer').then(() => true)`);
  await ctx.waitFor(`window.acmeGot.length === ${READS}`, { timeout: 5000, what: 'every read answered' });
  out.after = await ctx.evaluate(`window.acmeLate.api('POST', '/look').then(data => data.asked)`);

  ctx.assert.deepEqual(
    out.after,
    Array.from({ length: READS }, (_, index) => `/read-${index + 1}`),
    'each sent once, in turn',
  );

  return out;
}
