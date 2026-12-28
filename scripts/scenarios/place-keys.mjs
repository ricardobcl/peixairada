// The chat's keys with a place over its column (2026-12-26): over PRs, Skills, Loops and a plugin's, ⌘W ended a zsh of
// the chat hidden behind, ⌥⌘⏎ typed into it, ⌥⌘I unpinned it, and the place stayed up over it all. What this checks, on
// each of the four: a key that ends, types into, pins or lays out the chat only brings it back as it was; ⌘W and ⌥⌘W
// close the place, never the window; one that opens something leaves the place and opens it, a first press of it whatever
// was in front there; and Loops, the list beside it, still pins and moves the open chat's card. A take-over is asked for
// in sight: ⌥⌘C over PRs brings the chat back with the button armed, and ends nothing. And the list's own keys, where it
// is covered: ⌥⌘B brings it back, never hides it; the pinned and a project leave the place for the list they narrow.
import { spawn } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { alive, tmpDir } from '../../lib/testserver.mjs';
import { makeFixture } from '../fixture.mjs';
import { deskBoard } from '../pr-desk.mjs';

const box = realpathSync(tmpDir('peix-placekeys-'));
const config = join(box, 'config.json');
const cwd = join(box, 'orders');

mkdirSync(cwd);
mkdirSync(join(box, 'plugins', 'stores'), { recursive: true });

writeFileSync(
  join(box, 'plugins', 'stores', 'plugin.json'),
  JSON.stringify({ name: 'stores', api: 9, page: 'page.js' }),
);

writeFileSync(
  join(box, 'plugins', 'stores', 'page.js'),
  `window.acmeStores = window.peix.ext.register('stores', { places: [{ id: 'home', title: 'Stores', icon: '', area: 'main',
    open: el => { el.innerHTML = '<p>all of them</p>'; } }] });\n`,
);

writeFileSync(config, JSON.stringify({ roots: [], plugins: [join(box, 'plugins')] }));

const desk = deskBoard({ env: { DESK_MS: '0' } });

export const meta = { ...desk.meta, fixture: 'auto', fake: true, env: { ...desk.meta.env, CONFIG_FILE: config } };

const PLACES = {
  prs: `window.peixKey('KeyY')`,
  skills: `window.peixKey('KeyA')`,
  loops: `window.peix.loops()`,
  xmain: `window.acmeStores.openPlace('home')`,
};

// ends, types into, pins, snoozes, lays out
const BACK = [
  ['KeyI'],
  ['KeyS'],
  ['KeyF'],
  ['Enter'],
  ['ArrowRight'],
  ['Digit1'],
  ['Digit1', 'cmd'],
  ['Digit0', 'cmd'],
  ['Enter', 'cmdshift'],
  ['ArrowDown', 'shift'],
  ['Enter', 'shift'],
  ['ArrowRight', 'ctrlcmd'],
];

