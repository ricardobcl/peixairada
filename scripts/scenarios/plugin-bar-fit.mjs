// A plugin's segments on a narrow status bar (2026-12-20, status-bar.js's BAR_FIT): a plain one gives way first, before
// anything of the board's; one that warns (`tone: 'warn'`) or is kept (`keep`, no colour of its own) last, after the
// board's meters and faces — and comes back as the window widens. Each names its plugin, and its key when it gives one. CPU and memory on the bar, so its own parts have something to give; warnings enough to outlast them.
export const meta = { server: true, fixture: 'auto', prefs: { barStats: ['cpu', 'mem'] } };

export default async function (ctx) {
  const out = {};

  // one plain, and warnings enough that they outlast every step of the board's before they go too
  await ctx.evaluate(`(() => {
    const warn = n => ({ text: 'acme-stage-' + n + ' is down', tone: 'warn' });
    window.peix.ext.register('acme-envs', { bar: () => [{ text: 'acme-dev ✓ up and running', tone: 'ok' }, warn(1), warn(2)] });
    window.peix.ext.register('acme-more', { bar: () => [warn(3), { text: 'acme-prod', keep: true, key: 'prod' }, { text: 'acme-bad', key: 'Bad key' }] }).redraw();
  })()`);

  await ctx.waitFor(`document.querySelectorAll('#sbar .xseg').length === 6`, { what: 'their segments' });

  out.named = await ctx.evaluate(
    `[...document.querySelectorAll('#sbar .xseg')].map(seg => [seg.dataset.plugin, seg.dataset.key || null, seg.className])`,
  );

  ctx.assert.deepEqual(out.named.at(-2), ['acme-more', 'prod', 'seg xseg kept'], 'kept, keyed, uncoloured');
  ctx.assert.deepEqual(out.named.at(-1).slice(0, 2), ['acme-more', null], 'a key not named as a kind is: none');
  ctx.assert.equal(out.named[0][0], 'acme-envs');

  const at = async width => {
    await ctx.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await ctx.waitFor(`innerWidth === ${width}`, { what: `${width} px` });
    await ctx.settle();

    return ctx.evaluate(`(() => {
      const shown = sel => document.querySelector(sel).getClientRects().length > 0;
      return { fit: document.querySelector('#sbar').dataset.fit || '', plain: shown('#sbar .xseg.ok'), warn: [...document.querySelectorAll('#sbar .xseg.warn')].every(seg => seg.getClientRects().length > 0), kept: shown('#sbar .xseg[data-key="prod"]') };
    })()`);
  };

  // narrower and narrower, till the warning goes too
  for (const width of [3600, 2200, 1600, 1300, 1000, 900, 760, 560]) {
    out[width] = await at(width);
    const steps = out[width].fit ? out[width].fit.split(' ') : [];

    ctx.assert.equal(out[width].plain, !steps.includes('plugins'), `${width} px: the plain one goes with "plugins"`);
    ctx.assert.equal(out[width].warn, !steps.includes('kept'), `${width} px: the warning with "kept"`);
    ctx.assert.equal(out[width].kept, !steps.includes('kept'), `${width} px: the kept one with it`);
    if (steps.includes('kept')) ctx.assert.equal(steps.at(-1), 'kept', `${width} px: the kept ones' step is the last`);
    if (steps.length) ctx.assert.equal(steps[0], 'plugins', `${width} px: the plain one first`);
  }

  ctx.assert.ok(out[2200].plain && out[2200].warn, 'wide, both');
  ctx.assert.ok(out[900].kept && !out[900].plain, '900 px: the kept one stays, the plain one gone');
  ctx.assert.ok(!out[560].kept && out[560].fit.endsWith('kept'), '560 px: the kept ones go too, last');

  ctx.assert.ok(
    Object.values(out).some(seen => !seen.plain && seen.warn),
    'the plain one gone, the warning kept',
  );

  return out;
}
