// An edit of one of the board's changes what it changed and nothing else (2026-12-03: worn as a theme of its own, every
// token worked out again, an edit of the board's own moved seventeen it never touched, and the rules on the shipped
// data-skin stopped). What this checks, by every custom property on the root, the list, the status bar, the header and
// the transcript, read before and after: the board's own light with its money colour changed — that alone; its dark
// with its code ground changed — the code block's and the terminal's; Black's dark with its accent changed — worn over
// `black`, its transcript still without a ground, what derives from the accent alone moved (Graphite's primary among
// it since the look is the board's base, 2026-12-13); Softened's dark half changed, its light half in the dark
// frame — the frame moved, the chat not; the maker on the board's own — nothing moved till a colour is changed, then
// that colour; its dark half's ground made light, Save refused, saying why. A copy of the themes in prefs that is not
// whole: the page loads, not wearing it.
export const meta = { server: true, fixture: 'auto', prefs: { theme: 'own', look: 'light', skinFollow: false } };

const PARTS = [':root', '#sessions', '#sbar', 'main', '#shead', '#log'];

export default async function (ctx) {
  const [open] = ctx.fixture.chats;

  await ctx.openChat(open.id);

  const names = JSON.parse(
    await ctx.evaluate(
      `JSON.stringify([...new Set([...document.styleSheets].flatMap(sheet => [...sheet.cssRules]).flatMap(function walk(rule) { return [...(rule.style ? [...rule.style].filter(name => name.startsWith('--')) : []), ...(rule.cssRules ? [...rule.cssRules].flatMap(walk) : [])]; }))])`,
    ),
  );

  const read = () =>
    ctx
      .evaluate(
        `JSON.stringify(Object.fromEntries(${JSON.stringify(PARTS)}.map(at => [at, (node => Object.fromEntries(${JSON.stringify(names)}.map(name => [name, getComputedStyle(node).getPropertyValue(name).trim()])))(at === ':root' ? document.documentElement : document.querySelector(at))])))`,
      )
      .then(JSON.parse);

  // each property that moved, and where
  const moved = (before, after) => {
    const out = {};

    for (const part of PARTS) {
      for (const name of names) if (before[part][name] !== after[part][name]) (out[name] ||= []).push(part);
    }

    return out;
  };

  const worn = () =>
    ctx
      .evaluate(
        `JSON.stringify([document.documentElement.dataset.skin || null, document.documentElement.dataset.edit || null])`,
      )
      .then(JSON.parse);

  const setEdits = async edits => {
    const put = await ctx.server.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ themes: { custom: {}, edits } }),
    });

    ctx.assert.equal(put.status, 200);
  };

  const hit = async (key, code, vk, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, modifiers });
    }

    await ctx.settle();
  };

  const look = async mode => {
    await ctx.evaluate(`document.querySelector('#lookPick [data-look="${mode}"]').click()`);
    await ctx.waitFor(`document.documentElement.dataset.theme === '${mode}'`, { what: mode });
  };

  // a theme found in ⌥⌘Y and worn
  const wear = async name => {
    await ctx.key('KeyY');
    await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the grid' });
    await ctx.fill('#themeq', name.toLowerCase());

    await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt')?.textContent === ${JSON.stringify(name)}`, {
      what: name,
    });

    await hit('Enter', 'Enter', 13);
    await ctx.waitFor(`!document.querySelector('#themes').open`, { what: `${name} worn` });
    await ctx.settle();
  };

  // an edit put, and what moved
  const across = async (edits, want) => {
    await setEdits({});
    await ctx.waitFor(`!document.documentElement.dataset.edit`, { what: 'as it ships' });
    await ctx.settle();
    const before = await read();

    await setEdits(edits);
    await ctx.waitFor(`document.documentElement.dataset.edit === ${JSON.stringify(want)}`, { what: want });
    await ctx.settle();
    return moved(before, await read());
  };

  // the board's own light, its money colour changed: that alone, everywhere; no data-skin, so its own rules hold
  const spend = await across({ own: { light: { spend: '#123456' } } }, 'ed-own-light');

  ctx.assert.deepEqual(spend, { '--spend': PARTS }, 'the board’s own light: --spend alone');
  ctx.assert.deepEqual(await worn(), [null, 'ed-own-light'], '…over the board’s own');

  // its dark, its code ground changed: the code block's and the terminal's
  await look('dark');
  const code = await across({ own: { dark: { code: '#000000' } } }, 'ed-own-dark');

  ctx.assert.deepEqual(Object.keys(code).sort(), ['--code-bg', '--term-bg'], 'the board’s own dark: the code ground’s');

  // Black's dark, its accent changed: over `black`, whose transcript wears no ground of its own
  await wear('Black');
  const logGround = () => ctx.evaluate(`getComputedStyle(document.querySelector('#log')).backgroundColor`);
  const ground = await logGround();
  const accent = await across({ black: { dark: { accent: '#ff8800' } } }, 'ed-black-dark');

  ctx.assert.deepEqual(await worn(), ['black', 'ed-black-dark'], 'Black: over black');
  ctx.assert.equal(await logGround(), ground, '…its transcript as it ships');
  ctx.assert.ok(accent['--accent'] && accent['--unread'], 'its accent moved');

  ctx.assert.deepEqual(
    Object.keys(accent).filter(name => !/^--(accent|unread|term-sel|page-sel|tablit|g-primary)$/.test(name)),
    [],
    '…and only what derives from it',
  );

  // Softened's dark half (the board's own) changed, its light half in the dark frame: the frame's grounds, not the chat's
  await wear('Softened');
  await look('light');
  await ctx.evaluate(`(box => box.checked || box.click())(document.querySelector('#darkFrame'))`);
  await ctx.waitFor(`document.documentElement.dataset.frame === 'dark'`, { what: 'the dark frame' });
  const frame = await across({ softened: { dark: { bg: '#101010' } } }, 'ed-softened-light');

  ctx.assert.deepEqual(await worn(), ['softened', 'ed-softened-light'], 'Softened light: over softened, for its frame');
  ctx.assert.ok(frame['--bg']?.includes('#sessions') && frame['--bg']?.includes('#sbar'), 'the list’s ground moved');

  ctx.assert.deepEqual(
    Object.entries(frame)
      .filter(
        ([name, parts]) =>
          !['--frame', '--side'].includes(name) && parts.some(part => !['#sessions', '#sbar'].includes(part)),
      )
      .map(([name]) => name),
    [],
    '…the chat’s did not, the frame’s own colour (and the sidebar’s, var(--frame)) aside',
  );

  await ctx.evaluate(`document.querySelector('#darkFrame').click()`);
  await ctx.waitFor(`document.documentElement.dataset.frame === 'light'`, { what: 'the light frame again' });

  // the maker on the board's own, dark: the draft over it moves nothing; one colour changed moves that one
  await wear('peixAIrada');
  await look('dark');
  await setEdits({});
  await ctx.waitFor(`!document.documentElement.dataset.edit`, { what: 'as it ships' });
  await ctx.settle();
  const before = await read();

  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelector('#themes').open`, { what: 'the grid' });
  await ctx.waitFor(`document.querySelector('#themegrid .tt.sel .nmt')?.textContent === 'peixAIrada'`, { what: 'own' });
  await hit('e', 'KeyE', 69, 4);
  await ctx.waitFor(`document.querySelector('#tmaker').open`, { what: 'the maker on the board’s own' });
  await ctx.waitFor(`document.documentElement.dataset.edit === 'draft-dark'`, { what: 'the draft worn' });
  await ctx.settle();
  ctx.assert.deepEqual(await worn(), [null, 'draft-dark'], 'the draft over the board’s own');
  ctx.assert.deepEqual(moved(before, await read()), {}, 'nothing changed, nothing moved');
  await ctx.evaluate(`document.querySelector('#tmaker .tmr[data-k="spend"]').click()`);
  await ctx.waitFor(`!!document.querySelector('#tmaker .tmed[data-ed="spend"]')`, { what: 'its editor' });
  await ctx.fill('#tmaker .tmed .tmhex', '#123456');

  await ctx.waitFor(`getComputedStyle(document.documentElement).getPropertyValue('--spend').trim() === '#123456'`, {
    what: 'the draft’s money colour',
  });

  await ctx.settle();
  ctx.assert.deepEqual(Object.keys(moved(before, await read())), ['--spend'], 'one colour changed, one moved');

  // the dark half's chat ground made light: Save refuses, saying why — no ink can hold 4.5:1 there — and saves nothing
  await ctx.evaluate(`document.querySelector('#tmaker .tmr[data-k="bg"]').click()`);
  await ctx.waitFor(`!!document.querySelector('#tmaker .tmed[data-ed="bg"]')`, { what: 'the ground’s editor' });
  await ctx.fill('#tmaker .tmed .tmhex', '#f4f4f4');

  await ctx.waitFor(`getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() === '#f4f4f4'`, {
    what: 'a light ground on the dark half',
  });

  await ctx.evaluate(`document.querySelector('#tmSave').click()`);

  await ctx.waitFor(`/cannot hold 4\\.5:1/.test(document.querySelector('.note')?.textContent || '')`, {
    what: 'refused',
  });

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('.note').textContent`),
    'The dark half’s chat ground is light: its small text cannot hold 4.5:1 there — Darken it',
    'said why',
  );

  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#tmaker').open`), true, '…the maker still up');
  ctx.assert.deepEqual((await ctx.server.api('api/config')).body.themes.edits, {}, '…nothing saved');
  await hit('Escape', 'Escape', 27);

  await ctx.waitFor(`!document.querySelector('#tmaker').open && !document.documentElement.dataset.edit`, {
    what: 'the maker closed',
  });

  // a copy in prefs that is not whole (2026-12-03: one killed the page at load): not worn, and the reload lives
  const whole = {
    ...Object.fromEntries(
      'bg panel raise crust ink muted line accent working idle needs watch spend code'
        .split(' ')
        .map((key, index) => [key, `#${(0x101820 + index * 0x0a0a0a).toString(16)}`]),
    ),
    hl: Array(8).fill('#8a99a9'),
    proj: ['#f2a65a'],
    ansi: Array(16).fill('#c9d1d9'),
  };

  const put = await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      themes: {
        custom: { good: { name: 'Good', dark: whole } },
        edits: { 'tokyo-night': { dark: { accent: '#ff8800' } } },
      },
    }),
  });

  ctx.assert.equal(put.status, 200);
  const skinNames = () => ctx.evaluate(`window.peix.skins().map(([name]) => name)`);

  await ctx.waitFor(`window.peix.skins().some(([name]) => name === 'my-good-dark')`, { what: 'the setup’s theme' });

  await ctx.evaluate(`(prefs => localStorage.setItem('peixairada-prefs', JSON.stringify({
    ...prefs,
    themesMade: { ...prefs.themesMade, bad: { name: 'Bad', dark: { bg: 'red' } }, worse: null },
    themeEdits: { ...prefs.themeEdits, nord: { dark: { accent: 'orange' } }, gruvbox: [] },
  })))(JSON.parse(localStorage.getItem('peixairada-prefs')))`);

  await ctx.reload();
  const kept = await skinNames();

  ctx.assert.ok(kept.includes('my-good-dark') && kept.includes('ed-tokyo-night-dark'), 'the whole ones worn');
  ctx.assert.ok(!kept.some(name => /^(my-(bad|worse)|ed-(nord|gruvbox))-/.test(name)), 'the rest not');

  return { spend, code: Object.keys(code), accent: Object.keys(accent), frame: Object.keys(frame) };
}
