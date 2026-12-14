// One red on the status bar (2026-11-01, round XIX's S3): red means a chat is asking you. A meter past 90 % keeps the ink
// and says so with a ! that reads without colour, the cup with the lid is amber, a failed update and the chat room's
// error are amber with a ! (2026-12-14; red before), and with nothing asking nothing on the bar is red; the chat asking
// is the one thing that is. What this checks: all of that, by computed colour, on a bar made hot — the update and the
// chat room's word brought by the stream as the server would send them.
export const meta = { server: true, fixture: 'auto' };

const HOT = `(() => { const RealSource = window.EventSource; window.EventSource = class extends RealSource { constructor(...args) { super(...args); window.__stream = this; } };
  const real = window.fetch, soon = h => new Date(Date.now() + h * 3600e3).toISOString(), json = o => Promise.resolve(new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } }));
  window.fetch = (u, o) => String(u).includes('/api/usage') ? json({ windows: [{ key: 'five_hour', label: 'session', percent: 42, resetsAt: soon(2) }, { key: 'seven_day', label: 'week · all models', percent: 93, resetsAt: soon(84) }], other: [], fetchedAt: new Date().toISOString() })
    : String(u).includes('/api/stats') ? json({ cpu: 96, mem: { used: 95, total: 100 }, claude: { rss: 1e9, n: 2 } }) : real(u, o); })()`;

export default async function (ctx) {
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: HOT });
  await ctx.reload();

  await ctx.waitFor(
    `/!96%/.test(document.querySelector('#sbRight').textContent) && /!93%/.test(document.querySelector('#sbRight').textContent)`,
    { what: 'the meters past 90 % with their !' },
  );

  const read = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
    const css = v => { const d = document.createElement('i'); d.style.color = 'var(' + v + ')'; document.querySelector('#sbar').append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
    const red = css('--needs'), ink = css('--ink');
    const reds = [...document.querySelectorAll('#sbar *')].filter(e => e.offsetParent && (getComputedStyle(e).color === red || e.style.getPropertyValue('--u') === 'var(--needs)') && e.textContent.trim()).map(e => e.textContent.trim().slice(0, 30));
    const hot = [...document.querySelectorAll('#sbRight .m')].map(m => [m.firstChild.textContent, m.querySelector('i')?.style.getPropertyValue('--u'), m.querySelector('b')?.textContent]);
    const plan = [...document.querySelectorAll('#sbar .us .m')].map(m => [m.firstChild.textContent, m.querySelector('i').style.getPropertyValue('--u'), m.querySelector('b').textContent]);
    const amber = css('--working-ink'), broken = ['#sbar .upg.err', '#sbChat.err'].map(q => document.querySelector(q)).filter(Boolean).map(e => [e.textContent.trim(), getComputedStyle(e).color === amber]);
    return { reds, hot, plan, broken, lidRed: getComputedStyle(document.querySelector('#sbAwake')).color === red };
  })())`,
      )
      .then(JSON.parse);

  // a failed update and the chat room's error, as the stream brings them
  await ctx.evaluate(
    `(s => { s.dispatchEvent(new MessageEvent('update', { data: JSON.stringify({ checkout: true, on: false, behind: 0, failed: { at: new Date().toISOString(), error: 'npm ci failed' } }) })); s.dispatchEvent(new MessageEvent('chat', { data: JSON.stringify({ on: true, repo: 'acme/chat', error: 'GitHub said no', unread: 0 }) })); })(window.__stream)`,
  );

  await ctx.waitFor(`!!document.querySelector('#sbar .upg.err') && !!document.querySelector('#sbChat.err')`, {
    what: 'the update failed and the chat room in error',
  });

  const out = await read();

  ctx.assert.deepEqual(out.reds, [], `nothing on the bar is red while nothing asks: ${JSON.stringify(out.reds)}`);

  ctx.assert.deepEqual(
    out.broken,
    [
      ['!update failed', true],
      ['!chat', true],
    ],
    'the failed update and the chat room in error: amber, with a ! that reads without colour',
  );

  await ctx.settle();

  await ctx.shot('broken', {
    ...(await ctx
      .evaluate(
        `JSON.stringify((r => ({ x: 0, y: r.top - 8, width: r.width, height: r.height + 16 }))(document.querySelector('#sbar').getBoundingClientRect()))`,
      )
      .then(JSON.parse)),
  });

  ctx.assert.ok(
    out.hot.some(([label, color, text]) => label === 'CPU' && color === 'var(--ink)' && text === '!96%'),
    `CPU past 90 %: the ink and a !: ${JSON.stringify(out.hot)}`,
  );

  ctx.assert.ok(
    out.hot.some(([label, color, text]) => label === 'RAM' && color === 'var(--ink)' && text === '!95%'),
    'RAM likewise',
  );

  ctx.assert.deepEqual(
    out.plan,
    [
      ['5h', 'var(--spend)', '42%'],
      ['week', 'var(--ink)', '!93%'],
    ],
    "and the plan usage: the week's meter past 90 % the ink and a !, the session's its colour and none",
  );

  await ctx.evaluate(`document.querySelector('#sbAwake').classList.replace('sleep', 'lid')`);
  ctx.assert.equal((await read()).lidRed, false, 'the cup with the lid closed too is not red');
  return out;
}
