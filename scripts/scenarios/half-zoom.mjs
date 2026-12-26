// A chat's own key pressed again from the tab it brings up fills the column with that half, and once more brings the two
// back (2026-10-13): a ⌘0 that undoes itself. ⌥⌘C on claude, ⌥⌘T on a zsh, ⌥⌘G on a page, ⌥⌘E on the editor, ⌥⌘D on
// the changes — each pressed here; ⌥⌘G on one of two PRs is their picker first, the other selected, and the column once
// more (2026-10-16). It stays so over a look at another chat. The other half is kept behind, untouched — its terminal is
// not resized, its page not shown — and going to one of its tabs brings both back. With one half the key does what it
// always did. ⌥⌘R reloads the board, which was ⌘R's (⌘R is the pane's page's now, in the app). The app's bridge is faked,
// as in pane-tabs.mjs, so pages are tabs.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const [chat, plain] = ctx.fixture.chats; // the one with two PRs
  const out = {};

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__errs = []; addEventListener('error', e => window.__errs.push(e.message)); window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await ctx.openChat(chat.id);

  const st = () =>
    ctx
      .evaluate(
        `JSON.stringify({ zoomed: window.peix.state().zoomed, focusG: window.peix.state().focusG, tab: window.peix.state().tab, split: window.peix.state().split, a: !document.querySelector('#grp').hidden, b: !document.querySelector('#grpB').hidden, bar: !document.querySelector('#gsplit').hidden })`,
      )
      .then(JSON.parse);

  const width = id =>
    ctx.evaluate(`Math.round(document.querySelector(${JSON.stringify(id)}).getBoundingClientRect().width)`);

  const cols = async () =>
    Object.fromEntries(
      (await ctx.server.terminals())
        .filter(term => term.exited === null)
        .map(term => [term.shell ? 'zsh' : 'claude', term.cols]),
    );

  const lastPane = () =>
    ctx.evaluate(`JSON.stringify(window.__posts.filter(m => m.type === 'pane').pop() || null)`).then(JSON.parse);

  // claude in its drawer, a zsh beside it, the keys in the zsh
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.cmd('KeyT');

  await ctx.waitFor(
    `/^shell:/.test(window.peix.state().tab) && window.peix.term(1).ws === 1 && window.peix.term(0).ws === 1`,
    { what: 'a zsh beside claude, both attached' },
  );

  await ctx.settle();
  await ctx.sleep(400);
  const groups = await width('#groups');

  out.two = { st: await st(), cols: await cols(), zsh: await width('#grpB') };

  ctx.assert.deepEqual(out.two.st, {
    zoomed: null,
    focusG: 1,
    tab: out.two.st.tab,
    split: true,
    a: true,
    b: true,
    bar: true,
  });

  // ⌥⌘T again, the keys on the zsh: its half fills the column; claude's is behind it, its PTY the size it was
  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.state().zoomed === 1`, { what: "the zsh's half filling the column" });
  await ctx.settle();
  await ctx.sleep(600);
  out.zsh = { st: await st(), cols: await cols(), w: await width('#grpB') };

  ctx.assert.deepEqual(
    { ...out.zsh.st, tab: null },
    { zoomed: 1, focusG: 1, tab: null, split: true, a: false, b: true, bar: false },
    'the left half behind, no divider',
  );

  ctx.assert.ok(out.zsh.w >= groups - 20, `the zsh's half is the column (${out.zsh.w} of ${groups})`);

  ctx.assert.ok(
    out.zsh.cols.zsh > out.two.cols.zsh,
    `the zsh grew (${out.two.cols.zsh} → ${out.zsh.cols.zsh} columns)`,
  );

  ctx.assert.equal(out.zsh.cols.claude, out.two.cols.claude, "claude's PTY kept its size behind it");

  ctx.assert.equal(
    await ctx.evaluate(`document.activeElement?.closest('#termBodyB') ? 'zsh' : document.activeElement?.tagName`),
    'zsh',
    'the keys still in the zsh',
  );

  // its strip says so, and is the way back (2026-12-14): how many, and Show all
  out.chip = await ctx.evaluate(`document.querySelector('#ptabsB .pfill.on')?.textContent || null`);
  ctx.assert.equal(out.chip, '1 of 2 · Show all⇧⌘⏎', 'filled: its strip says it, with the way back');
  await ctx.shot('zsh-zoomed');

  // a look at a chat of one pane, whose keys can only be in its first, and back: still filled, the keys in the zsh
  await ctx.openChat(plain.id);
  await ctx.waitFor(`!window.peix.state().split`, { what: 'a chat of one pane' });
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.activeElement?.closest('#termBodyB')`, { what: 'the keys in the zsh again' });
  ctx.assert.deepEqual({ ...(await st()), tab: null }, { ...out.zsh.st, tab: null }, 'its pane still fills the column');
  await ctx.settle();
  // …and again: the two halves back, as they were
  await ctx.key('KeyT');

  await ctx.waitFor(`window.peix.state().zoomed === null && !document.querySelector('#grp').hidden`, {
    what: 'both halves back',
  });

  await ctx.settle();
  await ctx.sleep(600);
  ctx.assert.equal((await cols()).zsh, out.two.cols.zsh, "the zsh its half's size again");

  // the same by pointer (2026-12-14): a strip's fill button, then its Show all
  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('.ptabs .pfill:not(.on)').length`),
    2,
    'a fill button on each strip',
  );

  await ctx.evaluate(`document.querySelector('#ptabs .pfill').click()`);

  await ctx.waitFor(`window.peix.state().zoomed === 0 && document.querySelector('#grpB').hidden`, {
    what: 'claude’s pane fills it',
  });

  ctx.assert.equal(await ctx.peix('state().focusG'), 0, 'the keys in the pane that fills it');
  await ctx.evaluate(`document.querySelector('#ptabs .pfill.on').click()`);

  await ctx.waitFor(`window.peix.state().zoomed === null && !document.querySelector('#grpB').hidden`, {
    what: 'Show all',
  });

  await ctx.settle();
  await ctx.sleep(600);
  ctx.assert.equal((await cols()).zsh, out.two.cols.zsh, 'and the zsh its size again');
  await ctx.cmd('Digit2'); // the keys back on the zsh

  // ⌥⌘C goes to claude without filling anything; again, its half fills the column; ⌥⌘T from there — a tab of the half
  // behind — brings both back, the keys on the zsh
  await ctx.key('KeyC');

  await ctx.waitFor(`window.peix.state().focusG === 0 && window.peix.state().tab === 'chat'`, {
    what: 'the keys on claude',
  });

  ctx.assert.equal((await st()).zoomed, null, 'the first press only goes there');
  await ctx.key('KeyC');
  await ctx.waitFor(`window.peix.state().zoomed === 0`, { what: "claude's half filling the column" });
  ctx.assert.deepEqual(await st().then(state => [state.a, state.b, state.bar]), [true, false, false]);
  await ctx.key('KeyT');

  await ctx.waitFor(
    `window.peix.state().zoomed === null && window.peix.state().focusG === 1 && /^shell:/.test(window.peix.state().tab)`,
    { what: 'the zsh, both halves back' },
  );

  ctx.assert.deepEqual(await st().then(state => [state.a, state.b, state.bar]), [true, true, true]);
  // ⌘1 from a half filling the column is the same: the other half's keys bring both back
  await ctx.key('KeyT');
  await ctx.waitFor(`window.peix.state().zoomed === 1`, { what: 'zoomed again' });
  await ctx.cmd('Digit1');

  await ctx.waitFor(`window.peix.state().zoomed === null && window.peix.state().focusG === 0`, {
    what: '⌘1: both back, the keys left',
  });

  // a page: ⌥⌘G opens the PR beside the zsh; the chat has two, so again (2026-10-16) is their picker, the other one
  // selected and the one in front marked, its hint naming the column; once more, the page's half fills the column — and
  // the shell is told to lay it over the whole column; claude's half filling it instead, no page shows at all
  const enter = () =>
    ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

  const picked = () =>
    ctx
      .evaluate(
        `JSON.stringify({ open: document.querySelector('#pick').open, sel: document.querySelector('#picklist .pkrow.sel')?.title, cur: document.querySelector('#picklist .pkrow:has(.cur)')?.title, hint: document.querySelector('#pickq').placeholder })`,
      )
      .then(JSON.parse);

  const urls = await ctx.peix(`session(${JSON.stringify(chat.id)}).prs.map(p => p.url)`);

  await ctx.key('KeyG');
  await enter();
  await ctx.waitFor(`(window.peix.state().tab || '').startsWith('gh:')`, { what: 'the PR on a tab' });
  const pr = await ctx.peix('state().tab');

  out.pageTwo = await lastPane();
  await ctx.key('KeyG');
  await ctx.waitFor(`!!document.querySelector('#pick').open`, { what: "the PRs' picker, from one of them" });
  out.again = await picked();

  ctx.assert.deepEqual(
    [out.again.cur, out.again.sel],
    [pr.slice(3), urls.find(url => url !== pr.slice(3))],
    `the one in front current, the other selected — ${JSON.stringify(out.again)}`,
  );

  ctx.assert.match(out.again.hint, /⌥⌘G fills the column/);
  ctx.assert.equal((await st()).zoomed, null, 'nothing filled yet');
  await ctx.shot('pr-picker-again');
  await ctx.key('KeyG');
  await ctx.waitFor(`window.peix.state().zoomed === 1`, { what: "the page's half filling the column" });
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('#pick').open`), false, 'the picker gone');
  out.pageZoom = await lastPane();
  ctx.assert.equal(out.pageZoom.panes.length, 1);
  ctx.assert.equal(out.pageZoom.focus, pr, 'the page keeps the keys');

  ctx.assert.ok(
    out.pageZoom.panes[0].width > out.pageTwo.panes[0].width + 100,
    `laid over the whole column (${out.pageTwo.panes[0].width} → ${out.pageZoom.panes[0].width})`,
  );

  await ctx.key('KeyG');
  await ctx.waitFor(`!!document.querySelector('#pick').open`, { what: 'the picker over the column' });
  ctx.assert.match((await picked()).hint, /⌥⌘G gives the column back/);
  await ctx.key('KeyG');
  await ctx.waitFor(`window.peix.state().zoomed === null && !document.querySelector('#pick').open`, { what: 'back' });
  // ⌥⌘G ⏎ walks the PRs: the other one on a tab of its own, then from it the first again, its tab as it was
  await ctx.key('KeyG');
  await enter();

  await ctx.waitFor(`window.peix.state().tab === ${JSON.stringify(`gh:${urls.find(url => url !== pr.slice(3))}`)}`, {
    what: 'the other PR on its tab',
  });

  await ctx.key('KeyG');
  await ctx.waitFor(`!!document.querySelector('#pick').open`, { what: 'the picker from the other PR' });
  ctx.assert.equal((await picked()).sel, pr.slice(3), 'the first one selected: the walk comes round');
  await enter();
  await ctx.waitFor(`window.peix.state().tab === ${JSON.stringify(pr)}`, { what: "the first PR's tab again" });
  ctx.assert.equal((await ctx.peix(`state().paneTabs[${JSON.stringify(chat.id)}]`)).length, 2, 'two tabs, one per PR');
  await ctx.key('KeyC');
  await ctx.key('KeyC');
  await ctx.waitFor(`window.peix.state().zoomed === 0`, { what: 'claude filling the column' });
  ctx.assert.deepEqual((await lastPane()).panes, [], 'no page over it');
  await ctx.key('KeyC');
  await ctx.waitFor(`window.peix.state().zoomed === null`, { what: 'back again' });
  ctx.assert.equal((await lastPane()).panes.length, 1, 'the page beside it again');

  // ⌥⌘D and ⌥⌘E alike (2026-10-14: ⌥⌘D was bound to hotDiff, so again from the changes only showed them again): the
  // first press opens the tab beside claude, the keys on it; again, its half fills the column; once more, both back.
  // The editor's route is stubbed to a URL the board would serve, as in pane-tabs.mjs.
  await ctx.evaluate(
    `window.__realFetch = window.fetch; window.fetch = (u, o) => String(u).endsWith('/api/vscode-web') ? Promise.resolve({ ok: true, status: 200, json: async () => ({ url: 'http://127.0.0.1:1/' }) }) : window.__realFetch(u, o)`,
  );

  for (const [code, on] of [
    ['KeyD', `window.peix.state().tab === 'changes'`],
    ['KeyE', `(window.peix.state().tab || '').startsWith('ide:')`],
  ]) {
    await ctx.key(code);

    await ctx.waitFor(`${on} && window.peix.state().focusG === 1`, {
      what: `${code}: its tab beside claude, the keys on it`,
    });

    ctx.assert.equal((await st()).zoomed, null, `${code}: the first press only opens it`);
    await ctx.key(code);

    await ctx.waitFor(`window.peix.state().zoomed === 1 && ${on}`, {
      what: `${code} again: its half filling the column`,
      timeout: 4000,
    });

    ctx.assert.deepEqual(
      await st().then(state => [state.a, state.b]),
      [false, true],
      `${code}: claude's half behind it`,
    );

    await ctx.key(code);

    await ctx.waitFor(`window.peix.state().zoomed === null && !document.querySelector('#grp').hidden && ${on}`, {
      what: `${code} once more: both halves back`,
      timeout: 4000,
    });
  }

  await ctx.key('KeyC');

  await ctx.waitFor(`window.peix.state().focusG === 0 && window.peix.state().tab === 'chat'`, {
    what: 'the keys on claude again',
  });

  // with one half there is nothing to fill: the key does what it did
  await ctx.cmd('Digit0');
  await ctx.waitFor(`!window.peix.state().split`, { what: 'one half' });
  await ctx.key('KeyC');
  ctx.assert.deepEqual(await st().then(state => [state.zoomed, state.split, state.tab]), [null, false, 'chat']);

  ctx.assert.deepEqual(await ctx.evaluate('JSON.stringify(window.__errs)').then(JSON.parse), [], 'nothing threw');
  // ⌥⌘R: the board reloads itself
  await ctx.evaluate(`window.__mark = 1`);
  ctx.assert.equal(await ctx.evaluate(`window.peixKey('KeyR')`), true);

  await ctx.waitFor(`!window.__mark && document.querySelectorAll('.card').length > 0`, {
    what: 'the board reloaded',
    timeout: 15000,
  });

  return out;
}
