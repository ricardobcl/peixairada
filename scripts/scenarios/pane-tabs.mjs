// The chat's pages as tabs (2026-09-20), with the app's bridge faked: ⌥⌘G puts a PR on a tab of its own, again (the
// picker, the other row) the second beside it, ⌥⌘E the editor, ⌥⌘T a zsh — five tabs. Since 2026-09-22 a tab that is
// new splits the column and opens in its right half, so the strip the keys are in is `#ptabsB` from the first page on
// — `strip()` below is whichever that is, and the left half keeps the chat; the shell hears one `pane` message per change (the chat's
// pages, the one to show, the pane's place: the chat column below the strip); Esc through the shell goes back to
// the chat; × forgets a page; the tab a chat was on comes back with it; a zsh that ends takes its tab. The strip
// also carries the address of the page on top (2026-09-21): the key's URL until the shell reports a navigation
// (peixPaneUrl), shown without its scheme, edited by a click (2026-10-27: ⏎ loads it in that view, esc or a blur puts it
// back), and remembered per page across tab switches.
// Since 2026-09-25 each half's strip lists its own tabs — claude on the left, the pages and the zsh on the right —
// and a page dragged onto the left half is up there, beside the one on the right. Every half has its strip, one tab or
// many (2026-12-10: claude alone on the left, the editor alone on the right); a click on a page tells the board its half has the keys
// (peixPaneFocus); ⌥⌘W closes the tab the keys are in, and ··· closes the editor. Since 2026-10-11 (the studies' Q5) the
// page in front is its own address: its tab grows into the field, ‹ › ↻ ↗ inside it, and a page behind wears its name;
// since 2026-10-20 a copy button beside ↻ copies the address whole, whatever is selected in it, and the copy is said
// in the address itself — the words rolled in over it, the button's ✓ — and then the address is back.
import { appendFileSync } from 'node:fs';
import { replyLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [two, plain] = ctx.fixture.chats;
  const out = {};

  // the bridge, before the page's script runs — inApp is read once, at load
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.evaluate(`location.reload()`);

  await ctx.waitFor(`window.__posts && document.querySelectorAll('.card').length > 0`, {
    what: 'the board again, with the bridge',
  });

  // The strip of the half the keys are in — each lists only its own half's tabs, so everything here reads the one
  // the board is acting on; `strips()` is both, left then right.
  const STRIP = `(window.peix.state().focusG ? '#ptabsB' : '#ptabs')`;

  const strips = () =>
    ctx
      .evaluate(
        `JSON.stringify(['#ptabs', '#ptabsB'].map(id => [...document.querySelectorAll(id + ' .ptab')].map(b => b.dataset.tab.split(':')[0])))`,
      )
      .then(JSON.parse);

  const tabsNow = () =>
    ctx
      .evaluate(
        `JSON.stringify([...document.querySelector(${STRIP}).querySelectorAll('.ptab')].map(b => ({ k: b.dataset.tab, on: b.classList.contains('on'), label: b.classList.contains('addr') ? '@' + b.querySelector('.purl').textContent : b.querySelector('.tnum') ? b.querySelector('.tnum').textContent + ' ' + b.querySelector('.h').textContent : [...b.childNodes].find(n => n.nodeType === 3)?.textContent })))`,
      )
      .then(JSON.parse); // the page in front: '@' and its address

  const lastPane = () =>
    ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === 'pane').pop() || null)`).then(JSON.parse);

  const onTab = () => ctx.evaluate(`document.querySelector(${STRIP}).hidden ? 'hidden' : window.peix.state().tab`);

  // whether each half shows its strip (2026-12-10: split, every half does, one tab or many)
  const shown = () =>
    ctx
      .evaluate(
        `JSON.stringify(['#ptabs', '#ptabsB'].map(id => { const e = document.querySelector(id); return !e.hidden && e.getBoundingClientRect().height > 0; }))`,
      )
      .then(JSON.parse);

  await ctx.openChat(two.id);
  await ctx.waitFor(`document.querySelectorAll('#prlist .prrow').length === 2`, { what: 'two PR rows' });
  ctx.assert.equal(await onTab(), 'hidden', 'no strip before a page or a zsh');
  // ⌥⌘G → the picker → ⏎: the first PR on a tab of its own — the chat's second, so the column splits and the page
  // opens in the right half, under its own strip, with the chat left where it was
  await ctx.key('KeyG');

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`(document.querySelector('#ptabsB .ptab.on')?.dataset.tab || '').startsWith('gh:')`, {
    what: 'the PR tab on in the right half',
  });

  out.one = {
    tabs: await tabsNow(),
    pane: await lastPane(),
    halves: await ctx.peix('state().halves'),
    focusG: await ctx.peix('state().focusG'),
  };

  ctx.assert.equal(out.one.focusG, 1, 'a new tab takes the keys into the right half');
  ctx.assert.equal(out.one.halves[0], 'chat', '…and the chat keeps the left one');

  ctx.assert.deepEqual(
    await ctx.peix('state().strips').then(stripKeys => stripKeys.map(keys => keys.map(key => key.split(':')[0]))),
    [['chat'], ['gh']],
    'each half holds its own tabs',
  );

  ctx.assert.deepEqual(await strips(), [['chat'], ['gh']], 'each half its strip, claude alone too');
  ctx.assert.deepEqual(await shown(), [true, true], 'both shown');
  ctx.assert.equal(out.one.tabs.length, 1);

  ctx.assert.match(out.one.tabs[0].label, /^@#\d+ [\w.-]+$/, 'in front, the page is its number and its repo');

  ctx.assert.equal(out.one.pane.show, out.one.tabs[0].k);
  ctx.assert.deepEqual(out.one.pane.keys, [out.one.tabs[0].k]);

  const strip = await ctx.evaluate(
    `(r => ({ left: Math.round(document.querySelector('#gbodyB').getBoundingClientRect().left), bottom: Math.round(r.bottom) }))(document.querySelector('#ptabsB').getBoundingClientRect())`,
  );

  ctx.assert.equal(out.one.pane.top, strip.bottom, "the pane starts under that half's strip");
  ctx.assert.equal(out.one.pane.left, strip.left, 'and at that half');

  ctx.assert.ok(
    await ctx.evaluate(
      `!!document.querySelector('#ptabsB .ptab.on.addr > .navs .nav[data-nav="back"]') && !!document.querySelector('#ptabsB .ptab.on.addr > .purl')`,
    ),
    '‹ › ↻ ↗ with a page on — inside its own tab, with the address',
  );

  // the address: the key's URL to begin with, then wherever the shell says the view went
  const purl = () =>
    ctx
      .evaluate(
        `JSON.stringify((el => el && { text: el.textContent, url: el.dataset.url, key: el.dataset.key })(document.querySelector(${STRIP}).querySelector('.purl')) || null)`,
      )
      .then(JSON.parse);

  const ghKey = out.one.tabs[0].k;
  const ghUrl = ghKey.slice(3);

  out.url = { first: await purl() };
  ctx.assert.equal(out.url.first.url, ghUrl, 'the address is the URL the tab was opened with');
  const [, repo, number] = /([\w-]+)\/pull\/(\d+)$/.exec(ghUrl);

  ctx.assert.equal(out.url.first.text, `#${number} ${repo}`, 'shown by its number, then its repo');
  const deep = `${ghUrl}/files`;

  await ctx.evaluate(`window.peixPaneUrl(${JSON.stringify(ghKey)}, ${JSON.stringify(deep)})`);
  out.url.moved = await purl();
  ctx.assert.equal(out.url.moved.url, deep, 'a navigation reported by the shell moves it');
  ctx.assert.equal(out.url.moved.text, `#${number} ${repo} · files`);

  await ctx.shot(
    'address',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: Math.max(0, r.top - 70), width: r.width, height: 110 }))(document.querySelector(${STRIP}).getBoundingClientRect())`,
    ),
  );

  // a click on it is a browser's address bar (2026-10-27; it copied before): a box with the whole address, scheme and
  // all, selected and with the keys — the board's view takes them from the page in the app ({type: 'focus'})
  const navs = () => ctx.evaluate(`window.__posts.filter(m => m.type === 'nav').length`);
  const navsBefore = await navs();

  const lastNav = () =>
    ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === 'nav').pop())`).then(JSON.parse);

  const box = `document.querySelector(${STRIP}).querySelector('.ptab.on.addr.editing > .pedit')`;

  const edit = async () => {
    await ctx.evaluate(`document.querySelector(${STRIP}).querySelector('.purl').click()`);
    await ctx.waitFor(`document.activeElement === ${box}`, { what: 'the address a box with the keys' });
  };

  await edit();

  out.url.edit = await ctx
    .evaluate(
      `(b => JSON.stringify({ value: b.value, sel: [b.selectionStart, b.selectionEnd], focus: window.__posts.at(-1) }))(${box})`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.url.edit,
    { value: deep, sel: [0, deep.length], focus: { type: 'focus' } },
    `the whole address, selected: ${JSON.stringify(out.url.edit)}`,
  );

  await ctx.shot(
    'address-edit',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top - 8, width: r.width, height: r.height + 16, scale: 2 }))(document.querySelector(${STRIP}).querySelector('.ptab.on.addr').getBoundingClientRect())`,
    ),
  );

  // what is typed outlives a redraw of the strip — the chat moving on draws it again (its markup forgotten here)
  await ctx.evaluate(
    `(b => { b.value = 'example.com/one'; b.dispatchEvent(new InputEvent('input', { bubbles: true })); b.setSelectionRange(3, 3); window.__box = b; document.querySelector(${STRIP})._drawn = null; })(${box})`,
  );

  appendFileSync(
    two.file,
    replyLines({ id: two.id, cwd: two.cwd, text: 'the strip drawn again' })
      .map(line => `${JSON.stringify(line)}\n`)
      .join(''),
  );

  await ctx.waitFor(`/the strip drawn again/.test(document.querySelector('#log').textContent)`, {
    what: 'the chat moved on',
  });

  out.url.kept = await ctx
    .evaluate(
      `(b => JSON.stringify({ redrawn: b !== window.__box, value: b.value, sel: [b.selectionStart, b.selectionEnd], focus: document.activeElement === b }))(${box})`,
    )
    .then(JSON.parse);

  ctx.assert.deepEqual(
    out.url.kept,
    { redrawn: true, value: 'example.com/one', sel: [3, 3], focus: true },
    `typed, kept through a redraw: ${JSON.stringify(out.url.kept)}`,
  );

  ctx.assert.equal(await navs(), navsBefore, 'nothing asked of the page while typing');

  // esc puts the address back and gives the page the keys
  await ctx.evaluate(
    `${box}.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`,
  );

  out.url.esc = { nav: await lastNav(), back: await purl(), box: await ctx.evaluate(`!!${box}`) };

  ctx.assert.deepEqual(
    out.url.esc,
    { nav: { type: 'nav', what: 'keys', key: ghKey }, back: out.url.moved, box: false },
    `esc: the address as it was, the keys the page's: ${JSON.stringify(out.url.esc)}`,
  );

  // ⏎ goes where it says, in that same view: a bare host over https, words a search
  for (const [typed, url] of [
    ['example.com/one', 'https://example.com/one'],
    ['https://github.com/acme/app/pull/9', 'https://github.com/acme/app/pull/9'],
    ['flaky tests', 'https://www.google.com/search?q=flaky%20tests'],
  ]) {
    await edit();

    await ctx.evaluate(
      `(b => { b.value = ${JSON.stringify(typed)}; b.dispatchEvent(new InputEvent('input', { bubbles: true })); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); })(${box})`,
    );

    ctx.assert.deepEqual(await lastNav(), { type: 'nav', what: 'go', key: ghKey, url }, `⏎ on ${typed}`);
    ctx.assert.equal(await ctx.evaluate(`!!${box}`), false, '…and the address is back');
  }

  // the address left by a click elsewhere is put back, asking nothing
  await edit();
  const navsAway = await navs();

  await ctx.evaluate(`${box}.blur()`);

  await ctx.waitFor(`!${box} && !!document.querySelector(${STRIP}).querySelector('.purl')`, {
    what: 'the address back once the box lost the keys',
  });

  ctx.assert.equal(await navs(), navsAway, 'a blur goes nowhere');
  ctx.assert.equal((await purl()).url, deep, 'the address as the page has it');

  ctx.assert.ok(
    await ctx.evaluate(`/click to change it$/.test(document.querySelector(${STRIP}).querySelector('.purl').title)`),
    'its tooltip says so',
  );

  // the copy button beside ↻ copies it (2026-10-20), whole, and asks no nav of the shell (headless Chrome resolves
  // writeText into no clipboard at all — readText always comes back empty — so what is handed to it is what is checked)
  await ctx.evaluate(
    `window.__clip = []; navigator.clipboard.writeText = t => { window.__clip.push(t); return Promise.resolve(); }`,
  );

  const navsCopy = await navs();

  await ctx.evaluate(`document.querySelector(${STRIP}).querySelector('.ptab.on.addr > .navs .pcopy').click()`);
  await ctx.settle();

  const copyLook = () =>
    ctx
      .evaluate(
        `(t => JSON.stringify({ copied: t.classList.contains('copied'), said: getComputedStyle(t.querySelector('.psaid')).opacity, url: getComputedStyle(t.querySelector('.purl')).opacity, tick: getComputedStyle(t.querySelector('.pcopy > .ok')).opacity, sheets: getComputedStyle(t.querySelector('.pcopy > .cp')).opacity }))(document.querySelector(${STRIP}).querySelector('.ptab.on.addr'))`,
      )
      .then(JSON.parse);

  out.url.said = await ctx.evaluate(
    `document.querySelector(${STRIP}).querySelector('.ptab.on.addr.copied > .psaid[role="status"]')?.textContent || null`,
  );

  ctx.assert.equal(
    out.url.said,
    'Address copied',
    "the address says so, in itself — not a note under the strip, under the pane's page in the app",
  );

  out.url.button = { clip: await ctx.evaluate(`window.__clip`), look: await copyLook() };
  ctx.assert.deepEqual(out.url.button.clip, [deep], 'the copy button: the whole address, scheme and all');

  ctx.assert.deepEqual(
    out.url.button.look,
    { copied: true, said: '1', url: '0', tick: '1', sheets: '0' },
    'the words over the address, the button a ✓',
  );

  await ctx.shot(
    'copied',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top - 8, width: r.width, height: r.height + 16, scale: 2 }))(document.querySelector(${STRIP}).querySelector('.ptab.on.addr').getBoundingClientRect())`,
    ),
  );

  ctx.assert.equal(await navs(), navsCopy, 'it moves no page');

  await ctx.waitFor(`!document.querySelector(${STRIP}).querySelector('.ptab.addr.copied')`, {
    what: 'the address back',
  });

  await ctx.settle();

  ctx.assert.deepEqual(
    await copyLook(),
    { copied: false, said: '0', url: '1', tick: '0', sheets: '1' },
    '…and then the address again, the sheets on the button',
  );

  await ctx.evaluate(`getSelection().removeAllRanges(); document.querySelectorAll('.note').forEach(n => n.remove())`);
  await ctx.evaluate(`document.querySelector(${STRIP}).querySelector('.nav[data-nav="reload"]').click()`);

  ctx.assert.deepEqual(
    await ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === 'nav').pop())`).then(JSON.parse),
    { type: 'nav', what: 'reload' },
  );

  // ⌥⌘G again from the chat: the picker (always, with several — from a page it fills the column with the page's half,
  // half-zoom.mjs); the other row → a second tab, on
  await ctx.cmd('Digit1');
  // …the keys on claude, beside a page, are the board's (2026-10-14): the shell is told no page has them — the first
  // page stood in for them, so the shell gave it the keys on its next change, and the walk back to it, the same message,
  // was never posted. A dialog closed over them leaves them there.
  const paneFocus = () => lastPane().then(message => message.focus);

  ctx.assert.equal(await paneFocus(), null, '⌘1 onto claude: no page has the keys');
  await ctx.key('ArrowRight');
  await ctx.waitFor(`window.peix.state().tab === ${JSON.stringify(ghKey)}`, { what: '⌥⌘→: the page' });
  ctx.assert.equal(await paneFocus(), ghKey, '⌥⌘→ onto the page gives it the keys');
  await ctx.key('ArrowLeft');
  await ctx.waitFor(`window.peix.state().tab === 'chat'`, { what: '⌥⌘←: claude' });
  ctx.assert.equal(await paneFocus(), null, '⌥⌘← takes them back');
  await ctx.key('ArrowRight');
  await ctx.waitFor(`window.peix.state().tab === ${JSON.stringify(ghKey)}`, { what: '⌥⌘→: the page again' });
  ctx.assert.equal(await paneFocus(), ghKey, '…and ⌥⌘→ again is posted again');
  await ctx.cmd('Digit1');
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings up' });
  ctx.assert.deepEqual((await lastPane()).panes, [], 'the pane down under the dialog');
  await ctx.evaluate(`document.querySelector('#settings').close()`);

  await ctx.waitFor(`window.__posts.filter(m => m.type === 'pane').pop().panes.length === 1`, {
    what: 'the settings closed, the pane posted up again',
  });

  ctx.assert.deepEqual(
    await lastPane().then(message => [message.panes.length, message.focus]),
    [1, null],
    "the page back up, the keys still the board's",
  );

  await ctx.key('KeyG');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the picker again' });
  await ctx.evaluate(`document.querySelector('#picklist .pkrow.pr:not(:has(.cur))').click()`);

  await ctx.waitFor(`document.querySelectorAll('#ptabsB .ptab[data-tab^="gh:"]').length === 2`, {
    what: 'two PR tabs, both in the right half',
  });

  out.two = { tabs: await tabsNow(), pane: await lastPane() };
  ctx.assert.equal(out.two.tabs[1].on, true);
  ctx.assert.equal(out.two.pane.show, out.two.tabs[1].k);
  ctx.assert.equal(out.two.pane.keys.length, 2);
  // Esc pressed on the board itself with the pane up (2026-10-14): the shell lets it through — it swallowed it, and claude's
  // drawer beside a page never heard its Esc — so the page does what the shell's would: a terminal or a box keeps it,
  // anywhere else the chat tab comes back
  await ctx.evaluate(`window.peixPane(true, 600)`);

  const escAt = sel =>
    ctx.evaluate(
      `document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })) ? 'left' : 'taken'`,
    );

  const page2 = await ctx.peix('state().tab');

  ctx.assert.equal(await escAt('#termBody'), 'left', "a terminal keeps its Esc — claude's interrupt");
  await ctx.evaluate(`document.body.insertAdjacentHTML('beforeend', '<input id="boxprobe" value="x">')`);
  ctx.assert.equal(await escAt('#boxprobe'), 'left', 'a box keeps its own Esc');
  await ctx.evaluate(`document.querySelector('#boxprobe').remove()`);

  ctx.assert.equal(await ctx.peix('state().tab'), page2, '…and neither brought the chat back');
  ctx.assert.equal(await escAt('body'), 'taken', "anywhere else on the board, Esc is the pane's");

  ctx.assert.deepEqual(
    [await ctx.peix('state().tab'), await ctx.peix('state().focusG')],
    ['chat', 0],
    'the chat tab back, the keys on it',
  );

  await ctx.evaluate(`window.peixPane(false, 0); window.peixPaneFocus(${JSON.stringify(page2)})`);
  ctx.assert.equal(await ctx.peix('state().tab'), page2, 'a click on the page takes the keys back to it');
  // Esc, as the shell forwards it: back to the chat — which is in the left half, so the keys go there (2026-09-25:
  // claude keeps the first half) and the page in the right half stays up, which is what two halves are for
  await ctx.evaluate(`window.peixKey('Escape')`);

  out.esc = {
    on: await onTab(),
    pane: await lastPane(),
    halves: await ctx.peix('state().halves'),
    focusG: await ctx.peix('state().focusG'),
  };

  ctx.assert.equal(out.esc.on, 'chat');
  ctx.assert.equal(out.esc.focusG, 0, "the keys went to the chat's half");
  ctx.assert.equal(out.esc.halves[0], 'chat', 'the chat did not move');
  ctx.assert.equal(out.esc.pane.keys.length, 2, 'both pages kept');
  ctx.assert.equal(out.esc.pane.panes.length, 1, "and one of them is still up — the other half's");

  ctx.assert.ok(
    await ctx.evaluate(`!document.querySelector('#ptabs .navs .nav[data-nav]')`),
    'no ‹ › ↻ ↗ on the chat tab',
  );

  // ⌥⌘E with the keys on the chat: the editor's tab (its route stubbed to a URL the board would serve) opens in the
  // right half all the same — a new tab never takes the chat's place
  await ctx.evaluate(
    `window.__realFetch = window.fetch; window.fetch = (u, o) => String(u).endsWith('/api/vscode-web') ? Promise.resolve({ ok: true, status: 200, json: async () => ({ url: 'http://127.0.0.1:1/' }) }) : window.__realFetch(u, o)`,
  );

  await ctx.key('KeyE');

  await ctx.waitFor(`(document.querySelector('#ptabsB .ptab.on')?.dataset.tab || '').startsWith('ide:')`, {
    what: 'the editor tab on',
  });

  ctx.assert.equal((await ctx.peix('state().halves'))[0], 'chat', 'claude kept the left half');
  out.ide = { tabs: await tabsNow(), pane: await lastPane() };
  ctx.assert.equal(out.ide.tabs.length, 3);

  ctx.assert.match(
    out.ide.tabs[2].label,
    /^@VS Code · \S+$/,
    'the editor in front: VS Code and its folder, not its address (2026-10-12)',
  );

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#ptabsB .ptab.on.addr .purl').title`),
    /^http:\/\/127\.0\.0\.1:1\/\?folder=/,
    '…the address in its tooltip',
  );

  ctx.assert.match(out.ide.pane.show, /^ide:http:\/\/127\.0\.0\.1:1\/\?folder=/);
  // ⌥⌘T: a zsh — five tabs, the zsh second; the pane goes under it
  await ctx.key('KeyT');

  await ctx.waitFor(`document.querySelector('#ptabsB .ptab.on')?.dataset.tab.startsWith('shell:')`, {
    what: 'the zsh tab on',
    timeout: 20_000,
  });

  out.five = await strips();

  ctx.assert.deepEqual(
    out.five,
    [['chat'], ['shell', 'gh', 'gh', 'ide']],
    'five tabs: claude on the left, alone on its strip, the rest on the right',
  );

  out.zsh = await lastPane();
  ctx.assert.deepEqual(out.zsh.panes, [], "the zsh took the right half from the editor; the left half is claude's");
  ctx.assert.equal(out.zsh.focus, null, 'so no page is up for the shell to focus');

  await ctx.shot(
    'tabs',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: Math.max(0, r.top - 70), width: r.width, height: 110 }))(document.querySelector('#ptabsB').getBoundingClientRect())`,
    ),
  );

  // a click on a PR's tab brings it back — and no strip under the header since 2026-09-24; × on it forgets the page
  const firstGh = out.two.tabs[0].k;

  await ctx.evaluate(`document.querySelector('#ptabsB .ptab[data-tab=${JSON.stringify(firstGh)}]').click()`);

  await ctx.waitFor(`document.querySelector('#ptabsB .ptab.on')?.dataset.tab === ${JSON.stringify(firstGh)}`, {
    what: 'the first PR tab on again',
  });

  ctx.assert.equal((await lastPane()).show, firstGh);
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#prbar')`), false, 'no strip under the header');

  // the highlight slid there from the zsh's tab (2026-10-11)
  ctx.assert.ok(
    await ctx.evaluate(`window.peix.motion().some(m => m.kind === 'tabslide' && m.id === ${JSON.stringify(firstGh)})`),
    'the highlight slides to the tab clicked',
  );

  ctx.assert.equal(`gh:${await ctx.peix('state().pr')}`, firstGh, 'the board knows which PR is in front');
  out.url.back = await purl();
  ctx.assert.equal(out.url.back.url, deep, 'the address it was left on comes back with the tab');

  // × closes it — pressed as a hand does (2026-10-12): at the ×'s near edge, held while a dip would land, let go where it
  // went down. The address is a field and does not dip: 97 % of it carried the × out from under the pointer, and the
  // release was a click on the tab, which stayed.
  const xAt = await ctx.evaluate(
    `(r => ({ x: Math.round(r.left + 3), y: Math.round(r.top + r.height / 2) }))(document.querySelector('#ptabsB .ptab[data-tab=${JSON.stringify(firstGh)}] .x').getBoundingClientRect())`,
  );

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: xAt.x, y: xAt.y });

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: xAt.x,
    y: xAt.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });

  await ctx.sleep(150);

  out.pressed = await ctx.evaluate(
    `(e => { e.getAnimations().forEach(a => { try { a.finish(); } catch { /* an endless one cannot finish: left where it stands */ } }); return getComputedStyle(e).scale; })(document.querySelector('#ptabsB .ptab.addr'))`,
  );

  await ctx.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: xAt.x,
    y: xAt.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });

  await ctx.waitFor(`!document.querySelector('#ptabsB .ptab[data-tab=${JSON.stringify(firstGh)}]')`, {
    what: "the page's tab closed by its ×",
    timeout: 3000,
  });

  ctx.assert.equal(out.pressed, 'none', 'the address held down does not dip');
  out.closed = { tabs: await tabsNow(), pane: await lastPane() };

  ctx.assert.ok(
    await ctx.evaluate(`window.peix.motion().some(m => m.kind === 'tabfold' && m.id === ${JSON.stringify(firstGh)})`),
    'the closed tab folds where it stood (2026-10-11)',
  );

  ctx.assert.equal(out.closed.tabs.length, 3);

  ctx.assert.equal(
    out.closed.tabs.find(tab => tab.on)?.k,
    out.two.tabs[1].k,
    'the tab beside it comes forward, as in a browser — the other PR, to its right (2026-10-13)',
  );

  ctx.assert.equal(out.closed.pane.show, out.two.tabs[1].k);
  ctx.assert.equal(out.closed.pane.keys.length, 2);
  // the tab a chat is on comes back with it: the other PR's, left on, survives a trip to the plain chat
  const other = out.two.tabs[1].k;

  await ctx.evaluate(`document.querySelector('#ptabsB .ptab[data-tab=${JSON.stringify(other)}]').click()`);

  await ctx.waitFor(`document.querySelector('#ptabsB .ptab.on')?.dataset.tab === ${JSON.stringify(other)}`, {
    what: 'the other PR tab on',
  });

  await ctx.openChat(plain.id);
  out.plain = { on: await onTab(), pane: await lastPane() };
  ctx.assert.equal(out.plain.on, 'hidden');
  ctx.assert.equal(out.plain.pane.show, null);
  await ctx.openChat(two.id);

  await ctx.waitFor(`document.querySelector('#ptabsB .ptab.on')?.dataset.tab === ${JSON.stringify(other)}`, {
    what: 'its tab back',
  });

  out.back = await lastPane();
  ctx.assert.equal(out.back.show, other);
  // the zsh, ended: its tab goes
  const shellId = (await ctx.peix('session()')).shell.id;

  await ctx.server.api(`/api/terminals/${shellId}`, { method: 'DELETE' });

  await ctx.waitFor(`!document.querySelector('.ptab[data-tab^="shell:"]')`, {
    what: 'the zsh tab gone',
    timeout: 10_000,
  });

  out.end = await tabsNow();
  // A page in each half (2026-09-22), and the shell is told where each one goes — two rects side by side under
  // their own strips, and which of them has the keys. The board sends `show` too, for a shell built before the
  // split existed. Every page opens on the right, so the PR gets to the left by being dragged there (2026-09-25).
  await ctx.cmd('Digit2');

  await ctx.waitFor(`window.peix.state().split === true && window.peix.state().focusG === 1`, {
    what: 'the keys in the right half',
  });

  await ctx.evaluate(`document.querySelector('#ptabsB .ptab[data-tab^="ide:"]').click()`);
  await ctx.waitFor(`window.peix.state().halves[1].startsWith('ide:')`, { what: 'the editor in the right half' });

  const litA = await ctx.drag(`#ptabsB .ptab[data-tab=${JSON.stringify(other)}]`, '#gbody', () =>
    ctx.evaluate(`[...document.querySelectorAll('.grp.drop')].map(g => g.id).join()`),
  );

  ctx.assert.equal(litA, 'grp', 'the half under the pointer lit up while the tab was on its way');

  await ctx.waitFor(`window.peix.state().halves[0] === ${JSON.stringify(other)}`, {
    what: 'the PR dragged into the left half',
  });

  ctx.assert.deepEqual(
    await strips(),
    [['chat', 'gh'], ['ide']],
    "the PR is the left strip's now, and the editor alone on the right's",
  );

  ctx.assert.deepEqual(await shown(), [true, true], 'the editor alone keeps its strip');

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('.ptab.ghost, .grp.drop, body.tabdrag')`),
    false,
    'nothing of the drag is left behind',
  );

  const both = await lastPane();

  ctx.assert.equal(both.panes.length, 2, 'a page placed in each half');

  ctx.assert.ok(
    both.panes[0].key.startsWith('gh:') && both.panes[1].key.startsWith('ide:'),
    'the PR on the left, the editor on the right',
  );

  ctx.assert.equal(both.focus, both.panes[0].key, 'the keys went with the page that was dropped');
  ctx.assert.equal(both.show, both.focus, 'and an older shell is told that one');
  ctx.assert.ok(both.panes[0].left + both.panes[0].width <= both.panes[1].left, 'side by side, not overlapping');

  ctx.assert.ok(
    both.panes.every(pane => pane.width > 50 && pane.height > 50),
    'both have room',
  );

  const rule = await ctx.evaluate(`Math.round(document.querySelector('#ptabsB').getBoundingClientRect().bottom)`);

  ctx.assert.equal(both.panes[1].top, rule, "the editor starts under its half's rule — the strip's room is the page's");

  ctx.assert.ok(
    Math.abs(both.panes[1].top - both.panes[0].top) <= 1,
    'level with the PR beside it, both under a strip',
  );

  out.split = both;
  await ctx.shot('split');

  // a click on a page, as the shell reports it: the keys go to that page's half, and the shell is told to focus it
  const ideK = both.panes[1].key;
  const ghK = both.panes[0].key;

  await ctx.evaluate(`window.peixPaneFocus(${JSON.stringify(ideK)})`);
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'a click on the editor put the keys in the right half');
  ctx.assert.equal((await lastPane()).focus, ideK, 'and the shell is told to focus the editor');
  await ctx.evaluate(`window.peixPaneFocus('gh:https://nowhere.example/')`);
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'a page not on show moves nothing');
  await ctx.evaluate(`window.peixPaneFocus(${JSON.stringify(ghK)})`);
  ctx.assert.equal(await ctx.peix('state().focusG'), 0, 'and one on the PR, back to the left');

  // a new window the editor asks for (2026-10-21; VS Code Web's links out, as the shell hands them on): a page tab beside
  // the editor, in front, under the half's strip — never the editor's own view, whose tab has none
  const away = 'https://github.com/acme/widgets/pulls';

  ctx.assert.equal(
    await ctx.evaluate(`window.peixPaneOpen(${JSON.stringify(ideK)}, ${JSON.stringify(away)})`),
    true,
    "the board takes the editor's new window",
  );

  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(`gh:${away}`)}`, {
    what: 'the page on a tab beside the editor',
  });

  ctx.assert.deepEqual(
    await strips(),
    [
      ['chat', 'gh'],
      ['gh', 'ide'],
    ],
    "the page in the editor's half, on a tab of its own",
  );

  ctx.assert.deepEqual(await shown(), [true, true], "…its strip with the page's address");
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, "the keys on the new tab, as a browser's");

  const opened = await lastPane();
  const under = await ctx.evaluate(`Math.round(document.querySelector('#ptabsB').getBoundingClientRect().bottom)`);

  ctx.assert.equal(opened.panes.find(pane => pane.key === `gh:${away}`)?.top, under, 'the page placed under the strip');

  ctx.assert.equal(
    await ctx.evaluate(`window.peixPaneOpen('gh:https://nowhere.example/', ${JSON.stringify(away)})`),
    false,
    "a view not the open chat's: the shell loads it where it is",
  );

  ctx.assert.equal(
    await ctx.evaluate(`window.peixPaneOpen(${JSON.stringify(ideK)}, 'file:///etc/hosts')`),
    false,
    "nor a page that is not the web's",
  );

  await ctx.evaluate(`document.querySelector('#ptabsB .ptab.on .x').click()`);

  await ctx.waitFor(`window.peix.state().halves[1] === ${JSON.stringify(ideK)}`, {
    what: 'the page closed, the editor in front again',
  });

  ctx.assert.deepEqual(await shown(), [true, true], 'the editor alone again, its strip kept');

  // the chat dragged onto the right half: the transcript goes with its tab, and the PR alone on the left keeps its
  // strip — its address is worth the room
  await ctx.drag('#ptabs .ptab[data-tab="chat"]', '#gbodyB');

  await ctx.waitFor(
    `JSON.stringify(window.peix.state().halves) === ${JSON.stringify(JSON.stringify([other, 'chat']))}`,
    { what: 'the chat dragged into the right half' },
  );

  ctx.assert.deepEqual(
    await strips(),
    [['gh'], ['chat', 'ide']],
    "each strip lists what was dragged into it, in the chat's order",
  );

  ctx.assert.deepEqual(await shown(), [true, true], 'a page alone keeps its strip');
  ctx.assert.ok(await ctx.evaluate(`!!document.querySelector('#ptabs .purl')`), '…with the address in it');
  ctx.assert.equal(await ctx.peix('state().focusG'), 1, 'the keys followed the drop into the right half');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#log').parentElement.id`),
    'gbodyB',
    'the transcript moved with the chat tab',
  );

  // ⌥⌘W on the chat's own tab closes nothing; on the PR it lets the page go — its half empties, the split the board
  // made folds, and the keys come back to the chat
  await ctx.key('KeyW');

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('.note')?.textContent || ''`),
    /chat’s tab stays/,
    '⌥⌘W on the chat: a note',
  );

  await ctx.evaluate(`document.querySelectorAll('.note').forEach(n => n.remove())`);
  await ctx.evaluate(`window.peixPaneFocus(${JSON.stringify(ghK)})`);
  await ctx.key('KeyW');

  await ctx.waitFor(`window.peix.state().split === false`, {
    what: "the PR closed by ⌥⌘W, and the board's split with it",
  });

  ctx.assert.equal(await ctx.peix('state().tab'), 'chat', 'the keys are on the chat');

  ctx.assert.ok(
    !((await ctx.peix(`state().paneGh[${JSON.stringify(two.id)}]`)) || []).includes(ghK.slice(3)),
    'the page is forgotten',
  );

  ctx.assert.deepEqual(await strips(), [['chat', 'ide'], []], 'one strip: the chat and the editor');

  // ··· closes the editor, as its tab's × would
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);

  ctx.assert.ok(
    await ctx.evaluate(`!!document.querySelector('#hmenu #ideCloseBtn')`),
    '··· has a row to close VS Code Web',
  );

  await ctx.evaluate(`document.querySelector('#ideCloseBtn').click()`);
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#hmenu').open`), false, 'the menu went');
  ctx.assert.deepEqual(await ctx.peix('state().tabs'), ['chat'], 'the chat alone');
  ctx.assert.equal(await onTab(), 'hidden', 'and no strip at all');
  ctx.assert.deepEqual((await lastPane()).keys, [], 'the shell holds no page for the chat');
  await ctx.evaluate(`document.querySelector('#moreBtn').click()`);

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('#hmenu #ideCloseBtn')`),
    false,
    'and ··· has nothing of it left',
  );

  await ctx.evaluate(`document.querySelector('#hmenu').close()`);
  return out;
}
