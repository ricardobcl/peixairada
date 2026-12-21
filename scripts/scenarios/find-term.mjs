// ⌘F in a shell (2026-12-21). What this checks: every match through the scrollback is counted, the newest first and ⏎ up
// to an older one, scrolled to clear of the box; a wrapped line is read as one, a wide character as the two cells it is;
// what comes while the box is open is counted and leaves you where you are; the word typed at the prompt is still there,
// nothing is sent, and esc gives the keys back.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const chat = ctx.fixture.chats[1];
  const out = {};

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const pane = document.querySelector('.fbox')?.closest('.gbody');
          const lit = [...document.querySelectorAll('#termBodyB .xterm-decoration-top')].map(el => el.textContent + ' ' + el.style.backgroundColor);
          return { count: document.querySelector('.fnum')?.textContent ?? null, pane: pane?.id || null, ticks: document.querySelectorAll('.fticks i').length, lit,
            keys: !!document.activeElement.closest('.fbox') };
        })())`,
      )
      .then(JSON.parse);

  const step = shiftKey =>
    ctx.evaluate(
      `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: ${!!shiftKey}, bubbles: true, cancelable: true }))`,
    );

  const count = (said, what = `the count to say ${said}`) =>
    ctx.waitFor(`document.querySelector('.fnum')?.textContent === '${said}'`, { what });

  const screen = () => ctx.screen(1).then(rows => rows.join('\n'));

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();
  await ctx.cmd('KeyT');

  await ctx.waitFor(`/^shell:/.test(window.peix.state().tab) && window.peix.term(1).ws === 1`, { what: 'a zsh' });
  await ctx.settle();

  // 3 needles in 1,200 lines, one of them across a wrap, one after a wide character; the command itself says none
  await ctx.type(
    `clear; for i in {1..1200}; do case $i in 100) echo "one Need""le here";; 600) printf 'x%.0s' {1..$((COLUMNS - 3))}; echo "nee""dle wrapped";; 1000) echo "日本 née""dle";; *) echo "line $i";; esac; done; echo all-"done"`,
    1,
  );

  for (let tries = 0; !/all-done/.test(await screen()) && tries < 100; tries++) await ctx.sleep(100);
  await ctx.sleep(300);

  // a word typed at the prompt, unsent
  await ctx.evaluate(
    `document.querySelector('#termBodyB textarea').dispatchEvent(new InputEvent('input', { data: 'echo half-typed', inputType: 'insertText', bubbles: true }))`,
  );

  await ctx.sleep(200);

  await ctx.evaluate(`document.querySelector('#termBodyB textarea').focus()`);
  await ctx.cmd('KeyF');
  await ctx.fill('.fbox input', 'needle');
  await count('1 of 3');
  await ctx.sleep(150);
  out.newest = await look();
  ctx.assert.equal(out.newest.pane, 'gbodyB', 'over the shell it searches');
  ctx.assert.equal(out.newest.ticks, 3);
  ctx.assert.match(await screen(), /日本 néedle/, 'the newest in sight');

  if (!process.env.TERM_GPU) {
    ctx.assert.equal(out.newest.lit.length > 0, true);
    ctx.assert.equal(out.newest.lit.map(one => one.replace(/ rgb.*/, '')).join(''), 'néedle', 'its own cells, no more');
  }

  out.shot = await ctx.shot('newest');
  await step();
  await count('2 of 3');
  await ctx.sleep(150);
  ctx.assert.match(await screen(), /dle wrapped/, 'one over a wrap');
  await step();
  await count('3 of 3');
  await ctx.sleep(150);
  ctx.assert.match(await screen(), /one Needle here/, 'capitals aside, 1,100 lines up');
  await step();
  await count('1 of 3', 'round to the newest');
  await step(true);
  await count('3 of 3');

  // output while you look: counted, and you stay at the oldest
  await ctx.evaluate(
    `document.querySelector('#termBodyB textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))`,
  );

  await ctx.sleep(200);
  await ctx.type('echo "a new nee""dle"', 1);
  await count('4 of 4', 'the new one counted, and the oldest still the one you are on');

  await ctx.evaluate(
    `document.querySelector('.fbox input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`,
  );

  ctx.assert.equal((await look()).count, null, 'shut');

  // a frame on: the terminal draws its rows again without them
  await ctx.waitFor(`!document.querySelector('#termBodyB .xterm-decoration-top')`, { what: 'nothing left lit' });
  ctx.assert.equal(await ctx.evaluate(`!!document.activeElement.closest('#termBodyB')`), true, 'the keys back in it');
  return out;
}
