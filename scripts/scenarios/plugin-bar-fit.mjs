// A plugin's segments on a narrow status bar (2026-12-20, status-bar.js's BAR_FIT): a plain one gives way first, before
// anything of the board's; one that warns (`tone: 'warn'`) last, after the board's meters and faces — and comes back as
// the window widens. CPU and memory on the bar, so its own parts have something to give; warnings enough to outlast them.
export const meta = { server: true, fixture: 'auto', prefs: { barStats: ['cpu', 'mem'] } };

export default async function (ctx) {
  const out = {};

  // one plain, and warnings enough that they outlast every step of the board's before they go too
  await ctx.evaluate(`(() => {
    const warn = n => ({ text: 'acme-stage-' + n + ' is down, its deploys held back', tone: 'warn' });
    window.peix.ext.register('acme-envs', { bar: () => [{ text: 'acme-dev ✓ up and running', tone: 'ok' }, warn(1), warn(2)] });
    window.peix.ext.register('acme-more', { bar: () => [warn(3), warn(4), warn(5)] }).redraw();
  })()`);

  await ctx.waitFor(`document.querySelectorAll('#sbar .xseg').length === 6`, { what: 'their segments' });

  const at = async width => {
    await ctx.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await ctx.waitFor(`innerWidth === ${width}`, { what: `${width} px` });
    await ctx.settle();

    return ctx.evaluate(`(() => {
      const shown = sel => document.querySelector(sel).getClientRects().length > 0;
      return { fit: document.querySelector('#sbar').dataset.fit || '', plain: shown('#sbar .xseg.ok'), warn: [...document.querySelectorAll('#sbar .xseg.warn')].every(seg => seg.getClientRects().length > 0) };
    })()`);
  };

  // narrower and narrower, till the warning goes too
  for (const width of [3600, 2200, 1600, 1300, 1000, 760]) {
    out[width] = await at(width);
    const steps = out[width].fit ? out[width].fit.split(' ') : [];

    ctx.assert.equal(out[width].plain, !steps.includes('plugins'), `${width} px: the plain one goes with "plugins"`);
    ctx.assert.equal(out[width].warn, !steps.includes('warns'), `${width} px: the warning with "warns"`);
    if (steps.includes('warns')) ctx.assert.equal(steps.at(-1), 'warns', `${width} px: the warning's step is the last`);
    if (steps.length) ctx.assert.equal(steps[0], 'plugins', `${width} px: the plain one first`);
  }

  ctx.assert.ok(out[2200].plain && out[2200].warn, 'wide, both');

  ctx.assert.ok(
    Object.values(out).some(seen => !seen.plain && seen.warn),
    'the plain one gone, the warning kept',
  );

  return out;
}
