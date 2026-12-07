// The plan usage (2026-09-24; the status bar's since 2026-10-09; the glyph and the panel 2026-11-29, round one's A3 and
// B1): in the bar a meter per window, 5H, W, F and $ (2026-12-03, 2026-12-06), or on a plan with caps in money alone the
// fullest one's meter, tagged $; over it, on a click — the app's pages down under it —, the panel:
// what is so (a limit reached, else the window furthest ahead of its clock, else the one in force), a row per window
// with its bar, the tick of its clock, when it resets and how much of it is gone, a window's polled samples against its
// clock (a gap in the polls a gap in the line), the week by product, this machine's chats' four token counts by
// project, the usage credits — and for a cap in money what is spent of it. A chat's card carries its tokens this week,
// in + out, a part Settings can hide. What this checks is the page's half against a faked /api/usage and /api/tokens
// (the test server runs with USAGE=off, which is the first thing checked: no usage in the bar at all), and a failure —
// the last numbers kept, dimmed, the error said; with no numbers yet, the error itself.
import { appendFileSync } from 'node:fs';

export const meta = { server: true, fixture: 'auto' };

// /api/usage and /api/tokens answered by the page itself. The mode lives in sessionStorage so a reload can start in it.
const STUB = chatId => `(() => {
  const real = window.fetch, soon = h => new Date(Date.now() + h * 3600e3).toISOString(), ago = m => Date.now() - m * 60e3;
  window.__usage = { calls: 0 };
  const answer = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  window.fetch = (u, o) => {
    // forty projects of four chats, none on the board (2026-12-01): six shown, the rest one row of their sums
    if (String(u).includes('/api/tokens') && sessionStorage.getItem('tokMode') === 'many') {
      const chats = {}, about = {};
      for (let p = 0; p < (Number(sessionStorage.getItem('tokCount')) || 40); p++) for (let c = 0; c < 4; c++) {
        const k = (40 - p) * (4 - c), dir = '/tmp/project-' + String(p).padStart(2, '0'), id = 'many-' + p + '-' + c;
        chats[id] = [k * 10, k * 20000, k * 1e6, k * 4000];
        about[id] = { cwd: dir, dir, title: 'Chat ' + c + ' of project ' + p };
      }
      return answer({ ready: true, since: new Date(Date.now() - 84 * 3600e3).toISOString(), chats, about });
    }
    if (String(u).includes('/api/tokens')) {
      return answer({ ready: true, since: new Date(Date.now() - 84 * 3600e3).toISOString(), chats: { '${chatId}': [90, 465643, 7179079, 102265], 'not-a-chat-here': [1, 2, 3, 4] },
        about: { 'not-a-chat-here': { cwd: '/tmp/gone-repo', dir: '/tmp/gone-repo', title: 'A chat long gone' } } });
    }
    // the session's windows that are over (2026-12-01): one, from five hours before this one
    if (String(u).includes('/api/usage/history')) window.__usage.hist = (window.__usage.hist || 0) + 1;
    if (String(u).includes('/api/usage/history')) return answer(String(u).includes('key=five_hour')
      ? { windows: [{ resetsAt: soon(-4), points: [[ago(540), 2, 0], [ago(420), 20, 1], [ago(300), 41, 1]] }] } : { windows: [] });
    if (!String(u).includes('/api/usage')) return real(u, o);
    __usage.calls++;
    if (sessionStorage.getItem('usageMode') === 'fail') return answer({ error: 'keychain access refused (allow \`security\` when asked)' }, 503);
    // the review (2026-12-01): a month's cap resetting on a 31st, the month before it shorter; a cap of a period unknown
    const year = new Date().getUTCFullYear() + 1;
    // an Enterprise seat's extra usage with its month (2026-12-01): a day gone of thirty — drawn to the pace where the
    // clock stands, not to the cap
    if (sessionStorage.getItem('usageMode') === 'month') return answer({ windows: [
      { key: 'extra_usage', label: 'usage credits · this month', percent: 1, startsAt: new Date(Date.now() - 864e5).toISOString(), resetsAt: soon(24 * 29), period: 'monthly', used: 2.85, limit: 500, currency: 'USD' },
    ], other: [], products: null, credits: null, fetchedAt: new Date().toISOString(),
    samples: { extra_usage: [[ago(32), 0, 0, 0.93, 500], [ago(2), 1, 1, 2.85, 500]] } });
    if (sessionStorage.getItem('usageMode') === 'edges') return answer({ windows: [
      // its reset a fraction of a second before the hour, as the endpoint gives them: 12:00 said, not 11:59
      { key: 'spend:monthly', label: 'spend · this month', percent: 5, resetsAt: new Date(Date.UTC(year, 2, 31, 11, 59, 59, 930)).toISOString(), period: 'monthly', used: 25, limit: 500, currency: 'USD' },
      { key: 'spend:quarterly', label: 'spend · quarterly', percent: 10, resetsAt: soon(24 * 30), period: 'quarterly', used: 50, limit: 500, currency: 'USD' },
      // extra usage far under its cap, no reset (2026-12-01): $0.93 to $2.85 of $500, drawn to a round top over it
      { key: 'extra_usage', label: 'usage credits · this month', percent: 1, resetsAt: null, period: 'monthly', used: 2.85, limit: 500, currency: 'USD' },
    ], other: [], products: null, credits: null, fetchedAt: new Date().toISOString(),
    samples: { extra_usage: [[ago(32), 0, 0, 0.93, 500], [ago(24), 0, 1, 1.4, 500], [ago(14), 0, 1, 2.42, 500], [ago(2), 1, 1, 2.85, 500]] } });
    // a plan with no model's own week: the session, the week and extra usage, its month the server's, and the credits
    // bought (2026-12-06) — what is left of them, with no cap in proNoCap, not read in proUnread
    const pro = /^pro/.test(sessionStorage.getItem('usageMode') || '') && sessionStorage.getItem('usageMode');
    if (pro) return answer({ windows: [
      { key: 'five_hour', label: 'session', percent: 32, resetsAt: soon(1), severity: 'normal', active: false },
      { key: 'seven_day', label: 'week · all models', percent: 75, resetsAt: soon(84), severity: 'normal', active: true },
      ...(pro === 'proNoCap' ? [] : [{ key: 'extra_usage', label: 'usage credits · this month', percent: 4, startsAt: new Date(Date.now() - 6 * 864e5).toISOString(), resetsAt: soon(24 * 24), period: 'monthly', used: 1.54, limit: 40, currency: 'USD' }]),
    ], other: [], products: null, credits: { enabled: true, used: 1.54, limit: pro === 'proNoCap' ? null : 40, balance: pro === 'proUnread' ? null : 3.46, currency: 'USD' }, fetchedAt: new Date().toISOString(),
    samples: { extra_usage: [[ago(60 * 5), 0, 0, 0, 40], [ago(60 * 4), 3, 1, 1.03, 40], [ago(2), 4, 1, 1.54, 40]] } });
    // the credits run out (2026-12-07): off, their month's window still there — with no cap, none
    const gone = /^gone/.test(sessionStorage.getItem('usageMode') || '') && sessionStorage.getItem('usageMode');
    if (gone) return answer({ windows: [
      ...(gone === 'goneAlone' ? [] : [
        { key: 'five_hour', label: 'session', percent: 0, resetsAt: null, severity: 'normal', active: false },
        { key: 'seven_day', label: 'week · all models', percent: 20, resetsAt: soon(84), severity: 'normal', active: true }]),
      ...(gone === 'goneNoCap' ? [] : [{ key: 'extra_usage', label: 'usage credits · this month', percent: 100, startsAt: new Date(Date.now() - 6 * 864e5).toISOString(), resetsAt: soon(24 * 24), period: 'monthly', used: 5.01, limit: 5, currency: 'USD', off: true }]),
    ], other: [], products: null, credits: { enabled: false, used: 5.01, limit: gone === 'goneNoCap' ? null : 5, balance: null, currency: 'USD' }, fetchedAt: new Date().toISOString(),
    samples: { extra_usage: [[ago(60 * 5), 35, 0, 1.74, 5], [ago(60 * 4), 73, 1, 3.66, 5], [ago(60 * 3), 95, 1, 4.76, 5], [ago(2), 100, 0, 5.01, 5]] } });
    // a Max plan between sessions (2026-12-03): no session, the week the fuller window, Fable's own week beside it
    if (sessionStorage.getItem('usageMode') === 'max') return answer({ windows: [
      { key: 'seven_day', label: 'week · all models', percent: 38, resetsAt: soon(84), severity: 'normal', active: true },
      { key: 'limits:weekly_scoped:Fable', label: 'week · Fable', percent: 23, resetsAt: soon(84), severity: 'normal', active: false },
    ], other: [], products: null, credits: null, fetchedAt: new Date().toISOString(), samples: {} });
    // an enterprise seat capped in money (2026-10-08): the server's spend window, its dollars in whole units
    if (sessionStorage.getItem('usageMode') === 'cap') return answer({ windows: [
      { key: 'spend:monthly', label: 'spend · this month', percent: 45, resetsAt: soon(24 * 15), period: 'monthly', used: 225.4, limit: 500, currency: 'USD' },
      // a grant counted in dollars with no amount spent given (2026-12-01, the review: drawn at 0)
      { key: 'wattle_ember', label: 'Team credit', percent: 40, resetsAt: null, used: null, limit: 50, currency: 'USD' },
    ], other: [], products: null, credits: null, fetchedAt: new Date().toISOString(),
    // its dollars kept beside its percent (2026-12-01): the height is the dollars of the cap
    samples: { 'spend:monthly': [[ago(60 * 24 * 9), 30, 0, 150, 500], [ago(60 * 24 * 4), 40, 1, 200.5, 500], [ago(5), 45, 1, 225.4, 500]],
      wattle_ember: [[ago(60), 30, 0, null, 50], [ago(5), 40, 1, null, 50]] } });
    return answer({ windows: [
      { key: 'five_hour', label: 'session', percent: 32, resetsAt: soon(1), severity: 'normal', active: false },
      { key: 'seven_day', label: 'week · all models', percent: 75, resetsAt: soon(84), severity: 'warning', active: true },
      { key: 'limits:weekly_scoped:Fable', label: 'week · Fable', percent: 95, resetsAt: soon(84) },
      { key: 'cinder_cove', label: 'Claude Code & Cowork credit', percent: 12, resetsAt: null },
    ], other: [],
    products: { startedAt: new Date(Date.now() - 84 * 3600e3).toISOString(), rows: [
      { key: 'claude_code', name: 'Claude Code', points: 59, share: 76 }, { key: 'chat', name: 'Chats', points: 0, share: 0 },
      { key: 'cowork', name: 'Cowork', points: 16, share: 24 }, { key: 'other', name: 'Other', points: 0, share: 0 } ] },
    credits: { enabled: false, used: 0, limit: null, balance: null, currency: 'USD' },
    // the session polled for its first 3 h: two runs, a gap, a lone poll, then on again
    samples: { 'limits:weekly_scoped:Fable': [[ago(3000), 60, 0], [ago(1500), 80, 1], [ago(600), 92, 1], [ago(5), 95, 1]], five_hour: [[ago(230), 4, 0], [ago(200), 10, 1], [ago(198), 18, 1], [ago(150), 18, 1], [ago(100), 24, 0], [ago(40), 30, 0], [ago(38), 32, 1], [ago(2), 32, 1]] },
    fetchedAt: new Date().toISOString(),
    // the server through a 429 (2026-12-01): its last numbers, six minutes old, the error and when it asks again
    ...(sessionStorage.getItem('usageMode') === 'limited' ? { error: 'Rate limited. Please try again later.', retryAt: soon(0.25), fetchedAt: new Date(ago(6)).toISOString() } : {}) });
  };
})()`;

