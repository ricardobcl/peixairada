// A browser's tab and who shows an alert (2026-12-24): allowed to, it says so to the server as its stream opens
// (`banners=1`), and on Linux the server shows none beside it (test/linux-notify.test.mjs has that half). Allowed with
// the page open, it opens another stream to say it, and misses nothing: the board stands and hears the next alert.
export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length > 0`, { what: 'the board' });
  ctx.assert.notEqual(await ctx.evaluate(`Notification.permission`), 'granted', 'not allowed at first');

  await ctx.evaluate(`(() => {
    const Real = window.EventSource;
    window.__streams = [];
    window.__heard = 0;
    window.EventSource = class extends Real {
      constructor(url) { super(url); window.__streams.push(new URL(url, location.href).searchParams.get('banners')); this.addEventListener('alert', () => window.__heard++); }
    };
  })()`);

  await ctx.send('Browser.grantPermissions', { origin: new URL(ctx.url).origin, permissions: ['notifications'] });
  await ctx.waitFor(`window.__streams.length === 1`, { what: 'another stream, once allowed' });
  const streams = await ctx.evaluate(`window.__streams`);

  ctx.assert.deepEqual(streams, ['1'], 'which says the tab shows its own');
  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length > 0`, { what: 'the board still there' });

  await ctx.waitFor(`window.peix.state().snapshots > 1`, { what: 'its snapshot' });

  await ctx.server.api('api/test-notify', { method: 'POST' });
  await ctx.waitFor(`window.__heard === 1`, { what: 'the next alert, once' });
  return { streams };
}
