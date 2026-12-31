// A turn that stopped short (2026-10-31, round XIII's S4): an API error Claude Code wrote after its retries, a reply the
// token limit cut, a refusal — a Ready card that says why, in words and the attention colour, at every card size, and no
// lane of its own. Your next word clears it; at one height the words are the card's spoken ones alone. A plan limit
// (2026-11-29) says which and when it is back, from the line's own reset time — a card part Settings can hide. A turn
// Claude Code let wrap up on the limit (2026-12-01) ends on an answer, and is a limit stop all the same. One whose Claude
// went mid-turn, a restart of the Mac say (2026-12-31), says so on its card and at its foot, and not the reply before it.
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apiErrorLines, chatLines, makeFixture, replyLines, toolLines, wrapUpLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const cwd = join(tmpdir(), 'peix-stopped', 'ledger-repo');
  const now = Date.now();
  const at = ms => new Date(now - ms);
  const limitAt = now + 90 * 60_000; // the session back in an hour and a half
  const wrapAt = Math.floor((now + 50 * 60_000) / 60_000) * 60_000; // a notice's clock time is to the minute
  const wrapDate = new Date(wrapAt); // the runner's zone is the server's and Chrome's
  const wrapClock = `${wrapDate.getHours() % 12 || 12}:${String(wrapDate.getMinutes()).padStart(2, '0')}${wrapDate.getHours() < 12 ? 'am' : 'pm'}`;

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Migrate the ledger tables',
      prompt: 'copy the ledger rows in batches',
      reply: '3 of 12 done',
      at: at(300_000),
      lines: id =>
        apiErrorLines({
          id,
          cwd,
          text: 'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
          error: 'server_error',
          at: at(240_000),
        }),
    },
    {
      cwd,
      title: 'A long answer',
      prompt: 'write the whole spec',
      reply: 'start',
      at: at(200_000),
      lines: id => [
        {
          ...replyLines({ id, cwd, text: 'The spec, part one', at: at(190_000) })[0],
          message: {
            model: 'fixture-1',
            id: 'msg_cut1',
            type: 'message',
            role: 'assistant',
            content: [{ type: 'text', text: 'The spec, part one' }],
            stop_reason: 'max_tokens',
          },
        },
      ],
    },
    {
      cwd: tmpdir(), // one that is there: a folder gone is what its foot says first
      title: 'Cut by a restart',
      prompt: 'what is left?',
      reply: 'The build is left.',
      at: at(250_000),
      lines: id => [
        ...chatLines({ id, cwd: tmpdir(), prompt: 'build it', reply: '', at: at(140_000) }).filter(
          line => line.type === 'user',
        ),
        toolLines({ id, cwd: tmpdir(), name: 'Bash', input: { command: 'make' }, at: at(130_000) })[0],
      ],
    },
    { cwd, title: 'An answered one', prompt: 'what day is it?', reply: 'Saturday.', at: at(100_000) },
    {
      cwd,
      title: 'Out of session',
      prompt: 'keep going',
      reply: 'on it',
      at: at(80_000),
      lines: id =>
        apiErrorLines({
          id,
          cwd,
          text: "You've hit your 5-hour limit · resets 1:30pm",
          error: 'rate_limit',
          at: at(70_000),
          extra: {
            apiErrorStatus: 429,
            quotaLimits: { status: 'rejected', resetsAt: Math.floor(limitAt / 1000), rateLimitType: 'five_hour' },
          },
        }),
    },
    {
      cwd,
      title: 'Wrapped up on the limit',
      prompt: 'land the import',
      reply: 'running the tests',
      at: at(60_000),
      lines: id =>
        wrapUpLines({
          id,
          cwd,
          reply: 'Landed. Your usage limit was reached, so I stop here.',
          notice: `Usage limit reached · set to continue automatically at ${wrapClock}`,
          at: at(50_000),
        }),
    },
    {
      cwd,
      title: 'Out of budget',
      prompt: 'one more batch',
      reply: 'on it',
      at: at(60_000),
      // a cap in money by the window's own key (2026-12-01, the review: said "plan limit")
      lines: id =>
        apiErrorLines({
          id,
          cwd,
          text: "You've hit your spend cap",
          error: 'rate_limit',
          at: at(50_000),
          extra: {
            quotaLimits: { status: 'rejected', resetsAt: Math.floor(limitAt / 1000), rateLimitType: 'spend:monthly' },
          },
        }),
    },
  ]);

  const chat = title => chats.find(candidate => candidate.title === title);
  const card = id => `document.querySelector('#slist > .card[data-id="${id}"]')`;

  const [mig, cut, ok] = ['Migrate the ledger tables', 'A long answer', 'An answered one'].map(chat);

  await ctx.waitFor(
    `${card(mig.id)}?.querySelector('.state.stopped') && ${card(cut.id)}?.querySelector('.state.stopped')`,
    { what: 'the stopped cards' },
  );

  await ctx.settle();

  const read = id =>
    ctx.evaluate(`(c => ({ rank: c.dataset.rank, said: c.querySelector('.state.stopped')?.textContent || null, vh: c.querySelector('.top .vh').textContent,
    color: c.querySelector('.state.stopped') && getComputedStyle(c.querySelector('.state.stopped')).color, needs: getComputedStyle(document.documentElement).getPropertyValue('--needs').trim(),
    shown: c.querySelector('.state.stopped') && getComputedStyle(c.querySelector('.state.stopped')).display }))(${card(id)})`);

  out.api = await read(mig.id);
  out.cut = await read(cut.id);
  out.ok = await read(ok.id);

  ctx.assert.deepEqual(
    [out.api.rank, out.api.said],
    ['ready', 'stoppedAPI error · 529 · Overloaded'],
    `Ready, and why: ${JSON.stringify(out.api)}`,
  );

  ctx.assert.equal(out.api.vh, 'Ready, stopped: API error · 529 · Overloaded — ', 'said to a screen reader too');
  ctx.assert.equal(out.cut.said, 'stoppedcut short at the token limit');
  ctx.assert.equal(out.ok.said, null, 'an answer says nothing');

  const gone = chat('Cut by a restart');

  ctx.assert.equal((await read(gone.id)).said, 'stoppedcut off mid-reply');

  ctx.assert.deepEqual(
    await ctx.evaluate(`[...${card(gone.id)}.querySelectorAll('.snip')].map(line => line.textContent)`),
    ['build it'],
    'your words, and no reply under them',
  );

  await ctx.openChat(gone.id);

  await ctx.waitFor(`/ended before it had answered/.test(document.querySelector('#resume').textContent)`, {
    what: 'its foot',
  });

  await ctx.settle();
  await ctx.shot('cut');

  // a plan limit: which, and when it is back — the reset's time of day on the page's own clock, to the nearest minute
  // (2026-12-01: as Claude says it — the endpoint's resets land a fraction of a second either side of the hour)
  const out2 = chat('Out of session');

  await ctx.waitFor(`${card(out2.id)}?.querySelector('.state.stopped.limit')`, { what: 'the limit' });
  out.limit = await read(out2.id);

  const back = await ctx.evaluate(
    `(d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'))(new Date(${Math.round(Math.floor(limitAt / 1000) / 60) * 60_000}))`,
  );

  ctx.assert.equal(out.limit.said, `stoppedsession limit · back at ${back}`, JSON.stringify(out.limit));
  ctx.assert.equal(out.limit.rank, 'ready');

  const budget = chat('Out of budget');

  await ctx.waitFor(`${card(budget.id)}?.querySelector('.state.stopped.limit')`, { what: 'the spend cap' });
  ctx.assert.equal((await read(budget.id)).said, `stoppedspend cap · back at ${back}`, 'a cap in money said as one');

  // a turn wrapped up on the limit: an answer, then the notice — no window polled here (USAGE=off), so a plan limit,
  // back at the notice's time
  const wrapped = chat('Wrapped up on the limit');

  await ctx.waitFor(`${card(wrapped.id)}?.querySelector('.state.stopped.limit')`, { what: 'the wrapped-up limit' });
  out.wrapped = await read(wrapped.id);

  const wrapBack = await ctx.evaluate(
    `(d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'))(new Date(${wrapAt}))`,
  );

  ctx.assert.deepEqual(
    [out.wrapped.rank, out.wrapped.said],
    ['ready', `stoppedplan limit · back at ${wrapBack}`],
    JSON.stringify(out.wrapped),
  );

  await ctx.settle();

  await ctx.shot(
    'stopped-wrapped',
    await ctx.evaluate(
      `(r => ({ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8, scale: 2 }))(${card(wrapped.id)}.getBoundingClientRect())`,
    ),
  );

  out.limitHidden = await ctx.evaluate(
    `(s => { s.dataset.hide = (s.dataset.hide + ' limit').trim(); const shown = getComputedStyle(${card(out2.id)}.querySelector('.state.stopped.limit')).display; s.dataset.hide = s.dataset.hide.replace(/ ?limit$/, ''); return shown; })(document.querySelector('#sessions'))`,
  );

  ctx.assert.equal(out.limitHidden, 'none', 'a card part: Settings › Chat list hides it');
  ctx.assert.equal(out.api.said, 'stoppedAPI error · 529 · Overloaded', 'any other stop is no limit and no part of it');

  ctx.assert.equal(
    await ctx.evaluate(`!!document.querySelector('#slist > .gsep.lane[data-lane="stopped"]')`),
    false,
    'no lane of its own',
  );

  // compact, the default: still there; at one height, the card's spoken words alone
  out.compact = await ctx.evaluate(
    `(document.querySelector('#sessions').dataset.cards = 'compact', getComputedStyle(${card(mig.id)}.querySelector('.state.stopped')).display)`,
  );

  await ctx.settle();

  await ctx.shot(
    'stopped',
    await ctx.evaluate(
      `(r => ({ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8, scale: 2 }))(${card(mig.id)}.getBoundingClientRect())`,
    ),
  );

  out.even = await ctx.evaluate(
    `(document.querySelector('#sessions').dataset.even = '', getComputedStyle(${card(mig.id)}.querySelector('.state.stopped')).display)`,
  );

  await ctx.evaluate(
    `delete document.querySelector('#sessions').dataset.even; document.querySelector('#sessions').dataset.cards = window.peix.prefs().cards`,
  );

  ctx.assert.deepEqual([out.compact, out.even], ['flex', 'none']);
  // light, and the colour is the theme's own --needs (AA at small sizes in both)
  await ctx.evaluate(`document.documentElement.dataset.theme = 'light'`);
  await ctx.sleep(200);
  out.light = await read(mig.id);

  await ctx.shot(
    'stopped-light',
    await ctx.evaluate(
      `(r => ({ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8, scale: 2 }))(${card(mig.id)}.getBoundingClientRect())`,
    ),
  );

  await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);

  // your word: it is behind you
  appendFileSync(
    mig.file,
    `${JSON.stringify({
      isSidechain: false,
      userType: 'external',
      entrypoint: 'cli',
      cwd,
      sessionId: mig.id,
      version: 'fixture',
      gitBranch: 'main',
      parentUuid: null,
      type: 'user',
      uuid: 'u-go-on',
      timestamp: new Date().toISOString(),
      message: { role: 'user', content: [{ type: 'text', text: 'go on' }] },
    })}\n`,
  );

  appendFileSync(mig.file, `${JSON.stringify(replyLines({ id: mig.id, cwd, text: 'All 12 copied.' })[0])}\n`);

  await ctx.waitFor(
    `!${card(mig.id)}?.querySelector('.state.stopped') && window.peix.session('${mig.id}').lastReply === 'All 12 copied.'`,
    { what: 'cleared by your word' },
  );

  return out;
}