const bar = ctx =>
  ctx
    .evaluate(
      `JSON.stringify((() => {
  const u = document.querySelector('#sbar .us'), panel = document.querySelector('#sbar .sbpanel');
  return { shown: !!u, stale: !!u?.classList.contains('stale'), open: !!panel, title: u?.title || '', note: u?.querySelector('.unote')?.textContent || null,
    glyph: !!u?.querySelector('svg.ug'),
    meters: u ? [...u.querySelectorAll('.m')].map(m => m.textContent) : [], said: u?.querySelector('.vh')?.textContent || null,
    head: panel?.querySelector('.uhd span:last-child')?.textContent || null, err: panel?.querySelector('.uerr')?.textContent || null,
    verdict: panel ? [panel.querySelector('.uverd b')?.textContent || null, panel.querySelector('.uverd span')?.textContent || null] : null,
    left: [...(panel?.querySelector('.uw.uleft')?.children || [])].map(line => line.textContent),
    rows: [...(panel?.querySelectorAll('.uw:not(.uleft)') || [])].map(row => { const bar = row.querySelector('.ubar'), tick = bar.querySelector('b');
      return { label: row.querySelector('.l1 .n').textContent, pct: row.querySelector('.l1 .p').textContent, reset: row.querySelector('.l3 span').textContent,
        gone: row.querySelector('.l3 span:last-child').textContent, colour: bar.querySelector('i').style.getPropertyValue('--u'), tick: tick ? Math.round(parseFloat(tick.style.left)) : null }; }),
    tabs: [...(panel?.querySelectorAll('.ugt [data-ug]') || [])].map(b => [b.dataset.ug, b.getAttribute('aria-pressed')]),
    graph: panel?.querySelector('.ugr') ? { d: panel.querySelector('.ugr .ln')?.getAttribute('d') || '', dots: panel.querySelectorAll('.ugr .dt:not(.zero)').length, zero: !!panel.querySelector('.ugr .dt.zero'), end: !!panel.querySelector('.ugr .end'), even: !!panel.querySelector('.ugr .even'), gap: panel.querySelector('.ugr .gap')?.getAttribute('d') || '' } : null,
    products: panel?.querySelector('.usplit') ? { left: panel.querySelector('.usplit .h span:last-child').textContent, legend: [...panel.querySelectorAll('.usplit .legend span')].map(s => s.textContent) } : null,
    projects: panel?.querySelector('.uproj') ? [...panel.querySelectorAll('.uproj .upr:not(.more)')].map(row => [row.querySelector('.n').textContent, row.querySelector('.v').textContent]) : null,
    more: panel?.querySelector('.uproj .upr.more')?.textContent || null,
    credits: panel?.querySelector('.ucred')?.textContent || null };
})())`,
    )
    .then(JSON.parse);

