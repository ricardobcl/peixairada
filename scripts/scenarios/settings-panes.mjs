// The settings as a sidebar and a search box (2026-10-16, the settings study's B): seven panes by task (eight since the chat's, 2026-10-17), the box with the
// keys as the dialog opens, each pane alone in front and named in the head, ↑ ↓ down the sidebar. What a search shows:
// the rows whose words hold every word typed, under their pane's name, the sidebar counting them, the words marked; a
// word nothing holds says so; Esc lets the search go before it closes the dialog, and the keys go back to whatever had
// them; the pane last shown is in front again, after a reload too. The sidebar's foot opens the keys sheet; the Hidden group is there only while something is hidden. The drawer's
// screen-reader mode follows VoiceOver, which the app says.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify({
    open: document.querySelector('#settings').open, focus: document.activeElement?.id || document.activeElement?.tagName,
    title: document.querySelector('#spTitle').textContent,
    panes: [...document.querySelectorAll('#settings .spane')].filter(p => !p.hidden).map(p => p.dataset.tab),
    rows: [...document.querySelectorAll('#settings .spane:not([hidden]) .srow:not(.nomatch)')].filter(r => r.getClientRects().length).map(r => r.querySelector('.sl b, .pn b, kbd')?.textContent.trim() || r.className),
    counts: Object.fromEntries([...document.querySelectorAll('#settings .stabs [data-tab]')].map(b => [b.dataset.tab, (b.classList.contains('dim') ? '-' : '') + b.querySelector('.sn').textContent])),
    marks: window.CSS?.highlights?.get('sfind')?.size ?? null, none: document.querySelector('#snone').hidden ? null : document.querySelector('#snone').textContent,
  })`,
      )
      .then(JSON.parse);

  const find = query =>
    ctx.evaluate(
      `(i => { i.value = ${JSON.stringify(query)}; i.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#sq'))`,
    );

  const esc = () =>
    ctx.evaluate(
      `(() => { const e = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; })()`,
    );

  const box = () =>
    ctx.evaluate(
      `(r => ({ x: r.left, y: r.top, width: r.width, height: r.height }))(document.querySelector('#settings').getBoundingClientRect())`,
    );

  // ⌘, from a control that has the keys: the search box takes them, General in front
  await ctx.evaluate(`document.querySelector('#gbar [data-bar="display"]').focus()`);
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.settle();
  out.opened = await look();

  ctx.assert.deepEqual(
    [out.opened.focus, out.opened.title, out.opened.panes],
    ['sq', 'General', ['general']],
    'the box has the keys, General in front',
  );

  ctx.assert.deepEqual(
    out.opened.rows,
    [
      'Notifications',
      'Gather what asks nothing',
      'Sounds',
      'Search every chat',
      'The fish has what waits on you',
      'It says who waits for your review',
      'It says which chat asked while you were out',
      'In-app editor',
      'External editor',
    ],
    "General's rows (full screen and links are the app's)",
  );

  await ctx.shot('1-general', await box());

  // each pane alone, named in the head; ↓ from a tab walks to the next
  out.panes = {};

  for (const tab of ['look', 'list', 'space', 'term', 'setup', 'jira', 'system', 'about']) {
    await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="${tab}"]').click()`);
    const view = await look();

    out.panes[tab] = { title: view.title, rows: view.rows.length };
    ctx.assert.deepEqual(view.panes, [tab], `${tab} alone`);
  }

  ctx.assert.deepEqual(
    Object.values(out.panes).map(pane => pane.title),
    ['Appearance', 'Chat list', 'Space', 'Terminal', 'Projects', 'Jira', 'Updates & access', 'About'], // About the last (2026-12-16)
  );

  // the quiet hours' switch stands in the switches' column, past its two times
  const tabTo = tab => ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="${tab}"]').click()`);

  await tabTo('loops');
  await ctx.settle();

  out.quiet = await ctx.evaluate(
    `['lrPause', 'lrQuiet', 'lrTo'].map(id => (rect => [Math.round(rect.right), Math.round(rect.top + rect.height / 2)])(document.getElementById(id).getBoundingClientRect()))`,
  );

  await ctx.shot('loops', await box());
  ctx.assert.equal(out.quiet[1][0], out.quiet[0][0], 'one column of switches');
  ctx.assert.ok(Math.abs(out.quiet[1][1] - out.quiet[2][1]) <= 1, 'beside its times');

  // what a PR's early read has under it is off with it, and says so
  const most = () =>
    ctx.evaluate(
      `(row => [row.classList.contains('off'), row.querySelector('small').textContent, document.querySelector('#erCap').disabled, document.querySelector('#erEffort').disabled])(document.querySelector('#erCap').closest('.srow'))`,
    );

  await tabTo('prs');
  await ctx.shot('prs', await box());
  ctx.assert.deepEqual(await most(), [true, 'Only while a PR is read before you open it', true, true]);
  await ctx.evaluate(`document.querySelector('#erOn').click()`);
  await ctx.waitFor(`!document.querySelector('#erCap').disabled`, { what: 'the row back with its switch' });

  ctx.assert.deepEqual(await most(), [
    false,
    'They hold in the quiet hours and past the usage line, as loops do',
    false,
    false,
  ]);

  await ctx.evaluate(`document.querySelector('#erOn').click()`);

  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="list"]').focus()`);

  await ctx.evaluate(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))`,
  );

  out.down = await look();
  ctx.assert.deepEqual([out.down.panes, out.down.focus], [['space'], 'stSpace'], '↓ is the next pane, with the keys');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#hiddenGrp').hidden`),
    true,
    'nothing hidden: no Hidden group',
  );

  // a search: every pane's matches under its name, counted in the sidebar, the words marked
  await ctx.evaluate(`document.querySelector('#sq').focus()`);
  await find('notif');
  out.notif = await look();

  ctx.assert.deepEqual(
    [out.notif.title, out.notif.panes, out.notif.rows],
    [
      'Results for “notif”',
      ['general', 'lunch', 'loops'],
      ['Notifications', 'Gather what asks nothing', 'Lunch', 'Quiet hours'],
    ],
    "lunch's row says it notifies (2026-10-18), and the loops' quiet hours (2026-12-14)",
  );

  ctx.assert.deepEqual(
    out.notif.counts,
    {
      general: '2',
      look: '-',
      list: '-',
      space: '-',
      term: '-',
      setup: '-',
      jira: '-',
      slack: '-',
      prs: '-',
      chat: '-',
      lunch: '1',
      usage: '-',
      loops: '1',
      plugins: '-',
      trials: '-',
      system: '-',
      about: '-',
    },
    'counted, the rest dimmed',
  );

  ctx.assert.ok(out.notif.marks > 0, `the words marked: ${out.notif.marks}`);
  await find('same height');
  out.dependent = await look();

  ctx.assert.deepEqual(
    [out.dependent.panes, out.dependent.rows],
    [['list'], ['Card size']],
    'a switch found by its own words, in the row that holds it',
  );

  await find('memory');
  out.meters = await look();

  ctx.assert.deepEqual(
    out.meters.rows,
    ['Show in the status bar', 'Draw on the GPU'],
    "a row found by its controls' words, and the GPU's by its reasons",
  );

  await find('key');
  out.key = await look();

  ctx.assert.ok(
    out.key.panes.includes('system') && out.key.rows.includes('Required') && out.key.rows.includes('New key'),
    `the board's key: ${JSON.stringify(out.key)}`,
  );

  await ctx.settle();
  await ctx.shot('2-search', await box());
  await find('zzzz');
  out.nothing = await look();
  ctx.assert.deepEqual([out.nothing.panes, out.nothing.none], [[], 'No setting matches “zzzz”.']);

  // the sidebar's foot is found too (2026-12-26): a button each, over what else matches
  const ways = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#sways button')].filter(way => way.getClientRects().length).map(way => way.textContent.trim())`,
    );

  out.ways = {};

  for (const words of ['shortcut', 'hotkeys', 'tour', 'help', 'zzzz']) {
    await find(words);
    out.ways[words] = [await ways(), (await look()).none];
  }

  ctx.assert.deepEqual(
    out.ways,
    {
      shortcut: [['Keyboard shortcuts'], null],
      hotkeys: [['Keyboard shortcuts'], null],
      tour: [['Take the tour'], null],
      help: [['Keyboard shortcuts', 'Take the tour'], null],
      zzzz: [[], 'No setting matches “zzzz”.'],
    },
    'the key sheet and the tour by their words',
  );

  await find('shortcut');
  await ctx.shot('3-way', await box());
  await ctx.evaluate(`document.querySelector('#sways button').click()`);

  await ctx.waitFor(`document.querySelector('#keysheet').open && !document.querySelector('#settings').open`, {
    what: 'the key sheet, the settings closed',
  });

  await ctx.evaluate(`document.querySelector('#keysheet').close()`);
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings again' });
  await ctx.evaluate(`document.querySelector('#sq').focus()`);
  await find('zzzz');

  // Esc: the search first, then the dialog — and the keys back where they were
  out.esc1 = { taken: await esc(), ...(await look()) };

  ctx.assert.deepEqual(
    [out.esc1.taken, out.esc1.open, out.esc1.panes, out.esc1.title],
    [true, true, ['space'], 'Space'],
    'Esc lets the search go, the pane before it in front',
  );

  out.esc2 = { taken: await esc() };
  await ctx.waitFor(`!document.querySelector('#settings').open`, { what: 'the settings closed' });
  await ctx.sleep(50);
  out.esc2.focus = await ctx.evaluate(`document.activeElement?.dataset.bar`);

  ctx.assert.deepEqual(
    out.esc2,
    { taken: true, focus: 'display' },
    'closed, and the keys back on the list bar’s Display',
  );

  // the sidebar's foot: the keys sheet, the settings closed first
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings again' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#spTitle').textContent`),
    'Space',
    'the pane in front kept while the page lives',
  );

  await ctx.evaluate(`document.querySelector('#keysBtn').click()`);

  await ctx.waitFor(`document.querySelector('#keysheet').open && !document.querySelector('#settings').open`, {
    what: 'the keys sheet instead',
  });

  await ctx.evaluate(`document.querySelector('#keysheet').close()`);

  // Terminal › Screen reader mode follows VoiceOver (2026-10-16): the app says so (peixVoiceOver), the switch on and off
  // with why while it runs, the pref untouched; without it the switch is the pref
  const reader = () =>
    ctx.evaluate(
      `(r => ({ on: r.querySelector('input').checked, off: r.querySelector('input').disabled && r.classList.contains('off'), say: r.querySelector('small').textContent }))(document.querySelector('#termReader').closest('.srow'))`,
    );

  out.reader = { browser: await reader() };
  ctx.assert.deepEqual(out.reader.browser, { on: false, off: false, say: 'The drawer’s lines read out as they come' });
  await ctx.evaluate(`window.peixVoiceOver(true)`);
  out.reader.vo = await reader();

  ctx.assert.deepEqual(
    out.reader.vo,
    { on: true, off: true, say: 'On while VoiceOver runs' },
    'on, and off with why, while VoiceOver runs',
  );

  ctx.assert.equal((await ctx.peix('prefs()')).termReader, false, 'the pref untouched');
  await ctx.evaluate(`window.peixVoiceOver(false)`);
  ctx.assert.deepEqual((await reader()).on, false, 'VoiceOver gone: the switch as it was');

  // Jira with no token: its line says where to paste one, from where it says it (the settings' Setup, before)
  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jira: { site: 'https://acme.atlassian.net', email: 'ada@acme.dev' } }),
  });

  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings, for Jira' });
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="jira"]').click()`);

  await ctx.waitFor(`/no API token/.test(document.querySelector('#jiraSet .sjst')?.textContent || '')`, {
    what: "Jira's line, no token",
  });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#jiraSet .sjst').textContent`),
    'no API token yet — paste one in the box above',
  );

  await ctx.cmd('Comma');

  // a new key is asked once more, in a line under its row that says what it does; the button keeps its name
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings, for the key' });
  await ctx.evaluate(`document.querySelector('#settings .stabs [data-tab="system"]').click()`);
  await ctx.evaluate(`document.querySelector('#keyNew').click()`);

  out.sure = await ctx.evaluate(
    `({ shown: !document.querySelector('#keySure').hidden, say: document.querySelector('#keySureSay').textContent, label: document.querySelector('#keyNew').textContent, focus: document.activeElement?.id })`,
  );

  ctx.assert.deepEqual(out.sure, {
    shown: true,
    say: 'Every browser loses the board until it has the new key, from a tab the board opens.',
    label: 'New key…',
    focus: 'keyNo',
  });

  await ctx.settle();
  await ctx.shot('3-new-key', await box());
  await ctx.evaluate(`document.querySelector('#keyNo').click()`);

  ctx.assert.deepEqual(
    await ctx.evaluate(`[document.querySelector('#keySure').hidden, document.activeElement?.id]`),
    [true, 'keyNew'],
    'Cancel: nothing made, the keys back on the button',
  );

  await ctx.cmd('Comma');

  // the pane last shown, after a reload too (2026-10-16, prefs.settingsPane)
  await ctx.reload();
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings after a reload' });

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `[document.querySelector('#spTitle').textContent, document.querySelector('#settings .stabs .on')?.dataset.tab, document.activeElement?.id]`,
    ),
    ['Updates & access', 'system', 'sq'],
    'the pane last shown again, its tab lit, the box with the keys',
  );

  // the sidebar (2026-12-26): whole in a window high enough; in the app's lowest its panes' names scroll, by the wheel and
  // the arrows, between the search box and the foot, which stay
  const side = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const dlg = document.querySelector('#settings'), tabs = dlg.querySelector('.stabs'), frame = dlg.getBoundingClientRect(), list = tabs.getBoundingClientRect();
          const inside = (el, r) => (b => b.top >= r.top && b.bottom <= r.bottom)(el.getBoundingClientRect());
          return { over: tabs.scrollHeight - tabs.clientHeight, dialog: dlg.scrollTop, search: inside(dlg.querySelector('.sfind'), frame), foot: inside(dlg.querySelector('#tourBtn'), frame),
            seen: [...tabs.children].filter(b => inside(b, list)).map(b => b.dataset.tab) };
        })())`,
      )
      .then(JSON.parse);

  const high = await side();

  ctx.assert.deepEqual(
    [high.over, high.dialog, high.search, high.foot],
    [0, 0, true, true],
    'whole, nothing to scroll',
  );

  await ctx.cmd('Comma');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 760,
    height: 520,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await ctx.cmd('Comma');
  await ctx.settle();
  out.low = await side();
  ctx.assert.ok(out.low.over > 0 && out.low.search && out.low.foot, 'the search box and the foot in sight');
  ctx.assert.ok(out.low.seen.includes('system'), 'the pane in front is, in the list');
  await ctx.shot('4-low', { x: 0, y: 0, width: 760, height: 520 });

  const at = await ctx.evaluate(
    `(r => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))(document.querySelector('#settings .stabs').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: -900 });
  await ctx.waitFor(`document.querySelector('#settings .stabs').scrollTop === 0`, { what: 'the wheel, up' });
  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: 900 });
  await ctx.waitFor(`document.querySelector('#settings .stabs').scrollTop > 0`, { what: 'the wheel, down' });

  // ↑ from the first goes round to the last
  await ctx.evaluate(
    `document.querySelector('#stGeneral').focus(); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }))`,
  );

  const last = await side();

  ctx.assert.ok(last.seen.includes('about') && last.search && last.dialog === 0, 'About, and the dialog has not moved');
  await ctx.cmd('Comma');
  return out;
}