export default async function (ctx) {
  const now = Date.now();
  const elsewhere = spawn('sleep', ['300'], { stdio: 'ignore' });

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Orders migration',
      prompt: 'migrate',
      reply: 'Run it:\n\n```bash\nnpm run migrate -- --dry-run\n```',
      at: new Date(now - 120_000),
    },
    {
      cwd,
      title: 'Live in a terminal',
      prompt: 'go',
      reply: 'Going.',
      at: new Date(now - 180_000),
      live: { pid: elsewhere.pid, startedAt: now - 3_600_000 },
    },
  ]);

  const [orders, live] = chats.map(chat => chat.id);
  const out = {};
  const press = (code, mods = 'altcmd') => ctx.evaluate(`window.peixKey('${code}', '${mods}')`);

  const up = () =>
    ctx.evaluate(`document.querySelector('main').className.match(/\\b(prs|skills|loops|xmain)\\b/)?.[0] || null`);

  const shells = async () => (await ctx.server.terminals()).filter(term => term.shell && !term.closing).length;

  const over = async place => {
    if ((await up()) !== place) await ctx.evaluate(PLACES[place]);
    ctx.assert.equal(await up(), place);
  };

  // what of the chat a key could change
  const chat = () =>
    ctx.evaluate(`(() => {
      const { strips, halves, focusG, stacked, zoomed, tab } = window.peix.state();
      return JSON.stringify({ strips, halves, focusG, stacked, zoomed, tab, pinned: window.peix.priority(),
        snooze: window.peix.session('${orders}').snooze || null, props: window.peix.prefs().gProps,
        typed: window.acmeTyped.length, menu: document.querySelector('#ctxm').open });
    })()`);

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${orders}"]') && window.acmeStores`, {
    what: 'the chats and the plugin',
  });

  await ctx.evaluate(`{
    window.acmeTyped = [];
    const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (words) { if (/"t":"type"/.test(words)) window.acmeTyped.push(words); return send.call(this, words); };
  }`);

  await ctx.server.api('api/priority', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids: [orders, live] }),
  });

  await ctx.waitFor(`window.peix.priority().length === 2`, { what: 'both pinned' });
  await ctx.openChat(orders);
  await press('KeyC');
  await ctx.waitPrompt();
  await press('KeyD');
  await press('KeyT');
  await ctx.waitFor(`/^shell:/.test(window.peix.state().halves[1])`, { what: 'its zsh beside it' });
  await ctx.settle();
  const was = await chat();

  ctx.assert.equal(await shells(), 1);

  for (const place of Object.keys(PLACES)) {
    for (const [code, mods] of BACK) {
      if (place === 'loops' && (code === 'KeyI' || code === 'KeyS' || mods === 'shift')) continue; // its card is in sight
      if (place === 'prs' && mods === 'cmd') continue; // its own once a PR is open (prs-chat.mjs), which its list's answer opens
      await over(place);
      ctx.assert.equal(await press(code, mods), true, `${place}: ${mods || ''} ${code} is taken`);
      ctx.assert.equal(await up(), null, `${place}: ${mods || ''} ${code} brings the chat back`);
      if (code === 'Enter' && !mods) await ctx.sleep(300);
      ctx.assert.equal(await chat(), was, `${place}: ${mods || ''} ${code} changes nothing of it`);
    }

    for (const mods of ['cmd', 'altcmd']) {
      await over(place);
      ctx.assert.equal(await press('KeyW', mods), true, `${place}: the window hears no ⌘W`);
      ctx.assert.equal(await up(), null, `${place}: ${mods} W closes the place`);
      ctx.assert.equal(await chat(), was, `${place}: and no tab behind it`);
    }

    // its zsh in front already: shown, not filled as a second press would
    await over(place);
    await press('KeyT');
    ctx.assert.equal(await up(), null, `${place}: ⌥⌘T leaves it`);
    ctx.assert.equal(await chat(), was, `${place}: for the zsh as it was`);

    await over(place);
    await press('KeyD');
    ctx.assert.equal(await up(), null);
    ctx.assert.equal((await ctx.peix('state()')).tab, 'changes', `${place}: ⌥⌘D shows the changes`);
    await press('KeyT');
  }

  ctx.assert.equal(await shells(), 1, 'the one zsh all along');

  // beside the list, what is done to the card is in sight
  await over('loops');
  await press('KeyI');
  await ctx.waitFor(`window.peix.priority().length === 1`, { what: 'the chat unpinned' });
  ctx.assert.equal(await up(), 'loops');
  await press('KeyI');
  await ctx.waitFor(`window.peix.priority().length === 2`, { what: 'the chat pinned again' });

  // the list's keys, where the place covers it: nothing of it changes out of sight
  const list = () =>
    ctx.evaluate(`(() => {
      const { listHidden, listFilter, project } = window.peix.prefs();
      return { seen: document.querySelector('#slist').checkVisibility(), hidden: !!listHidden, filter: listFilter, project };
    })()`);

  for (const place of ['prs', 'skills', 'xmain']) {
    const all = await list();

    await over(place);
    await press('KeyB');
    ctx.assert.deepEqual([await up(), await list()], [null, all], `${place}: ⌥⌘B brings the list back`);

    await press('KeyB');
    await over(place);
    await press('KeyB');
    ctx.assert.deepEqual([await up(), await list()], [null, all], `${place}: and one hidden before it`);

    await over(place);
    await press('KeyU');

    ctx.assert.deepEqual(
      [await up(), await list()],
      [null, { ...all, filter: 'prio' }],
      `${place}: the pinned, in sight`,
    );

    await over(place);
    await press('KeyU');
    ctx.assert.deepEqual([await up(), await list()], [null, { ...all, filter: 'prio' }], `${place}: and there still`);
    await press('KeyU');

    await over(place);
    await press('KeyP');
    await ctx.fill('#pickq', 'orders');

    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

    // Skills shows the project in view's: picked there, it stays
    ctx.assert.equal(await up(), place === 'skills' ? 'skills' : null, `${place}: a project picked`);
    ctx.assert.notEqual((await list()).project, all.project);

    await over(place);
    await press('KeyP');
    await press('KeyP');
    ctx.assert.equal(await up(), place === 'skills' ? 'skills' : null, `${place}: and every project again`);
    if (place === 'skills') await press('KeyA');
    ctx.assert.deepEqual(await list(), all);
  }

  await over('loops');
  await press('KeyB');
  ctx.assert.deepEqual([await up(), (await list()).hidden], ['loops', true], 'Loops keeps the list beside it: hidden');
  await press('KeyB');

  // a new tab: the place left, the zsh in sight
  await over('prs');
  await press('KeyT', 'cmd');
  ctx.assert.equal(await up(), null, '⌘T leaves PRs');
  await ctx.waitFor(`window.peix.state().strips[1].filter(key => /^shell:/.test(key)).length === 2`, { what: 'a zsh' });
  await ctx.settle();
  await press('KeyW');

  await ctx.waitFor(`window.peix.state().strips[1].filter(key => /^shell:/.test(key)).length === 1`, {
    what: 'it gone',
  });

  // Claude running elsewhere: asked in sight, armed or not before the place came
  await ctx.openChat(live);
  await ctx.waitFor(`window.peix.session('${live}').alive`, { what: 'it alive' });

  const armed = () =>
    ctx.evaluate(
      `/sure\\?/.test(document.querySelector('#termBtn')?.textContent || '') || /sure\\?/.test(document.querySelector('#resume')?.textContent || '')`,
    );

  for (const times of [1, 2]) {
    if (times === 2) ctx.assert.equal(await armed(), true, 'armed still');
    await over('prs');
    await press('KeyC');
    ctx.assert.equal(await up(), null, '⌥⌘C brings the chat back');
    ctx.assert.equal(await armed(), true, 'and asks');
    await ctx.sleep(400);
    ctx.assert.equal(alive(elsewhere.pid), true, 'the other Claude runs on');
  }

  out.armed = await ctx.shot('armed');
  elsewhere.kill();
  return out;
}
