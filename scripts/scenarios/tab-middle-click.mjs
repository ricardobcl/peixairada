// A middle click on a tab closes it, as in a browser (2026-11-28), by the browser's own input, the middle button: a
// PR's page behind, and the other's address in front (the split the board made folds with it); a zsh beside the chat
// on the left, its end asked of the server and the chat in front at once, as its × does. A press on one tab let go on
// another closes neither; a middle click on the page's ↻ is no close; the chat's tab, which has no ×, stays. The press
// is kept from the browser (Windows' autoscroll). The zsh's end is the server's — the terminals test's, not this one's.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [two] = ctx.fixture.chats;
  const out = {};

  // the app's bridge, so a PR's page is a tab (inApp is read once, at load); every middle press, and every DELETE
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };
      window.__mid = []; addEventListener('mousedown', e => { if (e.button === 1) window.__mid.push(e.defaultPrevented); });
      window.__deletes = []; const f = window.fetch; window.fetch = (url, o) => { if (o?.method === 'DELETE') window.__deletes.push(String(url)); return f(url, o); };`,
  });

  await ctx.evaluate(`location.reload()`);
  await ctx.waitFor(`window.__posts && document.querySelectorAll('.card').length > 0`, { what: 'the board, bridged' });

  const at = selector =>
    ctx.evaluate(
      `(el => el && (r => ({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }))(el.getBoundingClientRect()))(document.querySelector(${JSON.stringify(selector)}))`,
    );

  // pressed at the middle of `from`, let go at the middle of `to`, the middle button throughout
  const middle = async (from, to = from) => {
    const start = await at(from);
    const end = await at(to);

    ctx.assert.ok(start && end, `${from} and ${to} are on the board`);

    const mouse = (type, point, buttons) =>
      ctx.send('Input.dispatchMouseEvent', { type, ...point, button: 'middle', buttons, clickCount: 1 });

    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...start });
    await mouse('mousePressed', start, 4);
    if (to !== from) await mouse('mouseMoved', end, 4);
    await mouse('mouseReleased', end, 0);
  };

  const strips = () =>
    ctx
      .evaluate(
        `JSON.stringify(['#ptabs', '#ptabsB'].map(id => [...document.querySelectorAll(id + ' .ptab')].map(b => b.dataset.tab.split(':')[0])))`,
      )
      .then(JSON.parse);

  const tabSel = key => `.ptab[data-tab=${JSON.stringify(key)}]`;

  await ctx.openChat(two.id);
  await ctx.waitFor(`document.querySelectorAll('#prlist .prrow').length === 2`, { what: 'two PR rows' });

  // ⌥⌘G ⏎, then ⌥⌘G and the other PR: two pages in the right half, the second in front as its address
  await ctx.key('KeyG');

  await ctx.evaluate(
    `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );

  await ctx.waitFor(`(document.querySelector('#ptabsB .ptab.on.addr')?.dataset.tab || '').startsWith('gh:')`, {
    what: "the PR's page in front on the right",
  });

  await ctx.key('KeyG');
  await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the picker again' });
  await ctx.evaluate(`document.querySelector('#picklist .pkrow.pr:not(:has(.cur))').click()`);

  await ctx.waitFor(`document.querySelectorAll('#ptabsB .ptab[data-tab^="gh:"]').length === 2`, {
    what: 'two PR tabs on the right',
  });

  const [behind, front] = await ctx
    .evaluate(`JSON.stringify([...document.querySelectorAll('#ptabsB .ptab')].map(b => b.dataset.tab))`)
    .then(JSON.parse);

  ctx.assert.equal(await ctx.evaluate(`window.peix.state().halves[1]`), front);
  const navs = () => ctx.evaluate(`window.__posts.filter(m => m.type === 'nav').length`);
  const navsBefore = await navs();

  // its ↻, middle-clicked: nothing closes, nothing reloads
  await middle(`#ptabsB .ptab.on.addr .nav[data-nav="reload"]`);
  await ctx.sleep(300);
  ctx.assert.deepEqual(await strips(), [['chat'], ['gh', 'gh']], "a middle click on the page's ↻ closes nothing");
  ctx.assert.equal(await navs(), navsBefore, '…nor reloads it');

  // pressed on the page behind, let go on the one in front: neither goes
  await middle(`#ptabsB ${tabSel(behind)}`, `#ptabsB ${tabSel(front)} .purl`);
  await ctx.sleep(300);
  ctx.assert.deepEqual(await strips(), [['chat'], ['gh', 'gh']], 'a press let go on another tab closes neither');
  out.held = await ctx.evaluate(`window.__mid.slice()`);
  ctx.assert.deepEqual(out.held, [false, true], "a tab's middle press is kept from the browser; ↻'s is not the tab's");

  // the page behind, middle-clicked: forgotten, the one in front stays in front
  await middle(`#ptabsB ${tabSel(behind)}`);

  await ctx.waitFor(`!document.querySelector(${JSON.stringify(tabSel(behind))})`, {
    what: 'the page behind closed',
    timeout: 3000,
  });

  ctx.assert.equal(await ctx.evaluate(`window.peix.state().halves[1]`), front, 'the page in front stays in front');

  ctx.assert.ok(
    !(await ctx.evaluate(
      `window.__posts.filter(m => m.type === 'pane').pop().keys.includes(${JSON.stringify(behind)})`,
    )),
    'and the shell is told it is gone',
  );

  // the page in front, alone, middle-clicked on its address: forgotten, and the split the board made folds
  await middle(`#ptabsB ${tabSel(front)} .purl`);
  await ctx.waitFor(`!window.peix.state().split`, { what: 'the split folded with the last page', timeout: 5000 });
  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('.ptab[data-tab^="gh:"]').length`), 0);

  // ⌥⌘T and ⌘T, two zshs on the right (one alone has no strip, and no tab to drag); the first dragged beside the chat
  await ctx.key('KeyT');

  await ctx.waitFor(`(window.peix.state().halves[1] || '').startsWith('shell:')`, {
    what: 'a zsh on the right',
    timeout: 20_000,
  });

  const zsh = await ctx.evaluate(`window.peix.state().halves[1]`);

  await ctx.cmd('KeyT');

  await ctx.waitFor(`document.querySelectorAll('#ptabsB .ptab[data-tab^="shell:"]').length === 2`, {
    what: 'a second zsh beside it',
    timeout: 20_000,
  });

  await ctx.settle();
  await ctx.drag(`#ptabsB ${tabSel(zsh)}`, '#gbody');
  await ctx.waitFor(`document.querySelectorAll('#ptabs .ptab').length === 2`, { what: 'the zsh beside the chat' });
  await ctx.settle();
  ctx.assert.equal(await ctx.evaluate(`window.peix.state().halves[0]`), zsh);

  // the chat's tab, with no ×, middle-clicked: it stays, and nothing is ended
  await middle(`#ptabs ${tabSel('chat')}`);
  await ctx.sleep(300);
  ctx.assert.deepEqual((await strips())[0], ['chat', 'shell'], "the chat's tab, with no ×, stays");
  ctx.assert.deepEqual(await ctx.evaluate(`window.__deletes.slice()`), [], '…and nothing is ended');

  // the zsh's, in front, middle-clicked: the chat comes forward at once, and the server is asked to end it
  await middle(`#ptabs ${tabSel(zsh)}`);

  ctx.assert.equal(await ctx.evaluate(`window.peix.state().halves[0]`), 'chat', 'the chat comes forward at once');

  await ctx.waitFor(`window.__deletes.length === 1`, { what: "the zsh's end asked", timeout: 3000 });
  ctx.assert.match(await ctx.evaluate(`window.__deletes[0]`), new RegExp(`/api/terminals/${zsh.slice(6)}[?]undo=1$`));

  out.mid = await ctx.evaluate(`window.__mid.length`);
  return out;
}
