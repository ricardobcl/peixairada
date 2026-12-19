// A chat switched to with its drawer open (2026-10-11, late afternoon): the drawer comes up where it stays. The
// re-attach's nudge — the PTY a row short, then its size again, so Claude Code repaints over the snapshot — drew the
// screen a row high for 150 ms before it dropped into place (its prompt is pinned to the bottom of the size it is
// told). What is checked, frame by frame from the click: the screen's last line, once there is one, is on the row it
// ends on, every frame — and the screen is whole after. Then again with both claudes answering a resize as the real one
// does but late (the fake's `slow 100`: its modes at once, its whole screen 100 ms on, in chunks): the nudge's true size
// goes once the row short is answered, and the hold lets go once the true size's answer is in (2026-12-19), so a hold
// let go sooner shows the row short's screen for 100 ms, which no frame can miss.
export const meta = { realMotion: true, server: true, fixture: 'auto', fake: true };

// Each drawer is its own chat's, each line answered before the next, and a drawer left only once its claude is done and
// its place settled (2026-12-14). Typed on a timer, the lines went to the drawer before (its ❯ answered the wait) or
// into a turn still going, and a drawer left mid-answer came back to a screen that had filled meanwhile, and rightly ran
// up from under the header (checkRoom, three rows) in the very frames this reads — on a Mac as slow as CI's runner,
// every time. The place is settled once `under` has held for a second: a change wants the same want twice, 200 ms apart.
const SETTLED_MS = 1000;

export default async function (ctx) {
  const [two, plain] = ctx.fixture.chats;
  const out = {};

  const settled = async id => {
    await ctx.waitFor(
      `(chat => chat && chat.status !== 'working' && chat.live?.status !== 'busy')(window.peix.session(${JSON.stringify(id)}))`,
      { timeout: 20_000, what: `chat ${id.slice(0, 4)}'s turns done` },
    );

    await ctx.waitFor(
      `(() => { const on = document.querySelector('#term').classList.contains('under'), now = performance.now();
        if (window.__under?.on !== on) window.__under = { on, at: now };
        return now - window.__under.at > ${SETTLED_MS}; })()`,
      { what: "the drawer's place, settled" },
    );
  };

  // its own: the fake's status line names its chat, and the drawer before it had a ❯ too
  const itsDrawer = async id => {
    await ctx.waitFor(`window.peix.screen(0).some(row => row.includes('🆔 ${id.slice(0, 8)}'))`, {
      timeout: 15_000,
      what: `chat ${id.slice(0, 4)}'s drawer`,
    });

    await ctx.waitPrompt(15000);
  };

  // answered: the fake's ✻ Done under its answer, which it draws once idle again (a line typed sooner is lost)
  const say = async line => {
    await ctx.type(`${line}\r`);

    await ctx.waitFor(
      `(rows => rows.findLastIndex(row => row.includes('✻ Done in')) > rows.findLastIndex(row => row.includes('echo "${line}"')) && rows.some(row => row.includes('echo "${line}"')))(window.peix.screen(0))`,
      { what: `${line}, answered` },
    );
  };

  for (const id of [plain.id, two.id]) {
    await ctx.openChat(id);
    await ctx.key('KeyC'); // ⌥⌘C: its claude in the drawer
    await itsDrawer(id);
    for (let index = 0; index < 3; index++) await say(`line ${index} of ${id.slice(0, 4)}`);
    await settled(id);
  }

  await ctx.settle();

  // per frame: which row holds the screen's last words, for 1.5 s from the click
  const frames = () =>
    ctx
      .evaluate(
        `new Promise(done => { const s = [], t0 = performance.now();
    (function f() { const rows = window.peix.screen(0);
      s.push({ t: Math.round(performance.now() - t0), sid: window.peix.state().current, last: rows.findLastIndex(r => r) });
      if (performance.now() - t0 < 1500) requestAnimationFrame(f); else done(JSON.stringify(s)); })(); })`,
      )
      .then(JSON.parse);

  const click = id => ctx.evaluate(`document.querySelector('#slist > .card[data-id="${id}"] .title').click()`);

  const switches = async how => {
    for (const [label, to] of [
      [`plain${how}`, plain],
      [`two${how}`, two],
      [`plain again${how}`, plain],
    ]) {
      const seen = frames();

      await click(to.id);
      const drawn = (await seen).filter(frame => frame.sid === to.id && frame.last >= 0);

      ctx.assert.ok(drawn.length > 10, `${label}: the drawer drew (${drawn.length} frames)`);

      const end = drawn.at(-1).last;
      const off = drawn.filter(frame => frame.last !== end);

      (out.switches ||= []).push({ label, end, rows: [...new Set(drawn.map(frame => frame.last))] });

      ctx.assert.deepEqual(
        off,
        [],
        `${label}: every frame on the row it ends on (${end}) — ${JSON.stringify(off.slice(0, 4))}`,
      );
    }

    const screen = await ctx.screen();

    ctx.assert.ok(
      screen.some(row => /^❯/.test(row)) && screen.some(row => /fake mode on/.test(row)),
      `the prompt and the status bar, whole${how}`,
    );
  };

  await switches('');

  // each claude told to answer late, from plain (open after the switches) to two
  await say('fake slow 100');
  await settled(plain.id);
  await click(two.id);
  await itsDrawer(two.id);
  await say('fake slow 100');
  await settled(two.id);
  await ctx.settle();
  await switches(', answered late');
  return out;
}
