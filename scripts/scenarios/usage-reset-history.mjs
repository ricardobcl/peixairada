// A limit reset cuts the session short (2026-12-05): the session in force at 57 %, two hours from its reset; the reset
// used and a message sent, the next session begins. The page asks for the session's windows that are over at once —
// not after its ten minutes — and ‹ steps to the one cut short, said so, then to the one before it, ended. /api/usage
// and its history are answered by the page itself (the test server runs with USAGE=off): what is checked is the page's
// half; the server's is usage.test.mjs.
export const meta = { server: true, fixture: 'auto' };

const STUB = `(() => {
  const real = window.fetch, base = Date.now(), at = h => new Date(base + h * 3600e3).toISOString(), ago = m => base - m * 60e3;
  const answer = body => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }));
  window.__rh = { hist: [] };
  const after = () => sessionStorage.getItem('rhMode') === 'after';
  const older = { resetsAt: at(-3), points: [[ago(470), 5, 0], [ago(200), 46, 1]] };
  const cut = { resetsAt: at(2), points: [[ago(170), 12, 0], [ago(4), 57, 1]], cut: true };
  window.fetch = (u, o) => {
    if (String(u).includes('/api/tokens')) return answer({ ready: true, since: at(-130), chats: {}, about: {} });
    if (String(u).includes('/api/usage/history')) {
      const key = new URL(String(u), location.href).searchParams.get('key');
      __rh.hist.push(key + (after() ? ':after' : ':before'));
      return answer({ windows: key !== 'five_hour' ? [] : after() ? [cut, older] : [older] });
    }
    if (!String(u).includes('/api/usage')) return real(u, o);
    return answer({ windows: [
      { key: 'five_hour', label: 'session', percent: after() ? 1 : 57, resetsAt: after() ? at(5) : at(2), severity: 'normal', active: true },
      { key: 'seven_day', label: 'week · all models', percent: after() ? 0 : 100, resetsAt: at(38), severity: 'normal', active: false },
    ], other: [], products: null, credits: null, fetchedAt: new Date().toISOString(),
    samples: after() ? { five_hour: [[ago(-1), 1, 0]] } : { five_hour: cut.points } });
  };
})()`;

const look = ctx =>
  ctx
    .evaluate(
      `JSON.stringify({ session: document.querySelector('#sbar .upan .uw .p')?.textContent,
        tabs: [...document.querySelectorAll('#sbar .upan .ugt > button')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? ' [on]' : '')),
        span: document.querySelector('#sbar .upan .ugn .ugw')?.textContent, count: document.querySelector('#sbar .upan .ugc')?.textContent,
        before: !document.querySelector('#sbar .upan [data-ugs="1"]')?.disabled, now: !!document.querySelector('#sbar .upan .ugr .now'), hist: __rh.hist })`,
    )
    .then(JSON.parse);

export default async function (ctx) {
  const out = {};

  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usage: true }),
  });

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
  await ctx.evaluate(`sessionStorage.setItem('rhMode', 'before')`);
  await ctx.reload();
  await ctx.waitFor(`!!document.querySelector('#sbar .us .m')`, { what: 'the bar' });
  await ctx.evaluate(`document.querySelector('#sbar .us').click()`);
  await ctx.waitFor(`!!document.querySelector('#sbar .upan [data-ug="five_hour"]')`, { what: 'the session tab' });
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="five_hour"]').click()`);
  await ctx.waitFor(`__rh.hist.includes('five_hour:before')`, { what: 'the session history asked' });
  await ctx.settle();
  out.before = await look(ctx);
  ctx.assert.equal(out.before.session, '57%');
  ctx.assert.equal(out.before.span, 'now');
  ctx.assert.equal(out.before.before, true, 'the session before it, to step to');

  // the reset used, a message sent: the next session. The page's clock three minutes on, so the usage is due, and
  // asked on the way back to the page — in place, its history as it was asked two minutes ago
  await ctx.evaluate(`sessionStorage.setItem('rhMode', 'after')`);

  await ctx.evaluate(`(() => {
    const real = Date.now;
    Date.now = () => real() + 3 * 60e3;
    document.dispatchEvent(new Event('visibilitychange'));
  })()`);

  await ctx.waitFor(`document.querySelector('#sbar .upan .uw .p')?.textContent === '1%'`, {
    what: 'the next session',
  });

  await ctx.waitFor(`__rh.hist.includes('five_hour:after')`, {
    what: 'its history asked again at once, the session in force another',
  });

  await ctx.settle();
  out.after = await look(ctx);
  ctx.assert.equal(out.after.hist.filter(asked => asked.startsWith('five_hour')).length, 2, 'once each');
  ctx.assert.equal(out.after.span, 'now');

  // ‹ the session the reset cut short, said so; ‹ again the one before it, ended at its reset
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugs="1"]').click()`);
  await ctx.waitFor(`document.querySelector('#sbar .upan .ugn .ugw')?.textContent !== 'now'`, { what: 'the cut one' });
  await ctx.settle();
  out.cut = await look(ctx);
  ctx.assert.equal(out.cut.count, '2 points · a poll every 2 min, a run kept as its ends · cut short at 57%');
  ctx.assert.match(out.cut.span, /^\w{3} \d\d:\d\d–\d\d:\d\d$/, 'its day and its five hours');
  ctx.assert.equal(out.cut.before, true, 'and one before it');
  ctx.assert.equal(out.cut.now, false, 'no now in a window that is over, its reset still ahead');

  await ctx.shot(
    'cut-short',
    await ctx.evaluate(
      `(r => ({ x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 }))(document.querySelector('#sbar .upan').getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugs="1"]').click()`);

  await ctx.waitFor(`/ended at/.test(document.querySelector('#sbar .upan .ugc')?.textContent || '')`, {
    what: 'the one before',
  });

  out.older = await look(ctx);
  ctx.assert.equal(out.older.count, '2 points · a poll every 2 min, a run kept as its ends · ended at 46%');
  ctx.assert.equal(out.older.before, false, 'nothing kept before it');
  return out;
}
