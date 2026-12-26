// Resume keeps the words on screen until Claude has drawn (2026-12-24): the transcript stays over the terminal, the
// terminal under it at its size and with the keys, and gives way in one step once there is a screen — never a blank
// frame between. Slow, it says so, and after three seconds Cancel ends that claude and leaves you with the words. A
// drawer that is there already, a chat switched back to, comes up as ever; and a chat left while its Claude starts takes
// its wait with it, Cancel and all.
export const meta = { server: true, fake: true, fixture: 'auto', env: { FAKE_BOOT_MS: '4500' } };

export default async function (ctx) {
  const [chat, plain] = ctx.fixture.chats;

  // every frame from the press on: whether the words show, and how many rows the terminal has to show
  const watch = () =>
    ctx.evaluate(`
      window.__frames = [];
      window.__stop = false;
      (function frame() {
        const log = document.querySelector('#log');
        const words = !log.hidden && getComputedStyle(log).visibility === 'visible';
        const rows = document.querySelector('#term').hidden ? -1 : window.peix.screen(0).filter(row => row.trim()).length;
        const grid = (tm => tm.cols + 'x' + tm.rows)(window.peix.term(0));
        const last = window.__frames.at(-1);
        if (!last || last.words !== words || last.rows !== rows || last.grid !== grid) window.__frames.push({ words, rows, grid });
        if (!window.__stop) requestAnimationFrame(frame);
      })()`);

  await ctx.openChat(plain.id);
  await watch();
  await ctx.evaluate(`document.querySelector('#resumeGo').click()`);
  await ctx.waitFor(`window.peix.term(0).ws === 1`, { what: 'its terminal under the words' });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#log').hidden`), false, 'the words are still there');

  await ctx.waitFor(`!!document.querySelector('.kwait')`, { what: 'what is waited for' });
  ctx.assert.match(await ctx.evaluate(`document.querySelector('.kwait').innerText`), /^\s*Starting Claude…\s*$/);
  await ctx.waitFor(`!!document.querySelector('.kwait button')`, { what: 'Cancel', timeout: 5000 });
  await ctx.settle();
  await ctx.shot('kept');

  await ctx.waitFor(`document.querySelector('#log').hidden`, {
    what: 'Claude’s screen in their place',
    timeout: 10_000,
  });

  await ctx.sleep(600);
  await ctx.evaluate(`window.__stop = true`);
  const frames = await ctx.evaluate(`window.__frames`);

  ctx.assert.ok(
    frames.every(frame => frame.words || frame.rows >= 3),
    `never a blank frame: ${JSON.stringify(frames)}`,
  );

  const shown = frames.filter(frame => !frame.words);

  ctx.assert.equal(
    new Set(shown.map(frame => frame.grid)).size,
    1,
    `at its size when it shows: ${JSON.stringify(frames)}`,
  );

  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.kwait')`), false);
  await ctx.waitPrompt();
  await ctx.type('hello there');
  await ctx.waitFor(`window.peix.screen(0).some(row => row.includes('hello there'))`, { what: 'the keys in it' });

  // another, cancelled as it starts: its words, and Resume again
  await ctx.openChat(chat.id);
  await ctx.evaluate(`document.querySelector('#resumeGo').click()`);
  await ctx.waitFor(`!!document.querySelector('.kwait button')`, { what: 'Cancel again', timeout: 10_000 });
  await ctx.evaluate(`document.querySelector('.kwait button').click()`);
  await ctx.waitFor(`!document.querySelector('#resume').hidden`, { what: 'Resume offered again', timeout: 10_000 });
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#log').hidden`), false, 'with the words');

  // back to the one that runs: its drawer at once, as ever
  await ctx.openChat(plain.id);
  await ctx.waitFor(`window.peix.term(0).ws === 1 && document.querySelector('#log').hidden`, { what: 'its drawer' });
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.kwait')`), false);

  // ---- left as it starts, for a chat with a Claude of its own: nothing of the wait over that one
  await ctx.openChat(chat.id);
  await ctx.waitFor(`!!document.querySelector('#resumeGo:not([disabled])')`, { what: 'Resume' });
  await ctx.evaluate(`document.querySelector('#resumeGo').click()`);
  await ctx.waitFor(`!!document.querySelector('.kwait')`, { what: 'the wait, once more', timeout: 10_000 });
  await ctx.openChat(plain.id);
  await ctx.sleep(3500); // past where Cancel comes
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.kwait')`), false, 'no wait of another chat’s');

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#log').hidden && window.peix.term(0).ws === 1`),
    true,
    'its own Claude in the column',
  );

  await ctx.openChat(chat.id);
  await ctx.waitPrompt();
  ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('.kwait')`), false);
  return { frames };
}
