// The plan's usage waits for your yes (2026-12-31, Settings › Usage › Show your plan's usage): a new board has no meter in
// the status bar and asks for nothing; the launcher's row leads to the switch, and what goes with the plan — its history,
// how often it is asked, the line the loops hold at — is off there with it. On, the meter comes at once; off again, the
// meter and its panel go. The answer to /api/usage is the page's own here, given only while the server has your yes: no
// login of this Mac's is read (the test server runs with USAGE=off).
export const meta = { server: true, fixture: 'auto' };

const STUB = `(() => {
  const real = window.fetch;
  const answer = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  window.fetch = async (url, given) => {
    if (!/\\/api\\/usage$/.test(String(url))) return real(url, given);
    const { plan } = await (await real('/api/tracking', given)).json();
    const at = new Date(Date.now() + 3600e3).toISOString();
    return plan
      ? answer({ windows: [{ key: 'five_hour', label: 'session', percent: 32, resetsAt: at }], other: [], samples: {}, fetchedAt: new Date().toISOString() }, 200)
      : answer({ error: 'off', off: true }, 503);
  };
})()`;

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const click = sel => run(`document.querySelector(${JSON.stringify(sel)}).click()`);
  const plan = () => ctx.server.api('api/tracking').then(({ body }) => body.plan);

  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });
  await ctx.reload();

  await ctx.waitFor(`document.querySelector('#sbar .seg') && !document.querySelector('#sbar .us')`, {
    what: 'the bar',
  });

  // the launcher's row leads to the switch
  await ctx.key('KeyL');
  await ctx.fill('#pickq', '>plan usage');
  await ctx.waitFor(`document.querySelector('#picklist .pkrow.action')`, { what: 'the row' });
  assert.match(await run(`document.querySelector('#picklist .pkrow.action').textContent`), /off: Settings › Usage/);
  await click('#picklist .pkrow.action');
  await ctx.waitFor(`document.querySelector('#planOn').offsetWidth`, { what: 'the switch' });

  const off = () =>
    run(
      `['#trackUsage', '#usagePoll', '#lrLine'].map(sel => document.querySelector(sel)).map(box => box.disabled && box.closest('.srow').classList.contains('off'))`,
    );

  assert.equal(await run(`document.querySelector('#planOn').checked`), false);
  assert.deepEqual(await off(), [true, true, true], 'what goes with the plan is off with it');
  await ctx.settle();
  await ctx.shot('off');

  await click('#planOn');
  await ctx.waitFor(`document.querySelector('#sbar .us')?.textContent.includes('32')`, { what: 'the meter' });
  assert.equal(await plan(), true, 'kept by the server');
  assert.deepEqual(await off(), [false, false, false]);
  await run(`document.querySelector('#settings').close()`);
  await click('#sbar .us');
  await ctx.waitFor(`document.querySelector('#sbPanel .upan')`, { what: 'its panel' });
  await ctx.shot('on');

  // said off in another window: gone here too
  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ plan: false }),
  });

  await ctx.waitFor(`!document.querySelector('#sbar .us') && !document.querySelector('#sbPanel .upan')`, {
    what: 'the meter and its panel gone',
  });
}
