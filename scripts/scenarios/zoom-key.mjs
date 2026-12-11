// ⇧⌘⏎, iTerm's Maximize Active Pane: the half or tile the keys are in fills the column, the rest kept behind it, and
// again all back — the list where it is throughout. With one half there is nothing to fill. In the drawer it is never a
// ⏎: neither it nor ⌘⏎ reaches claude, so no draft is sent by it. A text box keeps its own ⇧⌘⏎ (the changes' note),
// and the app's forwarder, from a page in the pane, does what the key does.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const out = {};

  const press = (selector, mods) =>
    ctx.evaluate(
      `(() => { const o = { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true, ...${JSON.stringify(mods)} };
        const el = document.querySelector(${JSON.stringify(selector)}); el.focus();
        const kd = new KeyboardEvent('keydown', o); el.dispatchEvent(kd); el.dispatchEvent(new KeyboardEvent('keypress', o));
        el.dispatchEvent(new KeyboardEvent('keyup', o)); return kd.defaultPrevented; })()`,
    );

  const zoomKey = (selector = '#termBody textarea') => press(selector, { metaKey: true, shiftKey: true });

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify({ zoomed: window.peix.state().zoomed, split: window.peix.state().split, list: getComputedStyle(document.querySelector('#sessions')).display !== 'none', a: !document.querySelector('#grp').hidden, b: !document.querySelector('#grpB').hidden, chat: Math.round(document.querySelector('#chat').getBoundingClientRect().width) })`,
      )
      .then(JSON.parse);

  const cols = async () =>
    Object.fromEntries(
      (await ctx.server.terminals())
        .filter(term => term.exited === null)
        .map(term => [term.shell ? 'zsh' : 'claude', term.cols]),
    );

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  // every keystroke the page sends its holder, from here on
  await ctx.evaluate(`(() => { window.__sent = []; const send = WebSocket.prototype.send;
    WebSocket.prototype.send = function (d) { try { const m = JSON.parse(d); if (m.t === 'in') window.__sent.push(m.d); } catch { /* not JSON: no keystroke */ } return send.call(this, d); }; })()`);

  // what was typed, the focus reports aside (ESC [ I / ESC [ O): the test's focus() moving between drawers sends them
  const sent = async () => {
    await ctx.sleep(200);
    const keys = (await ctx.evaluate(`window.__sent.join('')`)).replace(/\x1b\[[IO]/g, '');

    await ctx.evaluate(`window.__sent.length = 0`);
    return keys;
  };

  // the spy hears a ⏎ at all: a plain one goes to claude
  await press('#termBody textarea', {});
  ctx.assert.equal(await sent(), '\r', 'a plain ⏎ reaches claude');

  // one half: nothing to fill, nothing typed, the list where it was
  out.before = await look();
  ctx.assert.equal(await zoomKey(), true, '⇧⌘⏎ taken');
  ctx.assert.equal(await sent(), '', '⇧⌘⏎ sends claude nothing');
  await ctx.settle();
  ctx.assert.deepEqual(await look(), out.before, 'one half: nothing changes');
  await press('#termBody textarea', { metaKey: true });
  ctx.assert.equal(await sent(), '', '⌘⏎ sends claude nothing either');

  // split: a zsh beside claude, the keys in it; ⇧⌘⏎ fills the column with it, claude's half behind it, the list stays
  await ctx.cmd('KeyT');

  await ctx.waitFor(`/^shell:/.test(window.peix.state().tab) && window.peix.term(1).ws === 1`, {
    what: 'a zsh beside claude',
  });

  await ctx.settle();
  await ctx.sleep(400);
  const half = await cols();

  ctx.assert.equal(await zoomKey('#termBodyB textarea'), true);
  await ctx.waitFor(`window.peix.state().zoomed === 1`, { what: "the zsh's half filling the column" });
  await ctx.settle();
  await ctx.sleep(600); // the PTY's resize reaches the server
  out.zsh = await look();

  ctx.assert.deepEqual(
    [out.zsh.split, out.zsh.list, out.zsh.a, out.zsh.b],
    [true, true, false, true],
    'still split, the list there, claude behind',
  );

  ctx.assert.equal(out.zsh.chat, out.before.chat, 'the column its width: the list stayed');
  out.cols = { half, zoomed: await cols() };
  ctx.assert.ok(out.cols.zoomed.zsh > half.zsh, `the zsh grew (${half.zsh} → ${out.cols.zoomed.zsh} columns)`);
  ctx.assert.equal(out.cols.zoomed.claude, half.claude, "claude's PTY kept its size behind it");
  ctx.assert.equal(await sent(), '', 'nothing typed into either');
  await ctx.shot('zsh-filled');

  // again: both halves back
  await zoomKey('#termBodyB textarea');

  await ctx.waitFor(`window.peix.state().zoomed === null && !document.querySelector('#grp').hidden`, {
    what: 'both back',
  });

  // claude's half the same way, from its drawer — still nothing sent
  await ctx.cmd('Digit1');
  await ctx.waitFor(`window.peix.state().focusG === 0`, { what: 'the keys on claude' });
  await zoomKey();
  await ctx.waitFor(`window.peix.state().zoomed === 0`, { what: "claude's half filling the column" });
  ctx.assert.equal(await sent(), '', '⇧⌘⏎ from claude sends nothing');
  out.claude = await look();
  ctx.assert.deepEqual([out.claude.list, out.claude.a, out.claude.b], [true, true, false]);
  await ctx.shot('claude-filled');

  // the app's forwarder, from a page in the pane: the same key through peixKey
  ctx.assert.equal(await ctx.evaluate(`window.peixKey('Enter', 'cmdshift')`), true);
  await ctx.waitFor(`window.peix.state().zoomed === null`, { what: 'both back, by the forwarded key' });

  // a text box keeps its ⇧⌘⏎ (the changes' note sends with it)
  await ctx.evaluate(`document.body.insertAdjacentHTML('beforeend', '<textarea id="__box"></textarea>')`);
  ctx.assert.equal(await zoomKey('#__box'), false, "the box's own");
  await ctx.sleep(200);
  ctx.assert.equal((await look()).zoomed, null, 'nothing filled');
  await ctx.evaluate(`document.querySelector('#__box').remove()`);
  return out;
}
