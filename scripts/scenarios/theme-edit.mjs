// ⌥⌘Y's sections and a theme's menu (2026-11-28). What this checks: with none of yours the board's themes come first
// and Yours after, its ＋ and a line, ＋ reached by the arrows and ⏎ on it the maker (2026-11-29); one of yours puts Yours first; ↑ from the board's first row goes up into Yours, ↓
// back. A tile's ⋯ — pressed by the mouse — opens its menu (one of the board's: Edit…, Duplicate as yours), Esc puts the
// menu away and leaves the grid up. ⌘E on one of the board's opens the maker on it (⌃E the box's own, on a Mac:
// 2026-12-03), named and not renamable, its tabs there; one colour changed and saved is all the setup's edit holds, the theme worn as changed, *edited* on its
// tile, and so after a reload. A menu, by its ⋯ or a right-click, selects nothing — the board behind stays; Delete and
// Reset ask in it, the question staying up under the mouse (2026-11-28: it vanished), Keep closing the menu (2026-11-29); one of yours
// deleted, the board's edit dropped, the selection where it was. Nothing typed for matches: *no theme matches*, no ＋.
// A file imported over one of the board's (2026-11-29: saving did nothing) is saved as your edit of it, the half with no
// file as the board has it. A half the family has from the board's own, changed, is the family's (2026-11-29). The grid
// closed before a Duplicate is answered leaves the board on what is worn (2026-12-02). A name of forty letters
// duplicated twice: each copy's name cut to leave its suffix room (2026-12-03).
export const meta = { server: true, fixture: 'auto', prefs: { theme: 'own', skinFollow: false, look: 'dark' } };

// a dark half as Ghostty writes it
const HARBOUR = `# Harbour
background = 101820
foreground = c9d1d9
cursor-color = f2a65a
${['#1b2733', '#e5676b', '#7cc47f', '#e8c06a', '#6aa6e8', '#c391e6', '#5fc8c4', '#c9d1d9', '#5d6b7a', '#f08488', '#98d89b', '#f2d38a', '#8cbcf2', '#d3aaf0', '#80dcd8', '#eef2f6'].map((hex, index) => `palette = ${index}=${hex}`).join('\n')}`;

const half = ground => ({
  bg: ground,
  panel: '#16212b',
  raise: '#1f2c38',
  crust: '#0b1218',
  ink: '#c9d1d9',
  muted: '#8b98a5',
  line: '#1f2c38',
  accent: '#f2a65a',
  working: '#e8a33d',
  idle: '#6cc070',
  needs: '#e5534b',
  watch: '#4fb7c9',
  spend: '#b08be0',
  code: '#1f2c38',
  hl: ['#8b98a5', '#f2a65a', '#e8c06a', '#c391e6', '#7cc47f', '#6aa6e8', '#c9d1d9', '#8b98a5'],
  proj: ['#6aa6e8', '#f2a65a', '#7cc47f'],
  ansi: Array.from({ length: 16 }, (_, index) => `#${index.toString(16).repeat(6)}`),
});

