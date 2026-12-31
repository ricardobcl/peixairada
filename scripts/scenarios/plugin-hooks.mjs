// What a plugin adds to what the board has (2026-12-19, plugins.js): a line under a card's title; a section of the
// open chat's properties, a row with an address and one that acts; rows in the chat header's ···, one typing a command
// into the chat's zsh, unrun; a segment on the status bar, in its tone, never red, a press told where it is (API 4)
// for its menu above it; and a notification of its server part's with a button, the chat counting it, the press told
// back to the plugin; one of no chat's whose banner opens one of its places (API 4); its `current` told each time the
// open chat changes, to none too (API 5).
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';

const box = realpathSync(tmpDir('peix-plhook-'));
const work = join(box, 'acme');
const dir = join(box, 'plugins', 'deploy');
const config = join(box, 'config.json');

mkdirSync(work);
mkdirSync(dir, { recursive: true });

writeFileSync(
  join(dir, 'plugin.json'),
  JSON.stringify({ name: 'deploy', api: 8, server: 'server.mjs', page: 'page.js' }),
);

writeFileSync(
  join(dir, 'server.mjs'),
  `let last = null;
export const start = ctx => {
  ctx.onAlert(press => { last = press; });
  ctx.route(({ path, query }) => {
    if (path === '/alert') {
      ctx.alert({ id: 'd1', title: 'Deployed', body: 'acme-dev took it', chat: query.chat, actions: [{ id: 'undo', title: 'Undo' }] });
      return { body: { sent: true } };
    }
    if (path === '/alert-place') {
      ctx.alert({ id: 'd2', title: 'acme-dev is down', open: { place: 'envs' } });
      return { body: { sent: true } };
    }
    if (path === '/alert-plain') {
      ctx.alert({ id: 'd2', title: 'acme-dev is up again' });
      return { body: { sent: true } };
    }
    if (path === '/last') return { body: last };
  });
};\n`,
);

writeFileSync(
  join(dir, 'page.js'),
  `(() => {
  const deploy = window.peix.ext.register('deploy', {
    current: chat => { (window.acmeCurrent ||= []).push(chat && chat.id); },
    under: chat => (chat.title === 'A chat' ? { text: '▸ on acme-dev', tip: 'where its branch runs', key: 'dev' } : null),
    props: () => ({
      title: 'Deploy',
      items: [
        { t: 'acme-dev', sub: 'its branch, 3 min ago', href: 'https://deploy.example/acme-dev' },
        { t: 'Roll it back', fn: () => { window.acmeRolled = true; } },
      ],
    }),
    rows: (chat, where) => (where === 'head' ? [{ t: 'Deploy it', fn: () => deploy.typeInShell(chat.id, 'task deploy') }] : []),
    places: [{ id: 'envs', title: 'Envs', icon: '<circle cx="8" cy="8" r="5"/>', area: 'main', open: box => { box.innerHTML = '<p class="acme-envs">envs</p>'; } }],
    bar: () => [{ text: 'acme-dev ✓', tone: 'ok', tip: 'acme-dev is up', fn: ({ at, rect }) => { window.acmeBar = rect; deploy.menu([{ t: 'Restart acme-dev', fn() {} }], at); } }],
  });
})();\n`,
);

writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));
const fixture = makeFixture(join(box, 'claude'), [{ cwd: work, title: 'A chat', prompt: 'hi', reply: 'Hi.' }]);

export const meta = { server: true, fixture: fixture.dir, env: { CONFIG_FILE: config } };

