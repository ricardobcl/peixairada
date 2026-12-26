// A plugin's tab in a chat (2026-12-19, plugins.js): a made-up plugin's kind listed in the header's ＋ after the board's
// own; picked, a tab beside the chat — `x:<plugin>:<kind>`, its name and glyph on the strip — whose box the plugin
// mounts once, told whose chat it is, when it shows and hides and its size; kept over a reload; its × closes it, and
// the plugin is told. A kind that says not for a chat is not listed there. Another plugin opens it (API 4) by
// `<plugin>:<kind>`, its key back; a plugin not on the board, a kind it has not: refused, saying so. Opened with a
// place over both columns up, the place gives the column back. A tab or a place that fails as it opens, at once or in its
// promise, says so in its box and in the server's log (2026-12-26), where it was blank; one shut meanwhile says nothing
// in the next.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-pltab-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'screen');
const config = join(box, 'config.json');

mkdirSync(work);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name: 'screen', api: 8, page: 'page.js' }));

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  const said = window.acmeScreen = { name: '', mounts: 0, shows: 0, hides: 0, closes: 0, size: null, chat: null };
  said.handle = () => handle;
  const handle = window.peix.ext.register('screen', {
    tabs: [
      {
        kind: 'screen',
        title: 'Screen',
        icon: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.8"/>',
        label: () => said.name,
        mount: (box, tab) => {
          said.mounts++;
          said.chat = tab.chat;
          said.asked = tab.asked;
          box.innerHTML = '<div class="acme-screen">a live screen</div>';
          return {
            show: () => said.shows++,
            hide: () => said.hides++,
            resize: size => { said.size = size; },
            close: () => said.closes++,
          };
        },
      },
      { kind: 'never', title: 'Never here', plus: () => false, mount: () => ({}) },
      { kind: 'run', title: 'Run', plus: chat => 'Run ' + chat.title + ' · staging', mount: () => ({}) },
    ],
  });
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

