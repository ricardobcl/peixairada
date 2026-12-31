// A mute shows (2026-11-01, round XIX's S7), and every quiet in one chip (2026-12-14): notifications off and gone fishing
// are one chip on the status bar's left, the strongest named, the other counted, and a click ends the one it names
// (Focus was one too till Pinned only stopped holding the others, 2026-12-16). What this checks: notifications off is the chip, and past the first hour it says how long (and nods as the
// hour turns); fishing too counts beside it and is in its tooltip; a click turns notifications on, the server hearing
// it, and the chip is the fishing's, till when; a click on it comes back from fishing, the lane's sign going with it;
// the pinned alone is no quiet: no chip. macOS refusing the app's notifications is one too, said under Settings' switch as
// well, unless they are off: then that is what is said.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const chip = () =>
    ctx
      .evaluate(
        `JSON.stringify((b => b && { why: b.dataset.quiet, said: b.textContent.trim(), tip: b.dataset.tip ?? b.title })(document.querySelector('#sbLeft .mute')))`,
      )
      .then(JSON.parse);

  ctx.assert.equal(await chip(), null, 'nothing quiet: no chip');
  await ctx.evaluate(`document.querySelector('#notifyOn').click()`);
  await ctx.waitFor(`document.querySelector('#sbLeft .mute')`, { what: 'the chip on the bar' });
  ctx.assert.deepEqual([(await chip()).why, (await chip()).said], ['notify', 'notifications off']);

  // the hour turned: it says how long, and nods
  await ctx.evaluate(
    `(k => { const p = JSON.parse(localStorage.getItem(k)); p.mutedAt = Date.now() - 2 * 3600e3 - 60e3; localStorage.setItem(k, JSON.stringify(p)); })('peixairada-prefs')`,
  );

  await ctx.reload();

  await ctx.waitFor(`/notifications off · 2h/.test(document.querySelector('#sbLeft .mute')?.textContent)`, {
    what: 'how long, past the first hour',
  });

  // gone fishing as well: one chip still, the fishing counted and in its tooltip
  await ctx.evaluate(`window.peixFishing(true, 25)`);

  await ctx.waitFor(`/\\+1$/.test(document.querySelector('#sbLeft .mute')?.textContent)`, {
    what: 'the fishing counted',
  });

  const both = await chip();

  ctx.assert.equal(both.said, 'notifications off · 2h+1');

  ctx.assert.match(
    both.tip,
    /^Notifications are off for 2 h: .* — click to turn them on\. Also gone fishing till \d\d:\d\d:/,
  );

  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#sbLeft .mute').length`), 1, 'one chip');
  await ctx.settle();

  await ctx.shot('1-both', {
    ...(await ctx
      .evaluate(
        `JSON.stringify((r => ({ x: 0, y: r.y - 8, width: 900, height: r.height + 16 }))(document.querySelector('#sbar').getBoundingClientRect()))`,
      )
      .then(JSON.parse)),
  });

  // a click turns notifications on, the server hearing it: the chip is the fishing's now
  await ctx.evaluate(`document.querySelector('#sbLeft .mute').click()`);
  await ctx.waitFor(`document.querySelector('#sbLeft .mute')?.dataset.quiet === 'fishing'`, { what: 'the fishing' });
  ctx.assert.match((await chip()).said, /^quiet till \d\d:\d\d$/);
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#notifyOn').checked`), true, "Settings' switch follows");

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('#sbSwim .fsign')`),
    true,
    'the sign stays in the lane',
  );

  // a click on it comes back from fishing
  await ctx.evaluate(`document.querySelector('#sbLeft .mute').click()`);

  await ctx.waitFor(`!document.querySelector('#sbLeft .mute') && !document.querySelector('#sbSwim .fsign')`, {
    what: 'the chip and the sign gone',
  });

  await ctx.reload();
  ctx.assert.equal(await chip(), null, 'the server kept notifications on');

  // the pinned alone (2026-12-16) only filters: no quiet, no chip
  await ctx.key('KeyU');
  await ctx.waitFor(`window.peix.prefs().listFilter === 'prio'`, { what: 'the pinned alone' });
  await ctx.settle();
  ctx.assert.equal(await chip(), null, 'no chip for it');
  await ctx.key('KeyU');
  await ctx.waitFor(`window.peix.prefs().listFilter === null`, { what: 'every chat again' });

  // macOS refuses them, by the shell's word
  const row = `document.querySelector('#notifySay')`;

  ctx.assert.equal(await ctx.evaluate(`${row}.hidden`), true);
  await ctx.evaluate(`window.peixNotify(true)`);

  await ctx.waitFor(`document.querySelector('#sbLeft .mute')?.dataset.quiet === 'refused'`, {
    what: 'said on the bar',
  });

  ctx.assert.equal((await chip()).said, 'macOS blocks notifications');
  await ctx.cmd('Comma');
  await ctx.waitFor(`document.querySelector('#settings').open`, { what: 'the settings' });
  await ctx.settle();
  await ctx.shot('2-refused');
  ctx.assert.ok(await ctx.evaluate(`${row}.offsetHeight > 0`), 'and under the switch');
  await ctx.evaluate(`document.querySelector('#notifyOn').click()`);
  await ctx.waitFor(`document.querySelector('#sbLeft .mute')?.dataset.quiet === 'notify'`, { what: 'off, by you' });
  ctx.assert.equal(await ctx.evaluate(`${row}.hidden`), true, 'off, nothing more to say');
  await ctx.evaluate(`document.querySelector('#notifyOn').click(); window.peixNotify(false)`);
  await ctx.waitFor(`!document.querySelector('#sbLeft .mute') && ${row}.hidden`, { what: 'allowed again' });
  return 'ok';
}