export default async function (ctx) {
  const out = {};
  const [chat] = fixture.chats;

  // under the card's title
  out.under = await ctx.waitFor(`document.querySelector('#slist > .card .xund')?.textContent`, { what: 'its line' });
  ctx.assert.equal(out.under, '▸ on acme-dev');

  out.underNamed = await ctx.evaluate(
    `(line => [line.dataset.plugin, line.dataset.key])(document.querySelector('#slist > .card .xund'))`,
  );

  ctx.assert.deepEqual(out.underNamed, ['deploy', 'dev'], 'its plugin and key, for its CSS');

  // the status bar: its words, in its tone, and its press
  out.bar = await ctx.evaluate(
    `(seg => [seg.textContent, seg.classList.contains('ok'), getComputedStyle(seg).color !== getComputedStyle(document.querySelector('#sbar')).color])(document.querySelector('#sbar .xseg'))`,
  );

  ctx.assert.deepEqual(out.bar, ['acme-dev ✓', true, true]);
  await ctx.settle(); // the bar's others drawn: one that comes moves this one along
  await ctx.evaluate(`document.querySelector('#sbar .xseg').click()`);

  // …told where it is, its menu above it (API 4)
  await ctx.waitFor(`document.querySelector('#ctxm[open] button')`, { what: "the segment's menu" });
  await ctx.settle();

  out.barMenu = await ctx.evaluate(`(() => {
    const seg = document.querySelector('#sbar .xseg').getBoundingClientRect();
    const menu = document.querySelector('#ctxm').getBoundingClientRect();
    const told = window.acmeBar;
    return { told: [told.left, told.top, told.width] .map(Math.round), seg: [seg.left, seg.top, seg.width].map(Math.round), menu: [menu.left, menu.top, menu.bottom].map(Math.round), above: menu.bottom <= seg.top + 1, near: menu.left < seg.right && menu.right > seg.left };
  })()`);

  ctx.assert.deepEqual(out.barMenu.told, out.barMenu.seg, "the segment's rect");
  ctx.assert.ok(out.barMenu.above && out.barMenu.near, `the menu above the segment: ${JSON.stringify(out.barMenu)}`);

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))`,
  );

  await ctx.waitFor(`!document.querySelector('#ctxm[open]')`, { what: 'the menu put away' });

  // the properties: its section, a row that opens, a row that acts
  await ctx.openChat(chat.id);
  ctx.assert.deepEqual(await ctx.evaluate(`window.acmeCurrent`), [chat.id], 'told the chat that opened');

  await ctx.evaluate(
    `document.querySelector('#propsBtn')?.getAttribute('aria-pressed') === 'true' || document.querySelector('#propsBtn')?.click()`,
  );

  await ctx.waitFor(`[...document.querySelectorAll('#props h3')].some(el => el.textContent.startsWith('Deploy'))`, {
    what: 'its section',
  });

  out.props = await ctx.evaluate(
    `[...document.querySelectorAll('#props .gpitem')].filter(el => /acme-dev|Roll it back/.test(el.textContent)).map(el => [el.textContent, el.dataset.open || null, !!el.dataset.xfn])`,
  );

  ctx.assert.deepEqual(out.props, [
    ['acme-devits branch, 3 min ago', 'https://deploy.example/acme-dev', false],
    ['Roll it back', null, true],
  ]);

  await ctx.evaluate(`document.querySelector('#props [data-xfn]').click()`);
  ctx.assert.equal(await ctx.evaluate(`window.acmeRolled`), true);
  await ctx.settle();
  await ctx.shot('props');

  // the header's ···: its row types into the chat's zsh, never runs it
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);

  await ctx.waitFor(`document.querySelector('#hmenu').open && document.querySelector('#hmenu [data-xrow]')`, {
    what: 'its row in ···',
  });

  out.head = await ctx.evaluate(`document.querySelector('#hmenu [data-xrow]').textContent`);
  ctx.assert.equal(out.head, 'Deploy it');
  await ctx.evaluate(`document.querySelector('#hmenu [data-xrow]').click()`);

  out.typed = await waitFor(
    async () => [...(await ctx.screen(0)), ...(await ctx.screen(1))].find(line => line.includes('task deploy')) || null,
    { what: 'the command typed', timeout: 20_000 },
  );

  // again, the first still unrun: a fresh zsh, never two commands joined on one line (2026-12-20)
  await ctx.evaluate(`document.querySelector('#hmenu [data-xrow]').click()`);

  out.again = await waitFor(
    async () =>
      (await ctx.evaluate(`(window.peix.session(${JSON.stringify(chat.id)}).shells || []).length`)) === 2 &&
      (await ctx.screen(0)).concat(await ctx.screen(1)).some(line => line.includes('task deploy'))
        ? await ctx.evaluate(`window.peix.session(${JSON.stringify(chat.id)}).shells.length`)
        : null,
    { what: 'a second zsh, the command typed there', timeout: 20_000 },
  );

  ctx.assert.ok(
    !(await ctx.screen(0)).concat(await ctx.screen(1)).some(line => /task deploy.*task deploy/.test(line)),
    'never joined',
  );

  // its notification: counted on its chat, its button's press told back
  await ctx.server.api(`api/x/deploy/alert?chat=${chat.id}`);
  await ctx.evaluate(`window.peixPluginAct('deploy:d1', 'undo', ${JSON.stringify(chat.id)})`);

  out.press = await waitFor(async () => (await ctx.server.api('api/x/deploy/last')).body, {
    what: 'the press told to the plugin',
  });

  ctx.assert.deepEqual(out.press, { id: 'd1', action: 'undo', chat: chat.id });

  // a notification of no chat's that opens one of its places (API 4): its banner clicked, the place open
  ctx.assert.equal(await ctx.evaluate(`window.peixPluginOpen('deploy:d2')`), false, 'nothing before it came');
  await ctx.server.api('api/x/deploy/alert-place');
  await ctx.waitFor(`window.peixPluginOpen('deploy:d2')`, { what: 'the banner opening its place' });
  await ctx.waitFor(`document.querySelector('#main.xmain .acme-envs')`, { what: 'the place open' });

  ctx.assert.equal(
    await ctx.evaluate(`window.peixPluginOpen('deploy:d1', ${JSON.stringify(chat.id)})`),
    false,
    'one that says nothing: its chat, as before',
  );

  // a menu row with a glyph and a second line: the glyph a column of its own, the words beside it, the second line
  // under the words and aligned with them (2026-12-20: the glyph took the wide column, the words pushed right)
  await ctx.evaluate(
    `window.peix.ext.register('acme-tunnels', {}).menu([{ t: 'database · db', sub: 'nats · localhost:32598 · just now', icon: '<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>', fn() {} }, { t: 'Close every tunnel', tone: 'warn', fn() {} }], [240, 220])`,
  );

  await ctx.waitFor(`document.querySelector('#ctxm button.twog')`, { what: 'the menu' });
  await ctx.settle();
  await ctx.shot('menu-glyph-sub');

  out.glyphRow = await ctx.evaluate(`(row => {
    const at = sel => row.querySelector(sel).getBoundingClientRect();
    const [glyph, words, sub] = [at('.cgl'), at('.ct'), at('.csub')];
    return { glyphRight: Math.round(glyph.right), wordsLeft: Math.round(words.left), subLeft: Math.round(sub.left), rowLeft: Math.round(row.getBoundingClientRect().left), glyphLeft: Math.round(glyph.left), wordsWidth: Math.round(words.width), textWidth: Math.round(row.querySelector('.ct').scrollWidth) };
  })(document.querySelector('#ctxm button.twog'))`);

  const glyphRow = out.glyphRow;

  ctx.assert.ok(
    glyphRow.glyphLeft - glyphRow.rowLeft < 20,
    `the glyph at the row's start: ${JSON.stringify(glyphRow)}`,
  );

  ctx.assert.ok(
    glyphRow.wordsLeft > glyphRow.glyphRight && glyphRow.wordsLeft - glyphRow.glyphRight < 14,
    'the words right after it',
  );

  ctx.assert.equal(glyphRow.subLeft, glyphRow.wordsLeft, 'the second line under the words');

  // its warning amber, the board's working ink — never red, the board's own (API 5)
  out.warnInk = await ctx.evaluate(`(() => {
    const ink = name => { const probe = document.body.appendChild(document.createElement('span')); probe.style.color = 'var(' + name + ')'; const said = getComputedStyle(probe).color; probe.remove(); return said; };
    const row = [...document.querySelectorAll('#ctxm button')].find(button => button.textContent === 'Close every tunnel');
    return { row: getComputedStyle(row).color, amber: ink('--working-ink'), red: ink('--needs') };
  })()`);

  ctx.assert.equal(out.warnInk.row, out.warnInk.amber, 'amber');
  ctx.assert.notEqual(out.warnInk.row, out.warnInk.red, 'not red');

  await ctx.evaluate(
    `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))`,
  );

  await ctx.waitFor(`!document.querySelector('#ctxm[open]')`, { what: 'the menu put away' });

  // the same id again, saying nothing to open: the earlier one's place is not its
  await ctx.server.api('api/x/deploy/alert-plain');

  await ctx.waitFor(`window.peixPluginOpen('deploy:d2') === false`, {
    what: 'its banner opening nothing',
    timeout: 5000,
  });

  // the open chat changed (API 5): none, then the chat again — each change told once
  const told = (await ctx.evaluate(`window.acmeCurrent.length`)) || 0;

  await ctx.evaluate(`document.querySelector('#rail [data-place="home"]').click()`);
  await ctx.waitFor(`window.acmeCurrent.at(-1) === null`, { what: 'told none is open' });
  await ctx.openChat(chat.id);
  await ctx.waitFor(`window.acmeCurrent.at(-1) === ${JSON.stringify(chat.id)}`, { what: 'told the chat again' });
  out.current = await ctx.evaluate(`window.acmeCurrent`);
  ctx.assert.deepEqual(out.current.slice(told - 1), [chat.id, null, chat.id], 'each change once');
  return out;
}