export default async function (ctx) {
  const out = {};

  const board = () =>
    ctx.waitFor(`document.querySelectorAll('#slist > .card').length > 0 && !!document.querySelector('#sbar .clock')`, {
      what: 'the board and its bar',
    });

  const click = () => ctx.evaluate(`document.querySelector('#sbar .us').click()`);

  await board();

  // USAGE=off: the server says so, and the bar has no usage for it
  ctx.assert.equal((await ctx.server.api('api/usage')).body.off, true, 'the server flags the route off');
  await ctx.sleep(300);
  ctx.assert.equal((await bar(ctx)).shown, false, 'no usage in the bar');

  // Numbers, from the stub: a plan with a model's own week, a meter per window (2026-12-03)
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB(ctx.fixture.chats[0].id) });
  await ctx.reload();
  await board();

  await ctx.waitFor(`document.querySelectorAll('#sbar .us .m').length === 3`, {
    what: 'the meters',
  });

  out.rest = await bar(ctx);
  ctx.assert.equal(out.rest.glyph, false, 'no glyph');

  ctx.assert.deepEqual(
    out.rest.meters,
    ['5H32%', 'W75%', 'F!95%'],
    "the session's, the week's and Fable's own week's, at the ink's !",
  );

  ctx.assert.match(
    out.rest.title,
    /Claude Code & Cowork credit: 12% used/,
    'a credit grant in the tooltip, not the bar',
  );

  ctx.assert.equal(out.rest.open, false, 'the panel out of sight');

  // Nothing tracked (2026-12-01, every kind off until turned on): no count on a card, no graph or projects in the panel,
  // and the way to turn them on — Settings › Usage, its switches off, the details off with the tokens
  await click();
  await ctx.waitFor(`!!document.querySelector('#sbar .upan .utrack')`, { what: 'what is not tracked' });

  out.untracked = await ctx.evaluate(
    `({ say: document.querySelector('#sbar .upan .utrack').textContent, graph: !!document.querySelector('#sbar .upan .ugraph'), projects: !!document.querySelector('#sbar .upan .uproj'), card: document.querySelector('#slist > .card[data-id="${ctx.fixture.chats[0].id}"] .otk')?.textContent })`,
  );

  ctx.assert.deepEqual(out.untracked, {
    say: 'Not tracked: plan usage over time, tokens per chat. Settings › Usage',
    graph: false,
    projects: false,
    card: '',
  });

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-track]').click()`);

  await ctx.waitFor(
    `document.querySelector('#settings').open && !document.querySelector('#spUsage').hidden && document.querySelector('#keptWord').textContent !== '…'`,
    {
      what: 'Settings › Usage',
    },
  );

  const pane = () =>
    ctx.evaluate(
      `({ on: ['#trackUsage', '#trackTokens', '#trackNames', '#trackProjects', '#trackModel'].map(sel => document.querySelector(sel).checked), subOff: ['#trackNames', '#trackProjects', '#trackModel'].map(sel => (box => box.closest('.srow').classList.contains('off') && box.disabled)(document.querySelector(sel))), poll: (row => ({ sub: row.classList.contains('sub'), under: row.previousElementSibling?.querySelector('input.sw')?.id, off: row.classList.contains('off') || document.querySelector('#usagePoll').disabled, say: row.querySelector('small').textContent }))(document.querySelector('#usagePoll').closest('.srow')), kept: document.querySelector('#keptWord').textContent })`,
    );

  out.paneOff = await pane();

  // how it is kept (2026-12-01): an SQLite file, its folder a link the editor opens, as a path is on the board
  out.dbLink = await ctx.evaluate(
    `(a => ({ text: a.textContent, href: a.getAttribute('href'), title: a.title, foot: a.closest('.sgf').textContent }))(document.querySelector('#dbDir'))`,
  );

  const db = (await ctx.server.api('api/tracking')).body.db;

  ctx.assert.equal(out.dbLink.text, db.shown, 'the folder, as the server says it');
  ctx.assert.equal(out.dbLink.href, `vscode://file${encodeURI(db.dir)}`, 'opened in the editor');
  ctx.assert.equal(out.dbLink.title, `Opens the folder in VS Code: ${db.file}`);

  ctx.assert.match(
    out.dbLink.foot,
    /On, what they keep is saved on this computer in an SQLite database, board\.db, in /,
  );

  // found by what it is kept in (2026-12-01): the Kept row answers a search for the database
  out.dbFound = await ctx.evaluate(
    `(q => { q.value = 'sqlite'; q.dispatchEvent(new Event('input')); const found = !document.querySelector('#keptRow').classList.contains('nomatch'); q.value = ''; q.dispatchEvent(new Event('input')); return found; })(document.querySelector('#sq'))`,
  );

  ctx.assert.equal(out.dbFound, true, "a search for 'sqlite' finds the Kept row");

  ctx.assert.deepEqual(out.paneOff, {
    on: [false, false, false, false, false],
    subOff: [true, true, true],
    // how often to ask (2026-12-01): under the plan usage, and never off with it — it paces the status bar's limits too
    poll: { sub: true, under: 'trackUsage', off: false, say: 'How often the board asks Claude for your limits' },
    kept: 'Nothing kept',
  });

  await ctx.shot(
    '0-settings-usage',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top, width: r.width, height: Math.min(r.height, 520) }))(document.querySelector('#settings').getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.querySelector('#trackUsage').click(); document.querySelector('#trackTokens').click()`);

  await ctx.waitFor(
    `!['#trackNames', '#trackProjects', '#trackModel'].some(sel => document.querySelector(sel).closest('.srow').classList.contains('off'))`,
    { what: 'the details open' },
  );

  ctx.assert.deepEqual((await pane()).on, [true, true, false, false, false]);

  ctx.assert.equal(
    (await pane()).poll.say,
    "How often the board asks Claude for your limits, and the graph's points",
    'the plan usage kept: the interval is its points too',
  );

  const tracked = async () => (await ctx.server.api('api/tracking')).body.tracking;

  for (let tries = 0; tries < 50 && !(await tracked())?.tokens; tries++) await ctx.sleep(100);

  ctx.assert.deepEqual(
    await tracked(),
    { usage: true, credits: false, tokens: true, names: false, projects: false, model: false },
    'the server has them: the setting is its own',
  );

  // how often to ask (2026-12-01): 2 minutes at first; another chosen is the server's, and the graph says it
  ctx.assert.equal(await ctx.evaluate(`document.querySelector('#usagePoll').value`), '2');

  await ctx.evaluate(
    `(s => { s.value = '5'; s.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#usagePoll'))`,
  );

  for (let tries = 0; tries < 50 && (await ctx.server.api('api/tracking')).body.poll !== 5; tries++) {
    await ctx.sleep(100);
  }

  ctx.assert.equal((await ctx.server.api('api/tracking')).body.poll, 5, 'the server holds the interval');

  // a switch turned off asks first when it kept something (2026-12-01): held on, the row says what goes; nothing kept,
  // off at once
  const kept = async () => (await ctx.server.api('api/tracking')).body.kept;
  const lead = ctx.fixture.chats[0];

  appendFileSync(
    lead.file,
    `${JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), cwd: lead.cwd, sessionId: lead.id, message: { id: 'msg_counted', role: 'assistant', model: 'fixture-1', content: [{ type: 'text', text: 'ok' }], usage: { input_tokens: 1, output_tokens: 2 } } })}\n`,
  );

  for (let tries = 0; tries < 100 && !(await kept()).replies; tries++) await ctx.sleep(100);
  ctx.assert.ok((await kept()).replies > 0, "the fixture's replies counted");

  const sure = () =>
    ctx.evaluate(
      `(s => ({ shown: !s.hidden, row: s.closest('.srow').querySelector('input.sw').id, say: s.querySelector('span').textContent, keys: document.activeElement.id, on: ['#trackUsage', '#trackTokens', '#trackNames', '#trackProjects', '#trackModel'].map(sel => document.querySelector(sel).checked) }))(document.querySelector('#trackSure'))`,
    );

  await ctx.evaluate(`document.querySelector('#trackTokens').click()`);
  await ctx.waitFor(`!document.querySelector('#trackSure').hidden`, { what: 'the yes asked' });
  out.tokensOff = await sure();
  ctx.assert.equal(out.tokensOff.row, 'trackTokens', 'under its own switch');
  ctx.assert.match(out.tokensOff.say, /^Turning it off deletes the token counts of [\d,]+ repl(y|ies)\.$/);

  ctx.assert.deepEqual(
    [out.tokensOff.on, out.tokensOff.keys],
    [[true, true, false, false, false], 'trackNo'],
    'held on',
  );

  ctx.assert.equal((await tracked()).tokens, true, 'nothing sent yet');

  await ctx.shot(
    '0-settings-usage-sure',
    await ctx.evaluate(
      `(r => ({ x: r.left, y: r.top, width: r.width, height: Math.min(r.height, 520) }))(document.querySelector('#settings').getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.querySelector('#trackNo').click()`);
  out.tokensKept = await sure();
  ctx.assert.deepEqual([out.tokensKept.shown, out.tokensKept.on[1], out.tokensKept.keys], [false, true, 'trackTokens']);
  ctx.assert.equal((await tracked()).tokens, true, 'kept on');

  // a chat's name: on, kept, off — asked, and on a yes its names deleted
  await ctx.evaluate(`document.querySelector('#trackNames').click()`);
  for (let tries = 0; tries < 100 && !(await kept()).names; tries++) await ctx.sleep(100);
  await ctx.evaluate(`document.querySelector('#trackNames').click()`);
  await ctx.waitFor(`!document.querySelector('#trackSure').hidden`, { what: 'the names asked' });
  out.namesOff = await sure();
  ctx.assert.equal(out.namesOff.row, 'trackNames');
  ctx.assert.match(out.namesOff.say, /^Turning it off deletes [\d,]+ (chat's name|chats' names)\.$/);
  await ctx.evaluate(`document.querySelector('#trackYes').click()`);
  for (let tries = 0; tries < 50 && (await tracked()).names; tries++) await ctx.sleep(100);
  ctx.assert.equal((await tracked()).names, false, 'off on the yes');
  ctx.assert.equal((await kept()).names, 0, 'its names deleted');

  // a reply's model (back, 2026-12-01): on, filled in for the replies kept already; off, asked, and on a yes deleted
  await ctx.evaluate(`document.querySelector('#trackModel').click()`);
  for (let tries = 0; tries < 100 && !(await kept()).models; tries++) await ctx.sleep(100);
  ctx.assert.ok((await kept()).models > 0, "the kept reply's model filled in");
  await ctx.evaluate(`document.querySelector('#trackModel').click()`);
  await ctx.waitFor(`!document.querySelector('#trackSure').hidden`, { what: 'the models asked' });
  out.modelOff = await sure();
  ctx.assert.equal(out.modelOff.row, 'trackModel');
  ctx.assert.match(out.modelOff.say, /^Turning it off deletes the model of [\d,]+ repl(y|ies)\.$/);
  await ctx.evaluate(`document.querySelector('#trackYes').click()`);
  for (let tries = 0; tries < 50 && (await tracked()).model; tries++) await ctx.sleep(100);

  ctx.assert.deepEqual(
    [(await tracked()).model, (await kept()).models],
    [false, 0],
    'off on the yes, its models deleted',
  );

  ctx.assert.ok((await kept()).replies > 0, 'the counts kept');

  // the tokens off take their details with them (2026-12-01): unticked at the yes, the server's too; on again, each
  // detail off till asked for
  await ctx.evaluate(`document.querySelector('#trackNames').click(); document.querySelector('#trackModel').click()`);

  for (let tries = 0; tries < 50; tries++) {
    const now = await tracked();

    if (now.names && now.model) break;
    await ctx.sleep(100);
  }

  // a save refused (2026-12-01): the tokens back on, and their details with them — as the server still has them
  await ctx.evaluate(
    `(real => { window.fetch = (u, o) => { if (String(u).includes('/api/tracking') && o?.method === 'PUT') { window.fetch = real; return Promise.resolve(new Response(JSON.stringify({ error: 'refused here' }), { status: 500, headers: { 'content-type': 'application/json' } })); } return real(u, o); }; })(window.fetch)`,
  );

  await ctx.evaluate(`document.querySelector('#trackTokens').click()`);
  await ctx.waitFor(`!document.querySelector('#trackSure').hidden`, { what: 'the tokens asked' });
  await ctx.evaluate(`document.querySelector('#trackYes').click()`);
  await ctx.waitFor(`document.querySelector('#trackTokens').checked`, { what: 'the tokens back on' });
  out.tokensRefused = (await pane()).on;
  ctx.assert.deepEqual(out.tokensRefused, [true, true, true, false, true], 'the details back as they were');
  ctx.assert.equal((await tracked()).names, true, 'the server never heard');

  await ctx.evaluate(`document.querySelector('#trackTokens').click()`);
  await ctx.waitFor(`!document.querySelector('#trackSure').hidden`, { what: 'the tokens asked' });
  await ctx.evaluate(`document.querySelector('#trackYes').click()`);
  out.tokensGone = (await pane()).on;

  ctx.assert.deepEqual(
    out.tokensGone,
    [true, false, false, false, false],
    'the details unticked with it, at the click',
  );

  for (let tries = 0; tries < 50 && (await tracked()).tokens; tries++) await ctx.sleep(100);

  ctx.assert.deepEqual(
    await tracked(),
    { usage: true, credits: false, tokens: false, names: false, projects: false, model: false },
    'the server has them off',
  );

  await ctx.evaluate(`document.querySelector('#trackTokens').click()`);
  for (let tries = 0; tries < 50 && !(await tracked()).tokens; tries++) await ctx.sleep(100);

  ctx.assert.deepEqual(
    await tracked(),
    { usage: true, credits: false, tokens: true, names: false, projects: false, model: false },
    'on again: each detail off till asked for',
  );

  ctx.assert.deepEqual((await pane()).on, [true, true, false, false, false]);

  // the plan usage kept no point here (its answers are the page's stub): off at once, no question; then on again
  await ctx.evaluate(`document.querySelector('#trackUsage').click()`);
  for (let tries = 0; tries < 50 && (await tracked()).usage; tries++) await ctx.sleep(100);
  ctx.assert.deepEqual([(await tracked()).usage, (await sure()).shown], [false, false], 'nothing kept, nothing asked');
  await ctx.evaluate(`document.querySelector('#trackUsage').click()`);
  for (let tries = 0; tries < 50 && !(await tracked()).usage; tries++) await ctx.sleep(100);
  ctx.assert.equal((await tracked()).usage, true);

  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // The card's tokens this week, in + out as the panel's (2026-12-02), from /api/tokens, written after the render
  const first = ctx.fixture.chats[0].id;

  await ctx.waitFor(
    `document.querySelector('#slist > .card[data-id="${first}"] .otk')?.textContent === '102k tokens'`,
    {
      what: "the card's tokens",
    },
  );

  out.card = await ctx.evaluate(
    `(el => ({ text: el.textContent, tip: el.title, shown: getComputedStyle(el).display }))(document.querySelector('#slist > .card[data-id="${first}"] .otk'))`,
  );

  ctx.assert.match(
    out.card.tip,
    /102,355 tokens, in \+ out — input 90 · output 102,265 · cache writes 465,643 · cache reads 7,179,079/,
  );

  out.cardHidden = await ctx.evaluate(
    `(s => { s.dataset.hide = (s.dataset.hide + ' tokens').trim(); const shown = getComputedStyle(document.querySelector('#slist > .card[data-id="${first}"] .otk')).display; s.dataset.hide = s.dataset.hide.replace(/ ?tokens$/, ''); return shown; })(document.querySelector('#sessions'))`,
  );

  ctx.assert.equal(out.cardHidden, 'none', 'a card part: Settings › Chat list hides it');

  // A click: the panel over the bar
  await click();
  await ctx.waitFor(`document.querySelectorAll('#sbar .sbpanel .uw').length === 4`, { what: 'four rows' });
  out.panel = await bar(ctx);

  ctx.assert.deepEqual(out.panel.verdict, [
    'Ahead of pace.',
    out.panel.verdict[1]?.startsWith('Fable’s week is at 95%. It resets ')
      ? out.panel.verdict[1]
      : 'Fable’s week is at 95%. It resets …',
  ]);

  ctx.assert.deepEqual(
    out.panel.rows.map(row => [row.label, row.pct]),
    [
      ['session', '32%'],
      ['week · all models', '75%'],
      ['week · Fable', '!95%'],
      ['Claude Code & Cowork credit', '12%'],
    ],
    'the session first, a grant last',
  );

  ctx.assert.deepEqual(
    out.panel.rows.map(row => row.colour),
    ['var(--spend)', 'var(--spend)', 'var(--ink)', 'var(--spend)'],
    "orange, the ink from 90: red is for asking (round XIX's S3)",
  );

  // 1 h left of five, 84 h of seven days: the clocks at 80 % and half way; a credit grant has no clock
  ctx.assert.deepEqual(
    out.panel.rows.map(row => row.tick),
    [80, 50, 50, null],
  );

  ctx.assert.deepEqual(
    out.panel.rows.map(row => row.gone),
    ['even pace 80%', 'even pace 50%', 'even pace 50%', ''],
  );

  // the tick and its words at one x whatever the number's digits (2026-12-06): 7 %, 100 % and 42 % tried in place,
  // then put back
  out.paceTicks = await ctx.evaluate(`(() => {
    const nums = [...document.querySelectorAll('#sbar .sbpanel .uw .l3 .upn')], was = nums.map(num => num.textContent);
    const ticks = () => [...document.querySelectorAll('#sbar .sbpanel .uw .l3 .upk')].map(tick => Math.round(tick.getBoundingClientRect().left * 10) / 10);
    const before = ticks();
    ['7%', '100%', '42%'].forEach((text, at) => (nums[at].textContent = text));
    const after = ticks();
    nums.forEach((num, at) => (num.textContent = was[at]));
    return { before, after };
  })()`);

  ctx.assert.equal(out.paceTicks.before.length, 3, 'three rows with an even pace');

  ctx.assert.equal(
    new Set([...out.paceTicks.before, ...out.paceTicks.after]).size,
    1,
    `the even pace's tick at one x, one digit to three: ${JSON.stringify(out.paceTicks)}`,
  );

  // an hour on, said to the nearest minute (2026-12-01): up to half a minute either side, so 1h 0m or 59m
  ctx.assert.match(out.panel.rows[0].reset, /^resets \d\d:\d\d · in (1h 0m|59m)$/);
  ctx.assert.equal(out.panel.rows[3].reset, 'runs out, no reset');

  // the graph: the lead's window first; the session's polls on its tab — two joined stretches, a lone poll a dot
  ctx.assert.deepEqual(out.panel.tabs[2], ['limits:weekly_scoped:Fable', 'true'], 'the verdict’s window');
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="five_hour"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#sbar .upan [data-ug="five_hour"]')?.getAttribute('aria-pressed') === 'true'`,
    { what: 'the session tab' },
  );

  out.graph = (await bar(ctx)).graph;
  ctx.assert.equal(out.graph.even, true, 'the even pace');
  ctx.assert.equal((out.graph.d.match(/M/g) || []).length, 3, `a stroke after each gap: ${out.graph.d}`);
  ctx.assert.equal(out.graph.dots, 1, 'a poll joined to nothing on either side is a dot');
  // the window's start a point of its own at 0 (2026-12-03), not a poll; the lead-in from it dotted, then each gap
  ctx.assert.equal(out.graph.zero, true, 'the session’s start, a point at 0');
  ctx.assert.match(out.graph.gap, /^M4 84\.0L/, `the lead-in from 0 at the start: ${out.graph.gap}`);

  ctx.assert.equal(
    (out.graph.gap.match(/M/g) || []).length,
    3,
    `the lead-in, then each gap dotted to the next poll: ${out.graph.gap}`,
  );

  // a run of polls alike (2026-12-01): the polls between its ends were not kept — hovered anywhere on it, its span and
  // its number, the run lit
  out.runHover = await ctx.evaluate(`(() => {
    const svg = document.querySelector('#sbar .upan .ugr'), box = svg.getBoundingClientRect();
    const xs = [...svg.querySelector('.ln').getAttribute('d').matchAll(/[ML]([\\d.]+) /g)].map(found => +found[1]);
    svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: box.left + ((xs[2] + xs[3]) / 2) * box.width / 320, clientY: box.top + box.height / 2 }));
    return { said: document.querySelector('#sbar .upan .uhov')?.textContent || null, lit: !!svg.querySelector('.uhv .span'), ring: !!svg.querySelector('.uhv circle') };
  })()`);

  ctx.assert.match(
    out.runHover.said,
    /^Today \d\d:\d\d–\d\d:\d\d · 18%$/,
    'the run of 18 %, from its first poll to its last',
  );

  ctx.assert.deepEqual([out.runHover.lit, out.runHover.ring], [true, false], 'the run lit, no one poll ringed');
  await ctx.evaluate(`document.querySelector('#sbar').dispatchEvent(new PointerEvent('pointerleave'))`);
  ctx.assert.equal(out.graph.end, true, 'the last poll marked');

  // a control of the panel keeps the keys while the bar redraws its machine numbers (2026-12-01, the review: the
  // panel was the bar's markup, rebuilt every 3 s, and the ‹ lost its focus)
  await ctx.waitFor(`!document.querySelector('#sbar .upan [data-ugs="1"]').disabled`, {
    what: 'a past session to step to',
  });

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugs="1"]').focus()`);
  const sbRight = await ctx.evaluate(`document.querySelector('#sbRight').innerHTML`);

  await ctx.waitFor(`document.querySelector('#sbRight').innerHTML !== ${JSON.stringify(sbRight)}`, {
    what: 'the bar redrawn',
    timeout: 12000,
  });

  ctx.assert.equal(
    await ctx.evaluate(`document.activeElement?.getAttribute('data-ugs')`),
    '1',
    'the ‹ has the keys still',
  );

  // ‹ the session before, from the database's history; › back to now
  out.graphNow = await ctx.evaluate(
    `[document.querySelector('#sbar .upan .ugn .ugw').textContent, document.querySelector('#sbar .upan .ugc').textContent]`,
  );

  ctx.assert.deepEqual(
    out.graphNow,
    ['now', '8 points · a poll every 5 min, a run kept as its ends'],
    'what the count counts',
  );

  await ctx.waitFor(`!document.querySelector('#sbar .upan [data-ugs="1"]').disabled`, {
    what: 'a past session to step to',
  });

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugs="1"]').click()`);

  await ctx.waitFor(`document.querySelector('#sbar .upan .ugn .ugw')?.textContent !== 'now'`, {
    what: 'the session before',
  });

  out.graphBefore = await ctx.evaluate(
    `({ span: document.querySelector('#sbar .upan .ugn .ugw').textContent, count: document.querySelector('#sbar .upan .ugc').textContent, d: document.querySelector('#sbar .upan .ugr .ln')?.getAttribute('d') || '', now: !!document.querySelector('#sbar .upan .ugr .now'), older: document.querySelector('#sbar .upan [data-ugs="1"]').disabled })`,
  );

  ctx.assert.match(out.graphBefore.span, /^\w{3} \d\d:\d\d–\d\d:\d\d$/, 'its day and its five hours');
  ctx.assert.equal(out.graphBefore.count, '3 points · a poll every 5 min, a run kept as its ends · ended at 41%');
  ctx.assert.equal((out.graphBefore.d.match(/L/g) || []).length, 2, 'its own line');
  ctx.assert.equal(out.graphBefore.now, false, 'no now in a window that is over');
  ctx.assert.equal(out.graphBefore.older, true, 'nothing kept before it');
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugs="-1"]').click()`);
  await ctx.waitFor(`document.querySelector('#sbar .upan .ugn .ugw')?.textContent === 'now'`, { what: 'back to now' });

  // The session's time, a click (2026-12-02; every paced window's): "now" — its start to now, the default — or its
  // whole, to its reset; the axis' right end says which
  const sessionView = () =>
    ctx.evaluate(
      `(when => [when.tagName, when.textContent, document.querySelector('#sbar .upan .ugr text[y="97"][text-anchor="end"]').textContent, !!document.querySelector('#sbar .upan .ugr .now')])(document.querySelector('#sbar .upan .ugn .ugw'))`,
    );

  ctx.assert.deepEqual(await sessionView(), ['BUTTON', 'now', 'now', false], 'so far: up to now');
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugspan]').click()`);

  await ctx.waitFor(`document.querySelector('#sbar .upan .ugn .ugw')?.textContent === 'whole session'`, {
    what: 'the whole session',
  });

  out.sessionWhole = await sessionView();
  ctx.assert.match(out.sessionWhole[2], /^\d\d:\d\d$/, 'to its reset');
  ctx.assert.equal(out.sessionWhole[3], true, 'the clock a line across it');
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugspan]').click()`);
  await ctx.waitFor(`document.querySelector('#sbar .upan .ugn .ugw')?.textContent === 'now'`, { what: 'now again' });

  // The line's colour by its height (2026-12-02), as a row's bar by its percent: Fable's week went from 60 % past 90 %,
  // so its line steps from the spend's orange to the ink at the 90 % height; its last poll, at 95 %, a dot in the ink
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="limits:weekly_scoped:Fable"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#sbar .upan [data-ug="limits:weekly_scoped:Fable"]')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('#sbar .upan .ugr .ln')`,
    {
      what: "Fable's week",
    },
  );

  out.inks = await ctx.evaluate(`(svg => ({
    stops: [...svg.querySelectorAll('#ugk stop')].map(stop => [stop.getAttribute('offset'), stop.style.stopColor]),
    line: svg.querySelector('.ln').getAttribute('style'),
    end: svg.querySelector('.end').getAttribute('style'),
    bar: [...document.querySelectorAll('#sbar .upan .uw')].find(row => row.querySelector('.n').textContent === 'week · Fable').querySelector('.ubar i').style.getPropertyValue('--u'),
  }))(document.querySelector('#sbar .upan .ugr'))`);

  ctx.assert.deepEqual(
    out.inks.stops,
    [
      ['0', 'var(--ink)'],
      ['0.1000', 'var(--ink)'],
      ['0.1000', 'var(--spend)'],
      ['1', 'var(--spend)'],
    ],
    'the ink above the 90 % height, the orange below',
  );

  ctx.assert.deepEqual(
    [out.inks.line, out.inks.end, out.inks.bar],
    ['--u:url(#ugk)', '--u:var(--ink)', 'var(--ink)'],
    "the line by its height; its last poll and the row's bar, at 95 %, in the ink",
  );

  await ctx.shot(
    '1g-inks',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }))(document.querySelector('#sbar .upan .ugraph').getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="five_hour"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#sbar .upan [data-ug="five_hour"]')?.getAttribute('aria-pressed') === 'true'`,
    {
      what: 'the session again',
    },
  );

  // Turned off, the usage kept is deleted on the server (2026-12-02): the page drops its copies — the graph's points,
  // the windows that are over — and asks again; turned back on, the windows over are asked for anew, not drawn from a
  // copy the server no longer has
  out.dropped = await ctx.evaluate(`({ asks: window.__usage.calls, hist: window.__usage.hist })`);

  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usage: false }),
  });

  await ctx.waitFor(`!document.querySelector('#sbar .upan .ugraph') && window.__usage.calls > ${out.dropped.asks}`, {
    what: 'the graph gone, the usage asked again',
  });

  await ctx.server.api('api/tracking', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ usage: true }),
  });

  await ctx.waitFor(`!!document.querySelector('#sbar .upan .ugraph') && window.__usage.hist > ${out.dropped.hist}`, {
    what: 'the graph back, its windows over asked for anew',
  });

  ctx.assert.deepEqual(out.panel.products, {
    left: '25% left',
    legend: ['Claude Code 59%', 'Chats 0', 'Cowork 16%', 'Other 0'],
  });

  // the projects (2026-12-01, a line each by tokens, in + out): this chat's project, and a chat the board does not hold
  // apart, under the project the database kept for it; the last line the whole table's
  ctx.assert.deepEqual(
    out.panel.projects.map(row => row[1]),
    ['102k', '5'],
    `by tokens: ${JSON.stringify(out.panel.projects)}`,
  );

  ctx.assert.equal(out.panel.projects[1][0], 'gone-repo');
  ctx.assert.equal(out.panel.more, 'all 2 chats›', 'every chat a click away, though all fit');

  // a line opened: its chats alone, and on each amount's hover the four counts; another opened closes it
  const opened = () =>
    ctx.evaluate(
      `[...document.querySelectorAll('#sbar .upan .uopen')].map(open => [open.previousElementSibling.querySelector('.v').title, ...[...open.children].map(row => row.textContent + ' | ' + row.querySelector('.v')?.title)])`,
    );

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-uopen="/tmp/gone-repo"]').click()`);
  await ctx.waitFor(`!!document.querySelector('#sbar .upan .uopen')`, { what: 'the project opened' });

  ctx.assert.deepEqual(await opened(), [
    ['in 1 · out 4 · write 2 · read 3', 'A chat long gone5 | in 1 · out 4 · write 2 · read 3'],
  ]);

  await ctx.evaluate(`document.querySelector('#sbar .upan .upr').click()`);
  await ctx.waitFor(`document.querySelector('#sbar .upan .upr').getAttribute('aria-expanded') === 'true'`);

  ctx.assert.deepEqual(
    (await opened()).map(open => open[0]),
    ['in 90 · out 102k · write 466k · read 7.2M'],
    'one at a time',
  );

  await ctx.evaluate(`document.querySelector('#sbar .upan .upr').click()`);
  await ctx.waitFor(`!document.querySelector('#sbar .upan .uopen')`, { what: 'the project closed' });

  ctx.assert.equal(out.panel.credits, 'Usage credits offClaude waits at a limit');

  ctx.assert.ok(
    await ctx.evaluate(
      `document.querySelector('#sbar .sbpanel').getBoundingClientRect().bottom <= document.querySelector('#sbar').getBoundingClientRect().top`,
    ),
    'over the bar',
  );

  await ctx.shot(
    '1-panel',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 50 }))(document.querySelector('#sbar .sbpanel').getBoundingClientRect())`,
    ),
  );

  await click();
  ctx.assert.equal((await bar(ctx)).open, false, 'a second click puts it away');
  await click();
  await ctx.evaluate(`document.querySelector('#slist').click()`);
  ctx.assert.equal((await bar(ctx)).open, false, 'a click elsewhere too');

  // A cap in money (2026-10-08): its meter alone, tagged $ (2026-12-06), and in its row the amounts, the month's clock ticked
  await ctx.evaluate(`sessionStorage.setItem('usageMode', 'cap')`);
  await ctx.reload();
  await board();

  await ctx.waitFor(`[...document.querySelectorAll('#sbar .us .m')].map(m => m.textContent).join() === '$45%'`, {
    what: 'the cap in the bar',
  });

  await click();

  await ctx.waitFor(`document.querySelectorAll('#sbar .sbpanel .uw').length === 2`, {
    what: 'its rows, and the grant',
  });

  out.cap = await bar(ctx);

  ctx.assert.deepEqual(
    [out.cap.glyph, out.cap.meters, out.cap.said],
    [false, ['$45%'], null],
    "caps alone: the fullest one's meter, tagged $ as extra usage's is",
  );

  ctx.assert.deepEqual(
    out.cap.rows.map(row => [row.label, row.pct]),
    [
      ['spend · this month', '45%'],
      ['Team credit', '40%'],
    ],
  );

  ctx.assert.ok(
    out.cap.rows[0].tick > 40 && out.cap.rows[0].tick < 60,
    `the month's clock about half way: ${out.cap.rows[0].tick}`,
  );

  ctx.assert.match(out.cap.rows[0].reset, /^\$225 of \$500 · resets /, 'what is spent of it, whole units from 100 up');
  ctx.assert.equal(out.cap.verdict[0], 'On pace.', '45% with about half the month gone');

  ctx.assert.match(out.cap.verdict[1], /^This month is at \$225 of \$500\. It resets /, 'in dollars');

  out.capGraph = await ctx.evaluate(
    `({ texts: [...document.querySelectorAll('#sbar .upan .ugr text')].map(t => t.textContent), tab: document.querySelector('#sbar .upan .ugt [aria-pressed="true"]')?.textContent, label: document.querySelector('#sbar .upan .ugr').getAttribute('aria-label') })`,
  );

  ctx.assert.equal(out.capGraph.tab, 'spend · this month');

  // the grant with no amount spent: at its percent, not on the floor (2026-12-01, the review)
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="wattle_ember"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#sbar .upan [data-ug="wattle_ember"]')?.getAttribute('aria-pressed') === 'true'`,
    { what: 'the grant tab' },
  );

  ctx.assert.equal(
    await ctx.evaluate(
      `Math.round(parseFloat(document.querySelector('#sbar .upan .ugr .end').getAttribute('cy')) * 10) / 10`,
    ),
    53.6,
    "40% of the graph's height (84 − 0.4 × 76), not its floor (84)",
  );

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="spend:monthly"]').click()`);

  ctx.assert.ok(
    out.capGraph.texts.includes('$500 cap') && out.capGraph.texts.includes('$225'),
    `the cap and what was spent: ${JSON.stringify(out.capGraph.texts)}`,
  );

  ctx.assert.match(out.capGraph.label, /\$225 of \$500 at the last/);

  await ctx.shot(
    '1b-cap',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }))(document.querySelector('#sbar .sbpanel').getBoundingClientRect())`,
    ),
  );

  // The review (2026-12-01): a month's cap resetting on 31 March began on February's last day, not on 3 March; a cap whose
  // period the board does not know has its row and no graph to draw against a clock it cannot say
  await ctx.evaluate(`document.querySelector('#slist').click(); sessionStorage.setItem('usageMode', 'edges')`);
  await ctx.reload();
  await board();
  await click();
  await ctx.waitFor(`document.querySelectorAll('#sbar .sbpanel .uw').length === 3`, { what: 'the caps, a row each' });

  out.edges = await ctx.evaluate(`(() => {
    const year = new Date().getUTCFullYear() + 1, feb = new Date(Date.UTC(year, 1, new Date(Date.UTC(year, 2, 0)).getUTCDate(), 12));
    return {
      tabs: [...document.querySelectorAll('#sbar .upan .ugt [data-ug]')].map(tab => tab.dataset.ug),
      label: document.querySelector('#sbar .upan .ugr')?.getAttribute('aria-label') || '',
      want: [feb.getDate(), feb.getMonth() + 1].map(num => String(num).padStart(2, '0')).join('-') + '-' + feb.getFullYear(),
      reset: document.querySelector('#sbar .upan .uw .l3 span')?.textContent || '',
      tip: document.querySelector('#sbar .upan .uw').title,
      at: new Date(Date.UTC(year, 2, 31, 12)).toLocaleString(),
    };
  })()`);

  ctx.assert.deepEqual(
    out.edges.tabs,
    ['spend:monthly', 'extra_usage'],
    'no graph for the period the board does not know',
  );

  ctx.assert.ok(out.edges.label.includes(`since ${out.edges.want}`), `from February's last day: ${out.edges.label}`);

  ctx.assert.ok(
    out.edges.tip.endsWith(`resets ${out.edges.at}`),
    `a reset just before the hour said on the hour: ${out.edges.tip}`,
  );

  // a week off or more (2026-12-06), the day and the days alone
  ctx.assert.match(out.edges.reset, /^\$25\.00 of \$500 · resets \d\d-\d\d-\d{4} · in \d+d$/);

  // Extra usage far under its cap (2026-12-01): drawn to $5, not $500 — its rise seen, the cap named above; the month's
  // cap, with an even pace to keep, stays drawn to its cap
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="extra_usage"]').click()`);

  await ctx.waitFor(
    `document.querySelector('#sbar .upan [data-ug="extra_usage"]')?.getAttribute('aria-pressed') === 'true'`,
    { what: 'the extra usage tab' },
  );

  out.fit = await ctx.evaluate(`(() => {
    const svg = document.querySelector('#sbar .upan .ugr'), cy = el => Math.round(parseFloat(el.getAttribute('cy')) * 10) / 10;
    return { texts: [...svg.querySelectorAll('text')].map(t => t.textContent), top: document.querySelector('#sbar .upan .ugtop')?.textContent || null, label: svg.getAttribute('aria-label'),
      end: cy(svg.querySelector('.end')), first: svg.querySelector('.ln').getAttribute('d').match(/^M[\\d.]+ ([\\d.]+)/)[1] };
  })()`);

  ctx.assert.ok(
    out.fit.top === '$5' && ['$500 cap, above', '$2.85'].every(text => out.fit.texts.includes(text)),
    `the top, the cap above it, the last: ${out.fit.top} ${JSON.stringify(out.fit.texts)}`,
  );

  ctx.assert.equal(out.fit.end, 40.7, '$2.85 of $5 high (84 − 0.57 × 76), not on the floor');
  ctx.assert.equal(out.fit.first, '69.9', '$0.93 of $5 (84 − 0.186 × 76)');
  ctx.assert.match(out.fit.label, /\$2\.85 of \$500 at the last, drawn to \$5$/);

  // hovered (2026-12-01): the poll nearest the pointer said — its day and minute, its number —, a ring on it; the
  // pointer gone, so is it
  const hover = at =>
    ctx.evaluate(`(() => {
      const svg = document.querySelector('#sbar .upan .ugr'), box = svg.getBoundingClientRect();
      svg.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: box.left + ${at} * box.width / 320, clientY: box.top + box.height / 2 }));
      const ring = svg.querySelector('.uhv circle');
      return { said: document.querySelector('#sbar .upan .uhov')?.textContent || null, cy: ring ? ring.getAttribute('cy') : null };
    })()`);

  out.hover = [await hover(4), await hover(316)];
  ctx.assert.match(out.hover[0].said, /^Today \d\d:\d\d · \$0\.93$/, 'the first poll, at the left edge');
  ctx.assert.match(out.hover[1].said, /^Today \d\d:\d\d · \$2\.85$/, 'the last, at the right');

  ctx.assert.deepEqual(
    out.hover.map(hovered => hovered.cy),
    ['69.9', '40.7'],
    'the ring on each',
  );

  await ctx.shot(
    '1d-hover',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }))(document.querySelector('#sbar .upan .ugraph').getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.querySelector('#sbar').dispatchEvent(new PointerEvent('pointerleave'))`);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelectorAll('#sbar .upan :is(.uhov, .uhv)').length`),
    0,
    'gone with the pointer',
  );

  await ctx.shot(
    '1c-fit',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }))(document.querySelector('#sbar .sbpanel').getBoundingClientRect())`,
    ),
  );

  // Extra usage with its month (2026-12-01, an Enterprise seat's: 00:00 UTC on the first, as documented), a day in of
  // thirty. Its view (2026-12-02): so far by default — its start to now, the height fitted to the pace where the clock
  // stands, $16.7, so $20 —; "now" a click to the whole month, drawn to its cap; the money a click to the height the
  // other way; both kept through a reload
  await ctx.evaluate(`document.querySelector('#slist').click(); sessionStorage.setItem('usageMode', 'month')`);
  await ctx.reload();
  await board();
  await click();
  await ctx.waitFor(`!!document.querySelector('#sbar .upan .ugr .even')`, { what: 'the month, paced' });

  const month = () =>
    ctx.evaluate(`(svg => ({
    when: document.querySelector('#sbar .upan .ugn .ugw').textContent,
    top: document.querySelector('#sbar .upan .ugtop')?.textContent || null,
    texts: [...svg.querySelectorAll('text')].map(text => text.textContent),
    even: ['x2', 'y2'].map(at => svg.querySelector('.even').getAttribute(at)),
    end: Math.round(parseFloat(svg.querySelector('.end').getAttribute('cy')) * 10) / 10,
    right: svg.querySelector('text[y="97"][text-anchor="end"]').textContent,
    row: document.querySelector('#sbar .upan .uw .l3').textContent,
  }))(document.querySelector('#sbar .upan .ugr'))`);

  out.month = await month();
  ctx.assert.deepEqual([out.month.when, out.month.top, out.month.right], ['now', '$20', 'now'], 'so far, fitted');

  ctx.assert.ok(
    ['$500 cap, above', 'even pace', '$2.85'].every(text => out.month.texts.includes(text)),
    `the cap named above: ${JSON.stringify(out.month.texts)}`,
  );

  // the pace to where the clock stands: $16.7 of $20 (84 − 0.833 × 76) — its start and reset said to the nearest minute
  // (2026-12-01), up to half a minute either side, so to a tenth
  ctx.assert.equal(out.month.even[0], '316', 'to the right edge: now');
  ctx.assert.ok(Math.abs(Number(out.month.even[1]) - 20.67) <= 0.1, `the pace's height now: ${out.month.even[1]}`);

  ctx.assert.equal(out.month.end, 73.2, '$2.85 of $20 (84 − 0.1425 × 76)');
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugspan]').click()`);

  await ctx.waitFor(`document.querySelector('#sbar .upan .ugn .ugw')?.textContent === 'whole month'`, {
    what: 'the whole month',
  });

  out.monthWhole = await month();

  ctx.assert.deepEqual(
    [out.monthWhole.top, out.monthWhole.even, out.monthWhole.end],
    ['$500 cap', ['316', '8'], 83.6],
    'the whole month, to its cap: the diagonal corner to corner, $2.85 of $500 (84 − 0.0057 × 76)',
  );

  ctx.assert.match(out.monthWhole.right, /^\d\d-\d\d-\d{4}$/, 'to its reset');
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ugfit]').click()`);

  await ctx.waitFor(`document.querySelector('#sbar .upan .ugtop')?.textContent === '$20'`, {
    what: 'the money fitted',
  });

  ctx.assert.deepEqual(
    (await month()).even,
    ['16.5', '8'],
    'the whole month fitted: the pace leaves its $20 top at 4 % of the month',
  );

  await ctx.reload();
  await board();
  await click();
  await ctx.waitFor(`!!document.querySelector('#sbar .upan .ugr .even')`, { what: 'the month again' });
  out.monthKept = await month();
  ctx.assert.deepEqual([out.monthKept.when, out.monthKept.top], ['whole month', '$20'], 'both kept through a reload');

  ctx.assert.match(
    out.month.row,
    /resets .*even pace 3%$/,
    `its row: when it resets, and its even pace: ${out.month.row}`,
  );

  await click();
  await ctx.evaluate(`sessionStorage.setItem('usageMode', 'edges')`);

  // Forty projects (2026-12-01, A and D of the design): eight lines, then the other thirty-two's output, which opens the
  // whole table — every project and chat, a word to filter by, any column to sort by
  await ctx.evaluate(`document.querySelector('#slist').click(); sessionStorage.setItem('tokMode', 'many')`);

  // four of them coloured in the setup: the bars and the table's swatches wear it, the rest the board's grey
  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      projects: Object.fromEntries(
        ['#c2573a', '#2f7d5b', '#3b6ea8', '#8a5cb0'].map((color, num) => [`project-0${num}`, { color }]),
      ),
    }),
  });

  await ctx.reload();
  await board();
  await click();

  await ctx.waitFor(`document.querySelectorAll('#sbar .upan .uproj .upr').length === 9`, {
    what: 'eight projects and the rest',
  });

  out.many = await bar(ctx);

  ctx.assert.deepEqual(
    out.many.projects.map(row => row[0]),
    [0, 1, 2, 3, 4, 5, 6, 7].map(num => `project-0${num}`),
    'the eight that wrote the most',
  );

  ctx.assert.equal(out.many.projects[0][1], '1.6M');

  out.manyHead = await ctx.evaluate(
    `(head => [head.firstElementChild.textContent, head.lastElementChild.textContent, head.lastElementChild.title])(document.querySelector('#sbar .upan .uproj .h'))`,
  );

  ctx.assert.match(out.manyHead[0], /^since \w{3} \d\d:\d\d$/, 'the since alone on the left');

  ctx.assert.deepEqual(
    out.manyHead.slice(1),
    ['tokens', "in + out: the input and output tokens, the cache's writes and reads aside"],
    "what the tokens are, on their title's hover",
  );

  ctx.assert.equal(out.many.more, '+32 projects21.2M ›', 'the rest, their tokens summed: 40 100 × (1 + … + 32)');

  out.bars = await ctx.evaluate(
    `[...document.querySelectorAll('#sbar .upan .upr:not(.more) .ushr i')].map(bar => [Math.round(parseFloat(bar.style.width)), bar.style.getPropertyValue('--repo')])`,
  );

  ctx.assert.deepEqual(
    out.bars.slice(0, 2).map(bar => bar[0]),
    [100, 98],
    "a share of the top project's",
  );

  ctx.assert.ok(
    out.bars.slice(0, 4).every(bar => bar[1] && bar[1] !== 'var(--nocolor)'),
    `in the setup's colour: ${JSON.stringify(out.bars)}`,
  );

  ctx.assert.equal(out.bars[4][1], 'var(--nocolor)', "none set: the board's grey");

  await ctx.evaluate(`document.querySelector('#sbar .upan .upr').click()`);
  await ctx.waitFor(`!!document.querySelector('#sbar .upan .uopen')`, { what: 'the first project opened' });

  ctx.assert.deepEqual(
    await ctx.evaluate(
      `(open => [open.previousElementSibling.querySelector('.v').title, open.querySelectorAll('.uch').length, open.children.length])(document.querySelector('#sbar .upan .uopen'))`,
    ),
    ['in 4k · out 1.6M · write 8.0M · read 400M', 4, 4],
    'every chat of it, not two',
  );

  await ctx.shot(
    '1e-many',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }))(document.querySelector('#sbar .sbpanel').getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-utable]').click()`);

  await ctx.waitFor(`document.querySelector('#utable').open && !!document.querySelector('#utbody .utr.p')`, {
    what: 'the whole table',
  });

  const table = () =>
    ctx.evaluate(`(body => ({
      projects: [...body.querySelectorAll('.utr.p')].map(row => row.firstElementChild.textContent),
      chats: body.querySelectorAll('.utr.c').length,
      first: [...(body.querySelector('.utr.p')?.children || [])].slice(1, 6).map(cell => cell.textContent),
      sorted: body.querySelector('.uth [aria-pressed="true"]')?.textContent || null,
      said: document.querySelector('#utsum').textContent,
      none: body.querySelector('.none')?.textContent || null,
    }))(document.querySelector('#utbody'))`);

  const filter = words =>
    ctx.evaluate(
      `(box => { box.value = ${JSON.stringify(words)}; box.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector('#utq'))`,
    );

  out.table = await table();
  ctx.assert.deepEqual([out.table.projects.length, out.table.chats], [40, 160], 'every project and chat');
  ctx.assert.deepEqual([out.table.projects[0], out.table.sorted], ['project-00', 'Tokens ↓'], "the panel's order");
  ctx.assert.deepEqual(out.table.first, ['4k', '8.0M', '400M', '1.6M', '1.6M'], 'the four counts, then in + out');
  ctx.assert.match(out.table.said, /^40 projects · 160 chats · since \w{3} \d\d:\d\d$/);

  ctx.assert.equal(
    await ctx.evaluate(`document.querySelector('#utbody .utr.p .usw').style.getPropertyValue('--repo')`),
    out.bars[0][1],
    "the table's swatch, the panel's colour",
  );

  await ctx.settle();

  await ctx.shot(
    '1f-table',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }))(document.querySelector('#utable').getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.querySelector('#utbody [data-usort="tokens"]').click()`);
  out.tableUp = await table();
  ctx.assert.deepEqual([out.tableUp.projects[0], out.tableUp.sorted], ['project-39', 'Tokens ↑'], 'again: least first');
  await ctx.evaluate(`document.querySelector('#utbody [data-usort="read"]').click()`);
  out.tableRead = await table();

  ctx.assert.deepEqual(
    [out.tableRead.projects[0], out.tableRead.sorted],
    ['project-00', 'Read ↓'],
    'another: most first',
  );

  await ctx.evaluate(`document.querySelector('#utbody [data-usort="name"]').click()`);
  ctx.assert.equal((await table()).sorted, 'Project · chat ↑', 'a name a to z first');

  await filter('project-1');
  out.tableFound = await table();

  ctx.assert.deepEqual(
    [out.tableFound.projects.length, out.tableFound.chats, out.tableFound.projects[0]],
    [10, 40, 'project-10'],
    "a project's name keeps all its chats",
  );

  ctx.assert.match(out.tableFound.said, / · 10 projects and 40 chats match$/);
  await filter('chat 3 of project 25');

  ctx.assert.deepEqual(
    (({ projects, chats }) => [projects, chats])(await table()),
    [['project-25'], 1],
    "a chat's title just it, under its project",
  );

  await filter('nothing like it');
  ctx.assert.equal((await table()).none, 'no project or chat matches');

  // The tokens turned off elsewhere with the table open (2026-12-02): it keeps nothing the server deleted; on again as
  // they were, its rows come back
  const putTracking = body =>
    ctx.evaluate(
      `fetch('/api/tracking', { method: 'PUT', headers: { 'content-type': 'application/json', 'x-peix-key': window.PEIX_KEY }, body: ${JSON.stringify(JSON.stringify(body))} }).then(r => r.json()).then(d => d.tracking)`,
    );

  const switches = await ctx.evaluate(
    `fetch('/api/tracking', { headers: { 'x-peix-key': window.PEIX_KEY } }).then(r => r.json()).then(d => d.tracking)`,
  );

  await putTracking({ tokens: false });

  await ctx.waitFor(`document.querySelector('#utbody .none')?.textContent === 'not kept: Tokens per chat is off'`, {
    what: 'the open table emptied by the tokens off elsewhere',
  });

  ctx.assert.equal(await ctx.evaluate(`document.querySelectorAll('#utbody .utr').length`), 0, 'no row left');
  ctx.assert.deepEqual(await putTracking(switches), switches, 'the switches as they were');
  await filter('');
  await ctx.waitFor(`!!document.querySelector('#utbody .utr.p')`, { what: 'the rows back with the tokens' });
  await ctx.evaluate(`document.querySelector('#utClose').click()`);
  await ctx.waitFor(`!document.querySelector('#utable').open`, { what: 'the table closed' });

  // Nine projects (2026-12-02): one past the eight, "+1 project", and the table says one of each in words
  await ctx.evaluate(`document.querySelector('#slist').click(); sessionStorage.setItem('tokCount', '9')`);
  await ctx.reload();
  await board();
  await click();

  await ctx.waitFor(`document.querySelectorAll('#sbar .upan .uproj .upr').length === 9`, {
    what: 'eight projects and the one more',
  });

  ctx.assert.equal((await bar(ctx)).more, '+1 project1.3M ›', 'one project, said as one');
  await ctx.evaluate(`document.querySelector('#sbar .upan [data-utable]').click()`);
  await ctx.waitFor(`document.querySelector('#utable').open && !!document.querySelector('#utbody .utr.p')`);
  await filter('project-08');

  ctx.assert.match(
    await ctx.evaluate(`document.querySelector('#utsum').textContent`),
    /^9 projects · 36 chats · since \w{3} \d\d:\d\d · 1 project and 4 chats match$/,
  );

  await ctx.evaluate(`document.querySelector('#utClose').click()`);

  await ctx.evaluate(
    `document.querySelector('#slist').click(); sessionStorage.removeItem('usageMode'); sessionStorage.removeItem('tokMode'); sessionStorage.removeItem('tokCount')`,
  );

  await ctx.reload();
  await board();
  await ctx.waitFor(`document.querySelectorAll('#sbar .us .m').length === 3`, { what: 'the windows back' });

  // A failure once there are numbers: kept, dimmed, the error said. An interval on (5 minutes, chosen above) and back into
  // view is due.
  await ctx.evaluate(
    `sessionStorage.setItem('usageMode', 'fail'); { const real = Date.now; Date.now = () => real() + 6 * 60e3; } document.dispatchEvent(new Event('visibilitychange'))`,
  );

  await ctx.waitFor(`document.querySelector('#sbar .us')?.classList.contains('stale')`, {
    what: 'the usage marked stale',
  });

  await click();
  out.stale = await bar(ctx);
  ctx.assert.deepEqual(out.stale.meters, ['5H32%', 'W75%', 'F!95%'], 'the last numbers stay');
  ctx.assert.match(out.stale.title, /keychain access refused/, 'the error on hover');
  ctx.assert.match(out.stale.head, /^kept from \d\d:\d\d$/);
  ctx.assert.match(out.stale.err, /keychain access refused/, 'and said in the panel');
  await click();

  // A failure with no numbers yet is a sentence
  await ctx.reload();
  await board();

  await ctx.waitFor(`(document.querySelector('#sbar .us .unote')?.textContent || '').includes('keychain')`, {
    what: 'the error in the bar',
  });

  out.none = await bar(ctx);
  ctx.assert.match(out.none.note, /keychain access refused/);

  await ctx.shot(
    '2-error',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.right - 700), y: Math.max(0, r.top - 20), width: 700, height: 60 }))(document.querySelector('#sbar').getBoundingClientRect())`,
    ),
  );

  // Rate limited (2026-12-01): the server answers its last numbers through a 429, and a page loaded meanwhile — a restart
  // reloads every page — draws them dimmed, never the error alone; the panel says when the server asks again
  await ctx.evaluate(`sessionStorage.setItem('usageMode', 'limited')`);
  await ctx.reload();
  await board();

  await ctx.waitFor(`document.querySelector('#sbar .us')?.classList.contains('stale')`, {
    what: 'the kept numbers, dimmed',
  });

  await click();
  out.limited = await bar(ctx);
  ctx.assert.deepEqual(out.limited.meters, ['5H32%', 'W75%', 'F!95%'], 'the numbers, not a sentence');

  ctx.assert.match(
    out.limited.title,
    /Rate limited\. Please try again later\., asking again .*\d\d:\d\d; these from \d\d:\d\d/,
  );

  ctx.assert.match(out.limited.head, /^kept from \d\d:\d\d$/);
  ctx.assert.match(out.limited.err, /^Rate limited\. Please try again later\. · asking again .*\d\d:\d\d$/);

  await ctx.shot(
    '2b-limited',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.left - 10), y: Math.max(0, r.top - 10), width: r.width + 20, height: r.height + 20 }))(document.querySelector('#sbar .sbpanel').getBoundingClientRect())`,
    ),
  );

  await click();

  // A plan with no model's own week (2026-12-06): a meter per window too, the session told from the week by its tag
  await ctx.evaluate(`sessionStorage.setItem('usageMode', 'pro')`);
  await ctx.reload();
  await board();

  await ctx.waitFor(`document.querySelectorAll('#sbar .us .m').length === 3`, {
    what: "the session's meter, the week's and extra usage's",
  });

  out.pro = await bar(ctx);

  ctx.assert.deepEqual([out.pro.glyph, out.pro.meters], [false, ['5H32%', 'W75%', '$4%']], 'a meter each, no glyph');

  // the credits bought (2026-12-06): what is left of them on their month's cap's row, the percent and the pace the cap's
  ctx.assert.match(
    out.pro.title,
    /\nusage credits · this month: 4% used — \$1\.54 of \$40\.00 · \$3\.46 left of those bought · even pace 20% by now/,
    'in the tooltip, on the one line',
  );

  await click();
  await ctx.waitFor(`!!document.querySelector('#sbar .upan')`, { what: 'the panel' });
  out.proPanel = await bar(ctx);
  ctx.assert.equal(out.proPanel.rows.length, 3, 'the session, the week, the credits');
  ctx.assert.deepEqual(out.proPanel.left, [], 'no row for what is left alone');

  const capRow = out.proPanel.rows.at(-1);

  ctx.assert.deepEqual([capRow.label, capRow.pct], ['usage credits · $3.46 left', '4%']);

  ctx.assert.match(
    capRow.reset,
    /^\$1\.54 of \$40\.00 · resets \d\d-\d\d-\d{4} · in 2[34]d$/,
    'the cap, and its reset',
  );

  ctx.assert.deepEqual([capRow.gone, capRow.tick], ['even pace 20%', 20], 'six days of thirty gone');
  ctx.assert.equal(out.proPanel.credits, null, 'not said again at the foot');

  out.proLines = await ctx.evaluate(
    `[...document.querySelectorAll('#sbar .upan .l1, #sbar .upan .l3')].map(line => line.getClientRects()[0].height)`,
  );

  ctx.assert.ok(Math.max(...out.proLines) < 22, `each line of a row on one line: ${out.proLines}`);

  await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="extra_usage"]')?.click()`);
  await ctx.settle();

  await ctx.shot(
    '3-pro-credits',
    await ctx.evaluate(
      `(r => ({ x: r.left - 8, y: r.top - 8, width: r.width + 16, height: r.height + 16 }))(document.querySelector('#sbar .upan').getBoundingClientRect())`,
    ),
  );

  // with no cap a row of their own; not read, the cap's row under its month — and neither said again at the foot
  for (const [mode, left, label] of [
    ['proNoCap', ['usage credits · $3.46 left', '$1.54 used · no monthly cap'], 'week · all models'],
    ['proUnread', [], 'usage credits · this month'],
  ]) {
    await ctx.evaluate(`sessionStorage.setItem('usageMode', '${mode}')`);
    await ctx.reload();
    await board();
    await ctx.waitFor(`document.querySelectorAll('#sbar .us .m').length > 1`, { what: 'the meters' });
    await click();
    await ctx.waitFor(`!!document.querySelector('#sbar .upan')`, { what: 'the panel' });
    out[mode] = await bar(ctx);
    ctx.assert.deepEqual([out[mode].left, out[mode].rows.at(-1).label, out[mode].credits], [left, label, null], mode);
  }

  // the credits run out (2026-12-07): their meter and row stay till the month is over, the foot says they are off, and
  // what is so is the session's and the week's — theirs with no other window, what was spent at the foot with no cap
  for (const [mode, meters, verdict, foot] of [
    ['gone', ['5H0%', 'W20%', '$!100%'], 'On pace.', 'Usage credits offClaude waits at a limit'],
    ['goneAlone', ['$!100%'], 'Spend cap reached.', 'Usage credits offClaude waits at a limit'],
    ['goneNoCap', ['5H0%', 'W20%'], 'On pace.', 'Usage credits off$5.01 used · Claude waits at a limit'],
  ]) {
    await ctx.evaluate(`sessionStorage.setItem('usageMode', '${mode}')`);
    await ctx.reload();
    await board();

    await ctx.waitFor(`document.querySelectorAll('#sbar .us .m').length === ${meters.length}`, {
      what: `${mode}: the meters`,
    });

    await click();
    await ctx.waitFor(`!!document.querySelector('#sbar .upan')`, { what: 'the panel' });
    out[mode] = await bar(ctx);
    ctx.assert.deepEqual(out[mode].meters, meters, mode);
    ctx.assert.deepEqual([out[mode].verdict[0], out[mode].credits], [verdict, foot], mode);

    if (mode !== 'gone') continue;
    const row = out.gone.rows.at(-1);

    ctx.assert.deepEqual([row.label, row.pct], ['usage credits · this month', '!100%']);
    ctx.assert.match(row.reset, /^\$5\.01 of \$5\.00 · resets \d\d-\d\d-\d{4} · in 2[34]d$/);

    ctx.assert.match(
      out.gone.title,
      /usage credits · this month: 100% used — \$5\.01 of \$5\.00 · off now · even pace 20%/,
    );

    await ctx.evaluate(`document.querySelector('#sbar .upan [data-ug="extra_usage"]').click()`);
    await ctx.settle();

    await ctx.shot(
      '3-credits-gone',
      await ctx.evaluate(
        `(r => ({ x: r.left - 8, y: r.top - 8, width: r.width + 16, height: r.height + 48 }))(document.querySelector('#sbar .upan').getBoundingClientRect())`,
      ),
    );
  }

  // asking for what is left is a switch (2026-12-06), off at first; turned either way, the usage is asked of the server
  // again at once — and off asks no yes, as nothing is kept of it over time
  const credits = () =>
    ctx.evaluate(
      `(box => ({ on: box.checked, off: box.closest('.srow').classList.contains('off'), sure: !document.querySelector('#trackSure').hidden, calls: __usage.calls }))(document.querySelector('#trackCredits'))`,
    );

  await ctx.evaluate(`document.querySelector('#slist').click()`);
  await ctx.cmd('Comma');
  await ctx.evaluate(`document.querySelector('#stUsage').click()`);
  await ctx.waitFor(`document.querySelector('#settings').open && !document.querySelector('#spUsage').hidden`);
  out.creditsSwitch = [await credits()];

  ctx.assert.deepEqual(
    [out.creditsSwitch[0].on, out.creditsSwitch[0].off],
    [false, false],
    'off at first, yours to turn',
  );

  for (const on of [true, false]) {
    const { calls } = out.creditsSwitch.at(-1);

    await ctx.evaluate(`document.querySelector('#trackCredits').click()`);
    await ctx.waitFor(`__usage.calls > ${calls}`, { what: 'the usage asked again' });
    out.creditsSwitch.push(await credits());
    ctx.assert.deepEqual([out.creditsSwitch.at(-1).on, out.creditsSwitch.at(-1).sure], [on, false]);
    ctx.assert.equal((await tracked()).credits, on, 'the server has it');

    if (on) {
      await ctx.settle();

      await ctx.shot(
        '3-credits-switch',
        await ctx.evaluate(
          `(r => ({ x: r.left, y: r.top, width: r.width, height: Math.min(r.height, 560) }))(document.querySelector('#settings').getBoundingClientRect())`,
        ),
      );
    }
  }

  await ctx.evaluate(`document.querySelector('#settings').close()`);

  // A Max plan between sessions (2026-12-03): no session, the week's meter and Fable's — the glyph's ring alone had said
  // 38%, and Fable's week only on hover
  await ctx.evaluate(`sessionStorage.setItem('usageMode', 'max')`);
  await ctx.reload();
  await board();

  await ctx.waitFor(`[...document.querySelectorAll('#sbar .us .m')].map(m => m.textContent).join() === 'W38%,F23%'`, {
    what: "the week's meter and Fable's",
  });

  out.max = await bar(ctx);
  ctx.assert.equal(out.max.glyph, false);

  await ctx.shot(
    '3-max',
    await ctx.evaluate(
      `(r => ({ x: Math.max(0, r.right - 520), y: Math.max(0, r.top - 6), width: 520, height: r.height + 12 }))(document.querySelector('#sbar').getBoundingClientRect())`,
    ),
  );

  // In the app (2026-12-03): a page of the pane is a native view over the chat column, and a split puts it at the column's
  // right end, where the panel rises — so the panel up is the pages down, as a dialog's, and put away they are back
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();
  await board();
  await ctx.openChat(ctx.fixture.chats[0].id);

  await ctx.evaluate(
    `(() => { const a = document.createElement('a'); a.href = 'https://github.com/acme/widgets/pull/7'; a.textContent = 'x'; document.querySelector('#log').append(a); a.click(); a.remove(); })()`,
  );

  const panes = `(window.__posts.filter(m => m.type === 'pane').at(-1)?.panes || []).map(pane => pane.key).join()`;

  await ctx.waitFor(`${panes} === 'gh:https://github.com/acme/widgets/pull/7'`, { what: 'the page in the pane' });
  await click();

  await ctx.waitFor(`!!document.querySelector('#sbar .upan') && ${panes} === ''`, {
    what: 'the page down under the panel',
  });

  await ctx.evaluate(`document.querySelector('#slist').click()`);

  await ctx.waitFor(`!document.querySelector('#sbar .upan') && ${panes} !== ''`, {
    what: 'the page back, the panel away',
  });

  out.pane = await ctx.evaluate(panes);
  ctx.assert.equal(out.pane, 'gh:https://github.com/acme/widgets/pull/7');
  return out;
}
