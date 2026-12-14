// A mute shows (2026-11-01, round XIX's S7), and every quiet in one chip (2026-12-14): notifications off, gone fishing and
// Focus are one chip on the status bar's left, the strongest named, the others counted, and a click ends the one it
// names. What this checks: notifications off is the chip, and past the first hour it says how long (and nods as the
// hour turns); fishing too counts beside it and is in its tooltip; a click turns notifications on, the server hearing
// it, and the chip is the fishing's, till when; a click on it comes back from fishing, the lane's sign going with it;
// Focus is the chip too, and a click on it is every chat again.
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

  // Focus: the chip says so, and a click on it is every chat again
  await ctx.key('KeyU');
  await ctx.waitFor(`document.querySelector('#sbLeft .mute')?.dataset.quiet === 'focus'`, { what: 'Focus on the bar' });
  ctx.assert.equal((await chip()).said, 'Focus: pinned only');
  await ctx.evaluate(`document.querySelector('#sbLeft .mute').click()`);
  await ctx.waitFor(`!document.querySelector('#sbLeft .mute')`, { what: 'Focus off from the chip' });
  ctx.assert.equal(await ctx.peix('prefs().listFilter'), null, 'every chat again');
  return 'ok';
}