const fixture = makeFixture(join(box, 'claude'), [
  { cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hi.', branch: 'main' },
]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const [chat] = fixture.chats;

  await ctx.openChat(chat.id);
  await ctx.evaluate(`document.querySelector('#plusBtn').click()`);
  await ctx.waitFor(`document.querySelector('#ctxm[open] button')`, { what: '＋’s list' });
  out.plus = await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].map(row => row.textContent.trim())`);

  ctx.assert.ok(
    out.plus.some(text => text.startsWith('Screen')),
    'listed',
  );

  ctx.assert.ok(!out.plus.some(text => text.startsWith('Never here')), 'not for this chat');
  ctx.assert.ok(out.plus.includes('Run A chat · staging'), 'in words of its own');

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.textContent.trim().startsWith('Screen')).click()`,
  );

  await ctx.waitFor(`document.querySelector('.xtab:not([hidden]) .acme-screen')`, { what: 'its box' });
  await ctx.waitFor(`window.acmeScreen.size`, { what: 'its size told' });
  await ctx.settle();
  await ctx.shot('tab');

  out.tab = await ctx.evaluate(`({
    strip: [...document.querySelectorAll('.ptab[data-tab]')].map(tab => tab.dataset.tab),
    label: document.querySelector('.ptab[data-tab="x:screen:screen"]').textContent.trim(),
    half: document.querySelector('.xtab').parentElement.id,
    said: { ...window.acmeScreen, name: undefined, handle: undefined, size: !!window.acmeScreen.size },
  })`);

  ctx.assert.deepEqual(out.tab.strip, ['chat', 'x:screen:screen']);
  ctx.assert.equal(out.tab.label, 'Screen');
  ctx.assert.equal(out.tab.half, 'gbodyB', 'beside the chat');

  ctx.assert.deepEqual(out.tab.said, {
    mounts: 1,
    shows: 1,
    hides: 0,
    closes: 0,
    size: true,
    asked: true,
    chat: { id: chat.id, cwd: work, branch: 'main', title: 'A chat' },
  });

  // a name that changes is on its tab once it asks for a draw
  await ctx.evaluate(`{ window.acmeScreen.name = 'Screen · on'; window.acmeScreen.handle().redraw(); }`);

  await ctx.waitFor(
    `document.querySelector('.ptab[data-tab="x:screen:screen"]').textContent.trim() === 'Screen · on'`,
    { what: 'its new name' },
  );

  // kept over a reload, mounted again there
  await ctx.reload();
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelector('.ptab[data-tab="x:screen:screen"]')`, { what: 'the tab, after a reload' });
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="x:screen:screen"]').click()`);
  await ctx.waitFor(`document.querySelector('.xtab:not([hidden]) .acme-screen')`, { what: 'its box, again' });
  ctx.assert.equal(await ctx.evaluate(`window.acmeScreen.asked`), false, 'brought back, by nobody’s press');

  // its × closes it, and says so
  await ctx.evaluate(`document.querySelector('.ptab[data-tab="x:screen:screen"] .x').click()`);
  await ctx.waitFor(`!document.querySelector('.ptab[data-tab="x:screen:screen"]')`, { what: 'closed' });
  out.closed = await ctx.evaluate(`[window.acmeScreen.closes, document.querySelectorAll('.xtab').length]`);
  ctx.assert.deepEqual(out.closed, [1, 0]);

  // another plugin's kind (API 4): its key back, or why not
  const id = JSON.stringify(chat.id);

  await ctx.evaluate(`window.__envs = window.peix.ext.register('acme-envs', {})`);

  out.refused = await ctx.evaluate(
    `Promise.all(['nobody:screen', 'screen:nope', 'a:b:c'].map(kind => window.__envs.openTab(${id}, kind).then(() => 'opened', e => e.message)))`,
  );

  ctx.assert.deepEqual(out.refused, [
    'openTab: the nobody plugin is not on the board',
    'openTab: the screen plugin has no tab nope',
    'openTab: "a:b:c" is not a tab kind',
  ]);

  ctx.assert.equal(await ctx.evaluate(`window.__envs.openTab(${id}, 'screen:screen')`), 'x:screen:screen');
  await ctx.waitFor(`document.querySelector('.xtab:not([hidden]) .acme-screen')`, { what: "the other plugin's tab" });

  // a place over both columns up, on the chat already open (2026-12-20): the place gives the column back, the tab in
  // sight — it stayed up over the tab, as no chat was opened to shut it
  await ctx.evaluate(
    `window.__envs = window.peix.ext.register('acme-envs', { places: [{ id: 'envs', title: 'Envs', icon: '<circle cx="8" cy="8" r="5"/>', area: 'main', open: box => { box.innerHTML = '<p class="acme-envs">envs</p>'; } }] })`,
  );

  await ctx.evaluate(`document.querySelector('.ptab[data-tab="chat"]').click()`);
  await ctx.evaluate(`window.__envs.openPlace('envs')`);
  await ctx.waitFor(`document.querySelector('#main.xmain .acme-envs')`, { what: 'the place over both columns' });
  ctx.assert.equal(await ctx.evaluate(`window.__envs.openTab(${id}, 'screen:screen')`), 'x:screen:screen');

  await ctx.waitFor(
    `!document.querySelector('#main.xmain') && document.querySelector('.xtab:not([hidden]) .acme-screen')?.offsetWidth > 0`,
    { what: 'the tab in sight, the place shut', timeout: 3000 },
  );

  // what fails as it opens says so in its box, and in the log
  await ctx.evaluate(`{
    const icon = '<circle cx="8" cy="8" r="5"/>';
    const later = ms => new Promise((resolve, reject) => setTimeout(() => reject(new Error('no <b>cluster</b>')), ms));
    window.__faulty = window.peix.ext.register('faulty', {
      tabs: [
        { kind: 'now', title: 'Now', mount() { throw new Error('nothing to show'); } },
        { kind: 'late', title: 'Late', async mount(box) { box.innerHTML = '<p class="half">half of it</p>'; await later(20); } },
      ],
      places: [
        { id: 'now', title: 'Now', icon, area: 'main', open() { throw new Error('nothing to show'); } },
        { id: 'slow', title: 'Slow', icon, area: 'list', open: () => later(400) },
        { id: 'fine', title: 'Fine', icon, area: 'list', open: box => { box.innerHTML = '<p class="fine">fine</p>'; } },
      ],
    });
  }`);

  const said = sel => ctx.evaluate(`document.querySelector('${sel} .xnone')?.textContent ?? null`);

  for (const [kind, words] of [
    ['now', 'nothing to show'],
    ['late', 'no <b>cluster</b>'],
  ]) {
    await ctx.evaluate(`window.__faulty.openTab(${id}, '${kind}')`);
    await ctx.waitFor(`document.querySelector('.xtab[data-tab="x:faulty:${kind}"] .xnone')`, { what: `${kind}, said` });

    ctx.assert.equal(
      await said(`.xtab[data-tab="x:faulty:${kind}"]`),
      `The faulty plugin could not open this: ${words}`,
    );
  }

  ctx.assert.ok(await ctx.evaluate(`!!document.querySelector('.xtab .half')`), 'what it had drawn is kept');
  await ctx.shot('tab-failed');
  await ctx.evaluate(`window.__faulty.openPlace('now')`);
  ctx.assert.equal(await said('#xmain'), 'The faulty plugin could not open this: nothing to show');
  await ctx.shot('place-failed');

  // shut before it failed: the place after it is not told
  await ctx.evaluate(`window.__faulty.openPlace('slow')`);
  await ctx.evaluate(`window.__faulty.openPlace('fine')`);

  await waitFor(() => /the faulty plugin — slow: open/.test(ctx.server.logText()), {
    what: 'the slow one’s end in the log',
  });

  ctx.assert.equal(await said('#xlist'), null);
  ctx.assert.match(ctx.server.logText(), /the page \(plugin\): the faulty plugin — now: mount: nothing to show/);
  return out;
}
