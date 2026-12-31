// The launcher and the sheet of every key (2026-10-10). Two chats, one on a PR GitHub answers for. What this checks:
// ⌥⌘L opens the picker on the menu (Chats › … About); typing finds a chat in its section and ⏎ opens it; `>` narrows
// to the actions, and ⏎ runs one (the list folds); → goes into Toggle, ⏎ flips a switch of the settings and the menu
// stays, ← comes back out; `#` finds the PR by its number; and `?` outside a box opens the sheet of every key, which
// its box narrows.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFixture } from '../fixture.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const dir = tmpDir('peix-launch-');
const prs = join(dir, 'prs.json');

writeFileSync(prs, JSON.stringify({ 'acme/widgets#57': { state: 'OPEN', title: 'Teach the widget to launch' } }));

export const meta = {
  server: true,
  fixture: 'auto',
  env: { GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)), FAKEGH_PRS: prs },
};

export default async function (ctx) {
  const now = Date.now();
  const out = {};

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd: join(dir, 'widgets'),
      title: 'Launch the widgets',
      prompt: 'see https://github.com/acme/widgets/pull/57',
      reply: 'On it.',
      at: new Date(now - 60_000),
    },
    {
      cwd: join(dir, 'gadgets'),
      title: 'Polish the gadgets',
      prompt: 'polish them, and send our notes with the changes that are due',
      reply: 'Polished.',
      at: new Date(now - 120_000),
    },
  ]);

  const [widgets, gadgets] = chats;

  const key = keyName =>
    ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(keyName)}, bubbles: true, cancelable: true }))`,
    );

  const rows = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#picklist .pkrow')].map(r => ({ kind: [...r.classList].find(c => ['menu', 'chat', 'project', 'pr', 'ticket', 'action', 'toggle'].includes(c)), text: r.querySelector('.n').textContent, sel: r.classList.contains('sel') }))`,
    );

  await ctx.waitFor(`document.querySelector('#slist > .card[data-id="${widgets.id}"] .mxs[data-state="open"]')`, {
    what: 'the PR answered',
    timeout: 20000,
  });

  // ⌥⌘L: the menu
  await ctx.key('KeyL');

  await ctx.waitFor(
    `document.querySelector('#pick').open && document.querySelectorAll('#picklist .pkrow.menu').length === 17`,
    { what: 'the launcher’s menu' },
  );

  const menu = await rows();

  ctx.assert.deepEqual(
    menu.map(row => row.text),
    [
      'Find',
      'Find what was said',
      'Projects',
      'New chat',
      'The chats’ PRs',
      'Switches',
      'Settings',
      'Keys',
      'Tour',
      'What’s new',
      'Release notes',
      'Home',
      'PRs — what waits on you',
      'Space',
      'Skills',
      'Keeps going',
      'About peixAIrada',
    ],
  );

  await ctx.settle();
  await ctx.shot('menu');

  // a query finds a chat in its section; ⏎ opens it
  await ctx.fill('#pickq', 'polish');

  await ctx.waitFor(`document.querySelector('#picklist .pkhd')?.textContent === 'Chats'`, {
    what: 'the chats section',
  });

  ctx.assert.equal((await rows())[0].text, 'Polish the gadgets');
  await key('Enter');

  await ctx.waitFor(`!document.querySelector('#pick').open && window.peix.state().current === '${gadgets.id}'`, {
    what: 'the chat opened',
  });

  // what is typed whole leads the chats its letters are scattered in, a chat's own words what has only letters of them
  for (const [query, text, kind] of [
    ['new chat', 'New chat', 'action'],
    ['sounds', 'Sounds', 'toggle'],
    ['settings', 'Settings', 'action'],
    ['launch the', 'Teach the widget to launch', 'chat'],
    ['gadgets', 'Polish the gadgets', 'chat'],
    ['plsh gdg', 'Polish the gadgets', 'chat'],
  ]) {
    await ctx.key('KeyL');
    await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher' });
    await ctx.fill('#pickq', query);
    const [lead] = await rows();

    ctx.assert.deepEqual([lead.kind, lead.text.slice(0, text.length)], [kind, text], query);
    if (query === 'sounds') await ctx.shot('whole');
    await ctx.evaluate(`document.querySelector('#pick').close()`);
  }

  // > an action: the list hides
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher again' });
  await ctx.fill('#pickq', '>hide chat list');

  await ctx.waitFor(`document.querySelector('#picklist .pkrow.sel')?.textContent.includes('Hide the chat list')`, {
    what: 'the hide action first',
  });

  ctx.assert.ok(
    (await rows()).every(row => row.kind === 'action' || row.kind === 'toggle'),
    '> leaves only actions and switches',
  );

  // the header menu's own words for the tick find it
  await ctx.fill('#pickq', 'mark done');
  ctx.assert.match((await rows())[0].text, /^Tick it done/, JSON.stringify(await rows()));
  await ctx.fill('#pickq', '>hide chat list');

  await key('Enter');
  await ctx.waitFor(`document.querySelector('#main').classList.contains('lhide')`, { what: 'the list hidden' });
  await ctx.key('KeyB');
  await ctx.waitFor(`!document.querySelector('#main').classList.contains('lhide')`, { what: 'shown again' });

  // Switches ›: a switch flipped, the menu stays; ← back out
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher once more' });
  for (let press = 0; press < 5; press++) await key('ArrowDown');
  await key('ArrowRight');

  await ctx.waitFor(
    `[...document.querySelectorAll('#picklist .pkrow.toggle')].some(r => r.textContent.includes('Sounds'))`,
    { what: 'the switches' },
  );

  const sounds = (await rows()).findIndex(row => row.text === 'Sounds');

  for (let press = 0; press < sounds; press++) await key('ArrowDown');
  ctx.assert.equal((await ctx.peix('prefs()')).sounds, false);
  await key('Enter');

  await ctx.waitFor(
    `window.peix.prefs().sounds === true && document.querySelector('#pick').open && document.querySelector('#picklist .pkrow.sel .lsw.on')`,
    { what: 'the sounds on, the menu up' },
  );

  // Auto-tiling is one of them (2026-11-26), the setting's own checkbox flipped
  ctx.assert.ok(
    (await rows()).some(row => row.kind === 'toggle' && row.text.startsWith('Auto-tiling')),
    'Auto-tiling among the switches',
  );

  await ctx.settle();
  await ctx.shot('toggle');
  await key('Enter');
  await ctx.waitFor(`window.peix.prefs().sounds === false`, { what: 'and off again' });
  await key('ArrowLeft');
  await ctx.waitFor(`document.querySelectorAll('#picklist .pkrow.menu').length === 17`, { what: 'back on the menu' });

  // every switch the settings have is here, under its own name, with its pane; one greyed there says why and stays
  const inSettings = await ctx.evaluate(
    `JSON.stringify([...document.querySelectorAll('#sbody input[role="switch"][id]')]
      .filter(input => !input.closest('#spPlugins, .srow[hidden], .sgrp[hidden]'))
      .map(input => input.closest('.csub, .srow').querySelector('b').textContent))`,
  );

  await ctx.fill('#pickq', '>');
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.toggle')`, { what: 'the actions and the switches' });
  const names = (await rows()).filter(row => row.kind === 'toggle').map(row => row.text);

  for (const name of JSON.parse(inSettings)) {
    ctx.assert.ok(
      names.some(text => text === name || text.startsWith(`${name} — `)),
      `${name} among the switches: ${names}`,
    );
  }

  const first = async query => {
    await ctx.fill('#pickq', query);
    return (await rows())[0];
  };

  await first('chat names');
  await ctx.settle();
  await ctx.shot('named');
  ctx.assert.match((await first('>quiet hours')).text, /^Quiet hours/);
  ctx.assert.equal((await first('>jira')).text, 'Settings › Jira');

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: null }),
  });

  await ctx.waitFor(`!document.querySelector('#fishOn').checked`, { what: 'the fish off' });

  ctx.assert.match(
    (await first('>it says who waits for your review')).text,
    / — The fish has no box$/,
    'why, not what it does',
  );

  ctx.assert.equal((await first('>text size')).text, 'Settings › Appearance', 'a row that is no switch, by its pane');
  const watch = await first('>watch the threads');

  ctx.assert.match(watch.text, /^Watch the threads of open chats — Slack in the board is off$/);
  await key('Enter');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#slackWatch').checked`),
    false,
    'a greyed one stays off',
  );

  // the search of every chat, over its own switch: the row runs it, the keys in its box
  for (const query of ['search every chat', 'find in every chat', 'find every chat', '>search every chat']) {
    ctx.assert.match((await first(query)).text, /^Find what was said in every chat/, query);
  }

  await key('Enter');

  await ctx.waitFor(`!document.querySelector('#pick').open && document.activeElement?.closest('#everybox')`, {
    what: 'the search, the keys in its box',
  });

  await ctx.shot('every');
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher for the switch' });

  // one that deletes what it kept as it goes off is pressed in Settings, where that is said
  await first('>search every chat');

  await ctx.evaluate(
    `[...document.querySelectorAll('#picklist .pkrow.toggle')].find(row => /^Search every chat/.test(row.querySelector('.n').textContent)).click()`,
  );

  await ctx.waitFor(
    `!document.querySelector('#pick').open && document.querySelector('#settings').open && document.querySelector('.srow:has(#findIndex)').offsetParent`,
    { what: 'its row in Settings' },
  );

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#findIndex').checked`), true, 'the index still on');
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // a pane by its name
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher for a pane' });
  ctx.assert.equal((await first('settings jira')).text, 'Settings › Jira');
  await key('Enter');

  await ctx.waitFor(
    `document.querySelector('#settings').open && document.querySelector('#settings .stabs [aria-selected="true"]')?.dataset.tab === 'jira'`,
    { what: 'Settings on Jira' },
  );

  await ctx.evaluate(`document.querySelector('#settings').close()`);
  await ctx.key('KeyL');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the launcher back' });

  // # the PR by its number
  await ctx.fill('#pickq', '#57');
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.pr')`, { what: 'the PR row' });
  out.pr = (await rows())[0];
  ctx.assert.match(out.pr.text, /Teach the widget to launch/);
  await ctx.evaluate(`document.querySelector('#pick').close()`);

  // ?: the sheet of every key, narrowed by its box
  await ctx.waitFor(`!document.querySelector('dialog[open]')`, { what: 'nothing up' });

  await ctx.evaluate(
    `document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(
    `document.querySelector('#keysheet').open && document.querySelectorAll('#ksbody .kr').length > 20`,
    { what: 'the keys sheet' },
  );

  await ctx.settle();
  await ctx.shot('keys');
  await ctx.fill('#ksq', 'reload');

  out.keys = await ctx.evaluate(
    `[...document.querySelectorAll('#ksbody .kr:not([hidden]) kbd')].map(k => k.textContent)`,
  );

  ctx.assert.ok(out.keys.includes('⌥⌘R') && out.keys.length < 6, `the box narrows the sheet: ${out.keys}`);
  return out;
}
