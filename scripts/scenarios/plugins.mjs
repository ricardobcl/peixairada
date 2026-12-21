// Plugins on the board (2026-11-27, 2026-12-02; on the board's slots since 2026-12-19), two made-up ones: Settings ›
// Plugins says what loaded and what did not, and draws a plugin's own section; a plugin's row on a card's right-click
// and in the launcher asks its own server part; its matcher makes a link of the transcript's words; and its process
// ended — a throw nobody caught — is said there while the board goes on, and Start again brings it back. And
// (2026-12-19) one installed from the pane: a folder typed, looked at, installed once the Mac's dialog (the fake
// osascript's) says yes, running at once, its page part a reload away.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plug-'));
const work = join(box, 'acme');
const config = join(box, 'config.json');

const plugin = (name, files) => {
  const dir = join(box, 'plugins', name);

  mkdirSync(dir, { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(join(dir, file), text);
};

mkdirSync(work);

plugin('hello', {
  'plugin.json': JSON.stringify({ name: 'hello', api: 8, version: '1.0.0', server: 'server.mjs', page: 'page.js' }),
  'server.mjs': `export const start = ctx => {
    ctx.route(({ path }) => {
      if (path === '/fall') setTimeout(() => { throw new Error('fell over'); }, 50);
      return { body: { word: 'olá' } };
    });
  };\n`,
  'page.js': `(() => {
    const hello = window.peix.ext.register('hello', {
      rows: (chat, where) => [{ t: 'Say hello', sub: where, fn: async () => hello.note((await hello.api('GET', '/word')).word) }],
      links: [{ re: /HELLO-(\\d+)/, href: match => 'https://hello.example/' + match[1], title: match => match[0] + ' at hello' }],
      settings: box => { box.innerHTML = '<div class="srow set stat hello-own"><span class="sl"><b>Greeting</b><small>olá</small></span></div>'; },
    });
  })();\n`,
});

plugin('older', { 'plugin.json': JSON.stringify({ name: 'older', api: 2 }) });

// one of yours, not in the list yet
const mine = join(box, 'mine');

mkdirSync(mine);
writeFileSync(join(mine, 'plugin.json'), JSON.stringify({ name: 'mine', api: 8, version: '0.1.0', page: 'page.js' }));

writeFileSync(
  join(mine, 'page.js'),
  `window.peix.ext.register('mine', { rows: () => [{ t: 'Mine too', fn() {} }] });\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

const fixture = makeFixture(join(box, 'claude'), [
  { cwd: work, title: 'A chat', prompt: 'what broke in HELLO-42?', reply: 'HELLO-42 broke.' },
]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};

  const pane = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#plugSet .srow.stat:not(.hello-own)')].map(row => row.querySelector('b').textContent + ': ' + row.querySelector('.xstat').textContent + ' — ' + row.querySelector('small').textContent)`,
    );

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  await ctx.waitFor(`document.querySelector('#plugSet .hello-own')`, { what: "the plugin's own section" });
  await ctx.settle();
  out.pane = await pane();
  await ctx.shot('plugins-pane');
  ctx.assert.match(out.pane[0], /^hello 1\.0\.0: on/);
  ctx.assert.match(out.pane[1], /^older: not loaded — written for the plugin API 2, which this board no longer has/);
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // its link in the transcript, as it matched the words
  await ctx.evaluate(`document.querySelector('#slist > .card').click()`);

  out.link = await ctx.waitFor(
    `(a => a && [a.textContent, a.href, a.dataset.tip ?? a.title])([...document.querySelectorAll('#log a')].find(a => a.href.startsWith('https://hello.example/')))`,
    { what: "the plugin's link" },
  );

  ctx.assert.deepEqual(out.link, ['HELLO-42', 'https://hello.example/42', 'HELLO-42 at hello']);

  // its row on the card's menu, its own server part's answer
  await ctx.evaluate(
    `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 12 })); })(document.querySelector('#slist > .card'))`,
  );

  await ctx.waitFor(`document.querySelector('#ctxm[open] button')`, { what: "the card's menu" });

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.includes('Say hello')).click()`,
  );

  await ctx.waitFor(`document.querySelector('.note')?.textContent.includes('olá')`, { what: "the plugin's answer" });

  // …and in the launcher, for the open chat
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
  await ctx.fill('#pickq', 'say hello');

  out.launcher = await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow.action')].map(row => row.textContent).find(text => text.includes('Say hello'))`,
    { what: "the plugin's row in the launcher" },
  );

  ctx.assert.match(out.launcher, /launcher/);
  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // its process over: said, the pane drawn with it, the board at hand
  await ctx.server.api('api/x/hello/fall');
  await waitFor(async () => !(await ctx.server.api('api/plugins')).body.entries[0].plugins[0].ok, { what: 'its end' });

  await ctx.waitFor(`document.querySelector('#plugSet .xstat').textContent === 'not loaded'`, {
    what: 'its end said',
  });

  out.after = await pane();
  ctx.assert.match(out.after[0], /fell over — start it again in Settings › Plugins/);
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#slist > .card').length`), 1);
  await ctx.evaluate(`document.querySelector('#plugSet [data-xact="restart"]').click()`);
  await ctx.waitFor(`document.querySelector('#plugSet .xstat').textContent === 'on'`, { what: 'started again' });

  // one of yours, installed from the pane: looked at, the Mac's dialog, running at once, its page part on a reload
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings again' });
  await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
  await ctx.fill('#plugSrc', mine);
  await ctx.evaluate(`document.querySelector('#plugLookBtn').click()`);
  await ctx.waitFor(`document.querySelector('#plugLook [data-xact="install"]')`, { what: 'what the look found' });
  await ctx.settle();
  await ctx.shot('plugins-look');

  out.look = await ctx.evaluate(`document.querySelector('#plugLook').innerText`);
  ctx.assert.match(out.look, /mine 0\.1\.0[\s\S]*Install it\?[\s\S]*It runs as you/);
  await ctx.evaluate(`document.querySelector('#plugLook [data-xact="install"]').click()`);

  await ctx.waitFor(
    `[...document.querySelectorAll('#plugList .xent')].some(el => el.dataset.id === ${JSON.stringify(mine)})`,
    {
      what: 'installed',
    },
  );

  out.reload = await ctx.waitFor(`document.querySelector('#plugList [data-xact="reload"]')?.textContent`, {
    what: 'a reload asked for',
  });

  await ctx.settle();
  await ctx.shot('plugins-installed');
  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.reload();

  await ctx.evaluate(
    `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 30, clientY: r.top + 12 })); })(document.querySelector('#slist > .card'))`,
  );

  await ctx.waitFor(
    `[...document.querySelectorAll('#ctxm[open] button')].some(row => row.textContent.includes('Mine too'))`,
    { what: 'its row, after the reload' },
  );

  return out;
}
