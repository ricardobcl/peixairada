// A watching card is the node it was through its monitor's events and the clock (2026-10-14): what runs behind the turn
// — what it is, the time left, how many events — is written after the draw, as an age is, never in the card's markup,
// which every event and every minute would draw anew (the cards are reconciled by their markup). Since 2026-12-12 the
// card wears no chip for it and the status bar no count: the card's light says that something runs, and its live line
// the newest event. What this checks: a chat with a monitor that has reported once; neither chip nor count; an event
// more keeps the card's node and is its line; the open chat's header chip counts two, then the next.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { makeFixture, replyLines, taskNoteLine, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const cwd = ctx.fixture.chats[0]?.cwd || process.cwd();
  const mon = 'mon7wt3c4';

  const sleeper = spawn('sleep', ['300'], { stdio: 'ignore' });

  const now = Date.now();
  const at = ms => new Date(now - ms);

  try {
    const {
      chats: [chat],
    } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Watching CI',
        prompt: 'watch the CI on #382',
        reply: 'watching',
        at: at(600_000),
        live: { pid: sleeper.pid, startedAt: now - 3600_000 },
        lines: id => [
          ...toolLines({
            id,
            cwd,
            name: 'Monitor',
            input: { command: 'gh pr checks 382', description: 'CI checks on PR #382', timeout_ms: 1800_000 },
            result: `Monitor started (task ${mon}, expires in 30m unless the source ends first).`,
            at: at(240_000),
          }),
          taskNoteLine({
            id,
            cwd,
            taskId: mon,
            summary: 'Monitor event: "CI checks on PR #382"',
            event: 'Build: pass',
            at: at(120_000),
          }),
          ...replyLines({ id, cwd, text: 'Build passed; still waiting on the rest.', at: at(115_000) }),
        ],
      },
    ]);

    const card = `document.querySelector('#slist > .card[data-id="${chat.id}"]')`;
    const line = `${card}?.querySelector('.state.live')?.textContent.trim()`;

    const event = text =>
      appendFileSync(
        chat.file,
        `${JSON.stringify(
          taskNoteLine({
            id: chat.id,
            cwd,
            taskId: mon,
            summary: 'Monitor event: "CI checks on PR #382"',
            event: text,
          }),
        )}\n`,
      );

    await ctx.waitFor(`${card}?.classList.contains('watching') && ${line} === 'Build: pass'`, {
      what: 'the watching card and its newest event',
    });

    // no chip on the card, no count on the bar: the light says it (2026-12-12)
    out.marks = await ctx.evaluate(
      `({ chip: !!${card}.querySelector('.chip.watch'), bar: !!document.querySelector('#sbLeft .mons') })`,
    );

    ctx.assert.deepEqual(out.marks, { chip: false, bar: false }, 'no chip and no count');

    await ctx.settle();

    await ctx.shot(
      'card',
      await ctx.evaluate(
        `(r => ({ x: r.left - 4, y: r.top - 4, width: r.width + 8, height: r.height + 8, scale: 2 }))(${card}.getBoundingClientRect())`,
      ),
    );

    await ctx.waitFor(`!!${card}.querySelector('.badge')`, { what: 'the reply counted' }); // its alert comes by itself
    await ctx.evaluate(`window.__wcard = ${card}`);
    event('Tests: 212 passed');
    await ctx.waitFor(`${line} === 'Tests: 212 passed'`, { what: 'the line saying the new event' });
    await ctx.settle();

    ctx.assert.ok(
      await ctx.evaluate(`window.__wcard.isConnected && ${card} === window.__wcard`),
      'the card kept its node through the event',
    );

    // the header's chip, the open chat's
    await ctx.openChat(chat.id);

    await ctx.waitFor(
      `/^monitor: CI checks on PR #382 · \\d+m left · 2 events$/.test(document.querySelector('#shead .chip.watch')?.title || '')`,
      {
        what: "the header's chip and its tooltip",
      },
    );

    event('Lint: clean');

    await ctx.waitFor(`/ · 3 events$/.test(document.querySelector('#shead .chip.watch')?.title || '')`, {
      what: "the header's tooltip counting the next",
    });

    out.head = await ctx.evaluate(`document.querySelector('#shead .chip.watch').title`);
    return out;
  } finally {
    try {
      sleeper.kill();
    } catch {
      // cleanup: never over the scenario's own failure
    }
  }
}