export default async function (ctx) {
  const heads = () =>
    ctx
      .evaluate(`JSON.stringify([...document.querySelectorAll('#themegrid .tsec')].map(h => h.firstChild.textContent))`)
      .then(JSON.parse);

  const sel = () => ctx.evaluate(`document.querySelector('#themegrid .tt.sel .nmt').textContent`);
  const skin = () => ctx.evaluate(`document.documentElement.dataset.skin || null`);
  const editOn = () => ctx.evaluate(`document.documentElement.dataset.edit || null`);

  // the menu's rows as shown — none while it is put away
  const menuRows = () =>
    ctx
      .evaluate(
        `JSON.stringify(document.querySelector('#thmenu').hidden ? [] : [...document.querySelectorAll('#thmenu button')].map(b => b.textContent))`,
      )
      .then(JSON.parse);

  const tile = name =>
    `[...document.querySelectorAll('#themegrid .tw')].find(w => w.querySelector('.nmt').textContent === ${JSON.stringify(name)})`;

  // the mouse's own press, so focus and the grid's mousedown are the page's — on what is scrolled into sight first, as a
  // hand would: the grid opens scrolled to the theme worn, and a tile above it (Yours, over Matte Black's row) is out
  // of the grid's box, where a press lands on the dialog
  const press = async (el, button = 'left') => {
    const at = JSON.parse(
      await ctx.evaluate(
        `(node => { node.scrollIntoView({ block: 'nearest', behavior: 'instant' }); const r = node.getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }); })(${el})`,
      ),
    );

    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', {
        type,
        ...at,
        button,
        buttons: type === 'mousePressed' ? (button === 'right' ? 2 : 1) : 0,
        clickCount: 1,
      });
    }

    await ctx.settle();
  };

  // a row of the menu, pressed by the mouse
  const row = name =>
    press(
      `[...document.querySelectorAll('#thmenu button')].find(b => b.textContent.startsWith(${JSON.stringify(name)}))`,
    );

  const hit = async (key, code, vk, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers });
    }

    await ctx.settle();
  };

  const open = async mine => {
    for (let tries = 0; ; tries++) {
      await ctx.key('KeyY');
      await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the grid' });
      if ((await ctx.evaluate(`document.querySelectorAll('#themegrid .tt.mine').length`)) === mine) break;
      if (tries > 20) throw new Error(`the grid never showed ${mine} of yours`);
      await ctx.evaluate(`document.querySelector('#themes').close()`);
      await ctx.sleep(250);
    }

    await ctx.settle();
  };

  const close = async () => {
    await hit('Escape', 'Escape', 27);
    await ctx.waitFor(`!document.querySelector('#themes').open`, { what: 'the grid closed' });
  };

  // none of yours: the board's first, Yours after with ＋ and its line
  await open(0);
  ctx.assert.deepEqual(await heads(), ['Built in', 'Yours'], 'the board’s first while you have none');

  ctx.assert.ok(
    await ctx.evaluate(`!!document.querySelector('#themegrid .tempty') && !!document.querySelector('#themeNewTile')`),
    'Yours: ＋ and a line',
  );

  // ＋ is one of the arrows' stops (2026-11-29: they never reached it): ↓ to the grid's foot lands on it, the foot
  // saying what ⏎ does; ← to the board's last, → to ＋ again; ⏎ the maker, the grid closed
  const onPlus = () => ctx.evaluate(`!!document.querySelector('#themegrid .tt.new.sel')`);
  const foot = () => ctx.evaluate(`document.querySelector('#themenote').textContent`);

  for (let tries = 0; !(await onPlus()) && tries < 20; tries++) await hit('ArrowDown', 'ArrowDown', 40);
  ctx.assert.equal(await onPlus(), true, '↓ to the foot: ＋ selected');
  ctx.assert.equal(await foot(), 'New theme — ⏎ or a click opens the maker', '…the foot says what ⏎ does');
  await ctx.shot('plus');
  await hit('ArrowLeft', 'ArrowLeft', 37);
  ctx.assert.equal(await onPlus(), false, '← off it');
  ctx.assert.match(await foot(), / — ⏎ or a double-click wears it$/, '…onto the board’s last');
  await hit('ArrowRight', 'ArrowRight', 39);
  ctx.assert.equal(await onPlus(), true, '→ onto it again');
  await hit('Enter', 'Enter', 13);

  await ctx.waitFor(`document.querySelector('#tmaker').open && !document.querySelector('#themes').open`, {
    what: '⏎ on ＋: the maker',
  });

  await hit('Escape', 'Escape', 27);
  await ctx.waitFor(`!document.querySelector('#tmaker').open`, { what: 'the maker closed' });
  await open(0);
  ctx.assert.equal(await sel(), 'peixAIrada', 'the grid again on the theme worn');

  await close();

  // one of yours: Yours first
  const put = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ themes: { custom: { harbour: { name: 'Harbour', dark: half('#101820'), light: null } } } }),
  });

  ctx.assert.equal(put.status, 200);
  await open(1);
  ctx.assert.deepEqual(await heads(), ['Yours', 'Built in'], 'one of yours: Yours first');
  ctx.assert.equal(await sel(), 'peixAIrada', 'on the theme worn');
  const worn = await skin();

  await hit('ArrowUp', 'ArrowUp', 38);
  ctx.assert.equal(await sel(), 'Harbour', '↑ from the board’s first row: up into Yours');
  const harbour = await skin();

  ctx.assert.notEqual(harbour, worn, 'Harbour shown behind');

  // → from your last: ＋, the board behind as worn — ＋ is no theme to show (2026-11-29) —, ← Harbour again
  await hit('ArrowRight', 'ArrowRight', 39);
  ctx.assert.equal(await onPlus(), true, '→ from Harbour: ＋');
  ctx.assert.equal(await skin(), worn, '…the board behind as worn');
  await hit('ArrowLeft', 'ArrowLeft', 37);
  ctx.assert.deepEqual([await sel(), await skin()], ['Harbour', harbour], '← Harbour again');
  await hit('ArrowDown', 'ArrowDown', 40);
  ctx.assert.equal(await sel(), 'peixAIrada', '↓ back');

  // Tokyo Night's ⋯: its menu, the selection and the board behind as they were; Esc puts the menu away, the grid stays
  const shown = await skin();

  await press(`${tile('Tokyo Night')}.querySelector('.tmore')`);
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'Tokyo Night’s menu' });
  ctx.assert.deepEqual(await menuRows(), ['Edit…⌘E', 'Duplicate as yours'], 'one of the board’s, unchanged');
  ctx.assert.equal(await sel(), 'peixAIrada', 'the menu selects nothing');
  ctx.assert.equal(await skin(), shown, '…and the board behind stays');
  ctx.assert.equal(await ctx.evaluate(`document.activeElement?.textContent`), 'Edit…⌘E', 'the keys in the menu');
  await ctx.shot('menu');
  await hit('Escape', 'Escape', 27);
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#thmenu').hidden`), true, 'Esc: the menu away');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#themes').open`), true, '…the grid still up');
  ctx.assert.equal(await ctx.evaluate(`document.activeElement?.id`), 'themeq', 'the keys back in the box');

  // Duplicate, the grid closed before the setup answers (2026-12-02): the board stays on what is worn, not the tile
  // selected — Kanagawa, shown behind
  await press(`${tile('Kanagawa')}.querySelector('.tt')`);
  ctx.assert.equal(await sel(), 'Kanagawa', 'Kanagawa selected');
  ctx.assert.notEqual(await skin(), worn, '…and shown behind');
  await press(`${tile('Kanagawa')}.querySelector('.tmore')`);
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'Kanagawa’s menu' });

  // the setup's answer held back 400 ms, so the grid is closed, its close event and all, before it comes
  await ctx.evaluate(
    `(fetch => { window.fetch = (...ask) => new Promise(done => setTimeout(done, 400)).then(() => fetch(...ask)); window.__fetch = fetch; })(window.fetch)`,
  );

  await ctx.evaluate(
    `([...document.querySelectorAll('#thmenu button')].find(b => b.textContent.startsWith('Duplicate')).click(), document.querySelector('#themes').close())`,
  );

  await ctx.waitFor(`Object.keys(window.peix.prefs().themesMade || {}).length === 2`, { what: 'the copy heard' });
  await ctx.evaluate(`window.fetch = window.__fetch`);
  await ctx.settle();
  ctx.assert.equal(await skin(), worn, 'closed mid-save: the board on the theme worn');

  const back = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ themes: { custom: { harbour: { name: 'Harbour', dark: half('#101820'), light: null } } } }),
  });

  ctx.assert.equal(back.status, 200);
  await open(1);

  // ⌘E on the one selected: the maker on Tokyo Night, as the board has it — ⌃E first, the box's own on a Mac (2026-12-03)
  await press(`${tile('Tokyo Night')}.querySelector('.tt')`);
  ctx.assert.equal(await sel(), 'Tokyo Night', 'Tokyo Night selected by a click');
  await hit('e', 'KeyE', 69, 2);
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmaker').open`), false, '⌃E: the line’s end, no maker');
  await hit('e', 'KeyE', 69, 4);

  await ctx.waitFor(`document.querySelector('#tmaker').open && !document.querySelector('#themes').open`, {
    what: 'the maker on Tokyo Night',
  });

  ctx.assert.deepEqual(
    JSON.parse(
      await ctx.evaluate(
        `JSON.stringify({ title: document.querySelector('#tmTitle').textContent, name: document.querySelector('#tmName').value, fixed: document.querySelector('#tmName').readOnly, tabs: getComputedStyle(document.querySelector('#tmaker .tmtabs')).display !== 'none' })`,
      ),
    ),
    { title: 'Change Tokyo Night', name: 'Tokyo Night', fixed: true, tabs: true },
    'named, its name kept, its tabs there',
  );

  await ctx.evaluate(`document.querySelector('#tmaker .tmr[data-k="accent"]').click()`);
  await ctx.waitFor(`!!document.querySelector('#tmaker .tmed[data-ed="accent"]')`, { what: 'the accent’s editor' });
  await ctx.fill('#tmaker .tmed .tmhex', '#ff8800');

  await ctx.waitFor(`/^1 colour changed/.test(document.querySelector('#tmCount').textContent)`, {
    what: 'one counted',
  });

  await ctx.evaluate(`document.querySelector('#tmSave').click()`);
  await ctx.waitFor(`!document.querySelector('#tmaker').open`, { what: 'saved' });

  ctx.assert.deepEqual(
    (await ctx.server.api('api/config')).body.themes.edits,
    { 'tokyo-night': { dark: { accent: '#ff8800' } } },
    'the setup holds the one colour changed',
  );

  ctx.assert.equal((await ctx.peix('prefs()')).theme, 'tokyo-night', 'Tokyo Night worn');
  await ctx.waitFor(`document.documentElement.dataset.edit === 'ed-tokyo-night-dark'`, { what: 'worn as changed' });
  ctx.assert.equal(await skin(), 'tokyo-night', 'over Tokyo Night as it ships (2026-12-03)');

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--unread').trim()`),
    '#ff8800',
    'its accent on the board',
  );

  // a reload: still changed, and said so on its tile
  await ctx.reload();

  ctx.assert.deepEqual(
    [await skin(), await editOn()],
    ['tokyo-night', 'ed-tokyo-night-dark'],
    'changed after a reload',
  );

  await open(1);
  ctx.assert.match(await ctx.evaluate(`${tile('Tokyo Night')}.querySelector('.nm').textContent`), /edited/, 'edited');
  await ctx.settle();
  await ctx.shot('edited');

  // Harbour deleted from a right-click's menu — it asks, the question staying up — Tokyo Night selected throughout
  ctx.assert.equal(await sel(), 'Tokyo Night', 'on the theme worn');
  await press(`${tile('Harbour')}.querySelector('.tshot')`, 'right');
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'Harbour’s menu, by a right-click' });
  ctx.assert.deepEqual(await menuRows(), ['Edit…⌘E', 'Duplicate', 'Delete…'], 'one of yours');
  ctx.assert.equal(await sel(), 'Tokyo Night', 'a right-click selects nothing');
  await row('Delete…');
  ctx.assert.deepEqual(await menuRows(), ['Delete HarbourFrom your setup: the app and every browser', 'Keep'], 'asks');
  await row('Delete Harbour');
  await ctx.waitFor(`!document.querySelector('#themegrid .tt.mine')`, { what: 'Harbour gone' });
  ctx.assert.deepEqual((await ctx.server.api('api/config')).body.themes.custom, {}, 'gone from the setup');
  ctx.assert.equal(await sel(), 'Tokyo Night', 'still on Tokyo Night');
  ctx.assert.deepEqual(await heads(), ['Built in', 'Yours'], 'none of yours left: the board’s first');

  // nothing typed for matches: the line alone — no ＋ — and nothing to wear
  await ctx.fill('#themeq', 'zzzz');
  await ctx.waitFor(`!document.querySelector('#themegrid .tt')`, { what: 'no tile' });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#themegrid').textContent`),
    'no theme matches',
    'said, and nothing else: no ＋',
  );

  await ctx.settle();
  await ctx.shot('no-match');

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#themenote').textContent`), '', 'the foot says nothing');
  await ctx.fill('#themeq', '');

  await ctx.waitFor(`document.querySelectorAll('#themegrid .tt[data-i]:not(.new)').length === 14`, {
    what: 'every theme back',
  });

  // a right-click: its menu, at the pointer, with Reset…; it asks, Keep closes the menu, then the theme as shipped
  await press(`${tile('Tokyo Night')}.querySelector('.tt')`);
  ctx.assert.equal(await sel(), 'Tokyo Night', 'Tokyo Night selected again (typing went to the first)');
  await press(`${tile('Tokyo Night')}.querySelector('.tshot')`, 'right');
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'the menu by a right-click' });
  ctx.assert.deepEqual(await menuRows(), ['Edit…⌘E', 'Duplicate as yours', 'Reset to the original…'], 'Reset, changed');
  await row('Reset to the original');
  ctx.assert.match((await menuRows())[0], /^Reset Tokyo Night/, 'asks once');
  await row('Keep');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#thmenu').hidden`), true, 'Keep: the menu closed');
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#themes').open`), true, '…the grid still up');
  ctx.assert.equal(await ctx.evaluate(`document.activeElement?.id`), 'themeq', '…the keys back in the box');
  ctx.assert.equal(await sel(), 'Tokyo Night', '…Tokyo Night still selected');
  ctx.assert.ok((await ctx.server.api('api/config')).body.themes.edits['tokyo-night'], 'nothing dropped');
  await press(`${tile('Tokyo Night')}.querySelector('.tshot')`, 'right');
  await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'the menu again' });
  await row('Reset to the original');
  await row('Reset Tokyo Night');
  await ctx.waitFor(`document.querySelector('#thmenu').hidden`, { what: 'the menu away' });
  ctx.assert.deepEqual((await ctx.server.api('api/config')).body.themes.edits, {}, 'the edit gone from the setup');

  await ctx.waitFor(`!/edited/.test(${tile('Tokyo Night')}.querySelector('.nm').textContent)`, {
    what: 'not marked edited',
  });

  ctx.assert.deepEqual([await skin(), await editOn()], ['tokyo-night', null], 'shown as shipped');
  await hit('Enter', 'Enter', 13);
  await ctx.waitFor(`!document.querySelector('#themes').open`, { what: 'worn' });

  ctx.assert.notEqual(
    await ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--unread').trim()`),
    '#ff8800',
    'its own accent again',
  );

  // a file imported over Tokyo Night: saved as your edit of it, its light half left as it ships
  await open(0);
  ctx.assert.equal(await sel(), 'Tokyo Night', 'on the theme worn');
  await hit('e', 'KeyE', 69, 4);
  await ctx.waitFor(`document.querySelector('#tmaker').open`, { what: 'the maker on Tokyo Night again' });
  await ctx.evaluate(`document.querySelector('#tmaker .tmtab[data-tab="import"]').click()`);
  await ctx.fill('#tmPaste', HARBOUR);

  await ctx.waitFor(`/Read as Ghostty/.test(document.querySelector('#tmaker .tmread')?.textContent || '')`, {
    what: 'the file read',
  });

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#tmaker .tmother').textContent`),
    /^The light half stays as Tokyo Night has it/,
    'the other half the board’s, not mirrored',
  );

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmName').value`), 'Tokyo Night', 'still its name');
  await ctx.settle();
  await ctx.shot('import-over');
  await ctx.evaluate(`document.querySelector('#tmSave').click()`);
  await ctx.waitFor(`!document.querySelector('#tmaker').open`, { what: 'saved' });
  const edit = (await ctx.server.api('api/config')).body.themes.edits['tokyo-night'];

  ctx.assert.deepEqual(
    { bg: edit?.dark?.bg, ink: edit?.dark?.ink, ansi: edit?.dark?.ansi?.[1], light: edit && 'light' in edit },
    { bg: '#101820', ink: '#c9d1d9', ansi: '#e5676b', light: false },
    'the file’s colours are the edit, its dark half only',
  );

  await ctx.waitFor(`document.documentElement.dataset.edit === 'ed-tokyo-night-dark'`, { what: 'worn as imported' });

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`),
    '#101820',
    'the file’s ground on the board',
  );

  // a half the family has from the board's own (2026-11-29): Matte Black's light half is peixAIrada light, and
  // Settings says it has none of its own — till it is changed: then it is the family's, *its light half*
  const look = async mode => {
    await ctx.evaluate(`document.querySelector('#lookPick [data-look="${mode}"]').click()`);
    await ctx.waitFor(`window.peix.prefs().look === '${mode}'`, { what: `Appearance › ${mode}` });
  };

  const says = () => ctx.evaluate(`document.querySelector('#themeSay').textContent`);

  await open(0);
  await ctx.fill('#themeq', 'matte');

  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt')?.textContent === 'Matte Black'`, {
    what: 'Matte Black found',
  });

  await hit('Enter', 'Enter', 13);
  await ctx.waitFor(`window.peix.prefs().theme === 'matte-black'`, { what: 'Matte Black worn' });
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'Settings' });
  await ctx.evaluate(`document.querySelector('.stabs [data-tab="look"]').click()`);
  await ctx.waitFor(`!document.querySelector('#spLook').hidden`, { what: 'Appearance' });
  await look('light');
  ctx.assert.equal(await says(), 'peixAIrada light: Matte Black has no light half', 'unchanged: the board’s own');
  const edits = (await ctx.server.api('api/config')).body.themes.edits;

  const changed = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ themes: { custom: {}, edits: { ...edits, 'matte-black': { light: { bg: '#f7f3e8' } } } } }),
  });

  ctx.assert.equal(changed.status, 200);

  await ctx.waitFor(`document.querySelector('#themeSay').textContent === 'Its light half'`, {
    what: 'changed: its own light half',
  });

  ctx.assert.equal(
    await ctx.evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()`),
    '#f7f3e8',
    'the light half as changed, worn',
  );

  await ctx.settle();
  await ctx.shot('own-half');
  await look('dark');
  await hit('Escape', 'Escape', 27);
  await ctx.waitFor(`!document.querySelector('#settings').open`, { what: 'Settings closed' });

  // a name of forty letters duplicated, twice (2026-12-03: cut after its suffix, the copy's name was the name itself, and
  // the loop looking for a free one never ended): each copy's name cut to make room for its suffix
  const LONG = 'A theme whose name runs to forty letters';
  const themes = (await ctx.server.api('api/config')).body.themes;

  const long = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      themes: { ...themes, custom: { long: { name: LONG, dark: half('#101820'), light: null } } },
    }),
  });

  ctx.assert.equal(long.status, 200);
  await open(1);

  for (const mine of [2, 3]) {
    await press(`${tile(LONG)}.querySelector('.tmore')`);
    await ctx.waitFor(`!document.querySelector('#thmenu').hidden`, { what: 'its menu' });
    await row('Duplicate');

    await ctx.waitFor(`document.querySelectorAll('#themegrid .tt.mine').length === ${mine}`, {
      what: `copy ${mine - 1}`,
    });
  }

  const names = Object.values((await ctx.server.api('api/config')).body.themes.custom)
    .map(theme => theme.name)
    .sort();

  ctx.assert.deepEqual(
    names,
    ['A theme whose name runs to forty copy 2', 'A theme whose name runs to forty le copy', LONG],
    'each copy named within forty letters',
  );

  await close();

  return { heads: await heads() };
}
