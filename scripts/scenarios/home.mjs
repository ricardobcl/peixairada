// Home (2026-10-10; the briefing 2026-12-12). Three chats from today: one asked a question that waited on you a quarter
// of an hour, one a plain turn, one clauding now. What this checks: with no chat open the column is the home — the
// sea a band round its horizon with a boat for the chat at work, a heading and a paragraph of what wants you, a row for
// each chat that does and for each at work, and the day in a sentence (one question, the longest wait its chat's); a
// row keeps its node through a redraw and opens its chat, and ⌥⌘0 comes back home from it; back after the window was
// away, the first line says what came meanwhile, and a click puts it away; and the sea rests after a minute alone
// (2026-10-15), until the pointer moves. The sea's light is the hour's where the time zone's city is (2026-12-15):
// noon is day, each hour of today drawn and shot, and a scene set while home shows gives way only as the page comes
// back.
import { spawn } from 'node:child_process';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const now = Date.now();
  const cwd = ctx.fixture.chats[0]?.cwd || process.cwd();
  const out = {};

  const sleeper = spawn('sleep', ['300'], { stdio: 'ignore' });
  const ago = minutes => new Date(now - minutes * 60_000);

  try {
    const { chats } = makeFixture(ctx.fixture.dir, [
      {
        cwd,
        title: 'Queue the webhooks',
        prompt: 'move webhooks off the request path',
        reply: 'One question first.',
        at: ago(60),
        lines: id => [
          ...toolLines({
            id,
            cwd,
            name: 'AskUserQuestion',
            at: ago(55),
            result: 'SQS',
            input: {
              questions: [
                { question: 'Which queue?', header: 'Queue', options: [{ label: 'SQS' }, { label: 'Redis' }] },
              ],
            },
          }).map((line, index) => (index ? { ...line, timestamp: ago(40).toISOString() } : line)),
          ...replyLines({ id, cwd, text: 'SQS it is — done.', at: ago(35) }),
        ],
      },
      {
        cwd,
        title: 'Fix the flaky test',
        prompt: 'the refunds test flakes',
        reply: 'Each test has its own clock now.',
        at: ago(30),
      },
      {
        cwd,
        title: 'Retry declined payments',
        prompt: 'retry declined cards',
        reply: 'Reading the client.',
        at: ago(10),
        live: { pid: sleeper.pid, startedAt: now - 3600_000 },
        lines: id =>
          toolLines({
            id,
            cwd,
            name: 'Bash',
            input: { command: 'npm test', description: 'Run the tests' },
            at: ago(2),
          }),
      },
    ]);

    const busy = chats[2];

    await ctx.waitFor(`window.peix.session('${busy.id}')?.status === 'working'`, {
      what: 'the clauding chat',
      timeout: 15000,
    });

    await ctx.reload(); // the home is drawn once the day is in: a page that loaded before the chats were made has no rows for them

    const work = `#home .hitem[data-k="work"][data-id="${busy.id}"]`;

    await ctx.waitFor(
      `document.querySelector('${work}') && /Claude worked/.test(document.querySelector('#home .hday')?.textContent || '')`,
      {
        what: 'the chat at work and the day',
        timeout: 15000,
      },
    );

    out.head = await ctx.evaluate(`document.querySelector('#home .hhead').textContent`);
    out.says = await ctx.evaluate(`document.querySelector('#home .hsays').textContent`);
    ctx.assert.match(out.head, /^(All caught up|\d+ things? wants? you)$/);
    ctx.assert.match(out.says, /1 chat is at work\./);

    out.wants = await ctx.evaluate(
      `[...document.querySelectorAll('#home .hitem:not([data-k="work"], [data-k="watch"])')].map(row => [row.dataset.k, row.dataset.id])`,
    );

    ctx.assert.equal(
      out.head,
      out.wants.length
        ? `${out.wants.length} thing${out.wants.length === 1 ? ' wants' : 's want'} you`
        : 'All caught up',
      'the heading counts the rows',
    );

    ctx.assert.ok(!out.wants.some(([, id]) => id === busy.id), 'the chat at work wants nothing');
    ctx.assert.match(await ctx.evaluate(`document.querySelector('${work} .hw').textContent`), /Run the tests/);
    out.day = await ctx.evaluate(`document.querySelector('#home .hday').textContent`);
    ctx.assert.match(out.day, /Claude worked .* across 3 chats today\./);
    ctx.assert.match(out.day, /You answered 1 question in 15m on the median; the longest waited 15m\./);

    ctx.assert.equal(
      await ctx.evaluate(`!!document.querySelector('#home .hkv, #home .hgrid')`),
      false,
      'no facts, no rows of the day',
    );

    // the sea: a band round the horizon, as wide as the column, with a boat for the chat at work
    out.sea = await ctx.evaluate(
      `(cv => ({ ratio: cv.width / cv.height, wide: cv.getBoundingClientRect().width / document.querySelector('#log').clientWidth, board: window.peix.sea().board, hint: cv.title || getComputedStyle(cv).cursor }))(document.querySelector('#home .hsea'))`,
    );

    ctx.assert.equal(out.sea.ratio, 5, 'two hundred cells by forty');
    ctx.assert.ok(out.sea.wide > 0.95, `the band spans the column: ${out.sea.wide}`);
    ctx.assert.deepEqual(out.sea.board, { boats: 1, buoys: 0 });
    ctx.assert.equal(out.sea.hint, 'auto', 'nothing says a click makes the fish leap');
    await ctx.settle();
    await ctx.shot('home');

    // the hour's light: a scenario's clock reads noon, so the sun is high wherever its zone is
    ctx.assert.equal(await ctx.evaluate('window.peix.sea().scene'), 'day');

    const when = (at, place = '') => ctx.evaluate(`window.peix.seaWhen(${at}${place})`);
    const lisbon = ', 38.7, -9.1'; // 15 December 2026 there: sunrise 07:48, sunset 17:15

    for (const [hour, name] of [
      ['07:00', 'night'],
      ['07:30', 'dawn'],
      ['12:30', 'day'],
      ['17:30', 'dusk'],
      ['22:00', 'night'],
    ]) {
      ctx.assert.equal((await when(Date.parse(`2026-12-15T${hour}:00Z`), lisbon)).name, name, `${hour} in Lisbon`);
    }

    // the moon's age: full on 23 April 2024 at 23:49, new at the eclipse of 8 April 2024, 18:21 (night in Tokyo)
    ctx.assert.ok(Math.abs((await when(Date.UTC(2024, 3, 23, 23, 49), lisbon)).phase - 0.5) < 0.02, 'full');
    const dark = (await when(Date.UTC(2024, 3, 8, 18, 21), ', 35.7, 139.7')).phase;

    ctx.assert.ok(Math.min(dark, 1 - dark) < 0.02, `new: ${dark}`);

    // each hour of today here, drawn as home would take it, its words said to a screen reader
    out.hours = await ctx.evaluate(`(() => {
      const day = new Date().setHours(0, 0, 0, 0);
      const first = {};
      for (let minute = 0; minute < 1440; minute += 5) first[window.peix.seaWhen(day + minute * 60_000).name] ??= day + minute * 60_000;
      return first;
    })()`);

    ctx.assert.deepEqual(Object.keys(out.hours).sort(), ['dawn', 'day', 'dusk', 'night']);

    for (const name of ['dawn', 'dusk', 'night']) {
      ctx.assert.match(await ctx.evaluate(`window.peix.seaAt(${out.hours[name] + 600_000})`), new RegExp(`^${name}`));
      ctx.assert.match(await ctx.evaluate(`document.querySelector('#home .hsea').ariaLabel`), /^An ASCII .*: a boat/);
      await ctx.settle();
      await ctx.shot(`sea-${name}`);
    }

    // never under your eyes: home drawn again (⌥⌘0 on it) keeps the night it shows
    await ctx.key('Digit0');
    await ctx.settle();
    ctx.assert.match(await ctx.evaluate('window.peix.sea().scene'), /^night/, 'home redrawn, the night stays');

    // the home is drawn again as the board moves, but what is clicked keeps its node (2026-10-14): a row pressed
    // through a redraw still opens its chat
    out.nodes = await ctx.evaluate(
      `(window.__home = [...document.querySelectorAll('#home .hitem, #home .hgo')]).length`,
    );

    const held = await ctx.evaluate(
      `(r => ({ x: r.left + 40, y: (r.top + r.bottom) / 2 }))(document.querySelector('${work}').getBoundingClientRect())`,
    );

    const mouse = (type, pointerX, pointerY) =>
      ctx.send('Input.dispatchMouseEvent', {
        type,
        x: pointerX,
        y: pointerY,
        button: 'left',
        buttons: type === 'mousePressed' ? 1 : 0,
        clickCount: 1,
      });

    await mouse('mouseMoved', held.x, held.y);
    await mouse('mousePressed', held.x, held.y);
    await ctx.evaluate(`document.querySelector('#home .hsea').dispatchEvent(new Event('x'))`);
    await ctx.sleep(1500);
    out.kept = await ctx.evaluate(`window.__home.filter(n => n.isConnected).length`);
    await mouse('mouseReleased', held.x, held.y);
    await ctx.waitFor(`window.peix.state().current === '${busy.id}'`, { what: 'the row held opened its chat' });
    ctx.assert.equal(out.kept, out.nodes, 'every row and link of the home kept its node');
    await ctx.key('Digit0');

    await ctx.waitFor(`!window.peix.state().current && document.querySelector('${work}')`, {
      what: 'home after the press',
    });

    // back after three quarters of an hour away: what landed meanwhile is said first, and a click puts it away; the
    // sea takes the hour's light as it comes back
    await ctx.evaluate(`window.peix.seaAt(${out.hours.night + 600_000})`);
    await ctx.evaluate(`(window.peixFront(false, Date.now() - 45 * 60_000), window.peixFront(true))`);
    ctx.assert.equal(await ctx.evaluate('window.peix.sea().scene'), 'day', 'the page back, the hour now');
    await ctx.waitFor(`document.querySelector('#home .hout')`, { what: 'while you were out' });
    out.out = await ctx.evaluate(`document.querySelector('#home .hout').textContent`);
    ctx.assert.match(out.out, /While you were out.*\d+ repl(y|ies) landed/);

    ctx.assert.equal(
      await ctx.evaluate(`document.querySelector('#home .hbrief').firstElementChild.className`),
      'hout',
      'first',
    );

    await ctx.evaluate(`document.querySelector('#home .hout .hx').click()`);
    await ctx.waitFor(`!document.querySelector('#home .hout')`, { what: 'the line put away' });

    // the sea rests after a minute with nothing from the pointer, the keys or the wheel (2026-10-15), on the frame it drew
    // last, and a move of the pointer starts it again. A test server's minute is SEA_REST_MS, 3 s (lib/testserver.mjs):
    // the pointer moves first, so the sea is seen running before it rests
    await mouse('mouseMoved', 320, 320);
    await ctx.waitFor(`window.peix.sea().running && window.peix.sea().frames > 0`, { what: 'the sea running' });

    await ctx.waitFor(`window.peix.sea().resting && !window.peix.sea().running`, {
      what: 'the sea at rest after its time alone',
      timeout: 75_000,
      every: 250,
    });

    out.still = await ctx.evaluate(`window.peix.sea().frames`);
    await ctx.sleep(1500);
    ctx.assert.equal(await ctx.evaluate(`window.peix.sea().frames`), out.still, 'no frame drawn at rest');
    await mouse('mouseMoved', 300, 300);

    await ctx.waitFor(`window.peix.sea().running && window.peix.sea().frames > ${out.still}`, {
      what: 'the sea again after a move',
    });

    // the chat at work back from a snooze: its row is under what wants you, and it is at work all the same
    await ctx.server.post(`api/sessions/${busy.id}/snooze`, { until: new Date(Date.now() + 500).toISOString() });

    await ctx.waitFor(`document.querySelector('#home .hitem[data-k="back"][data-id="${busy.id}"]')`, {
      what: 'its row, back',
      timeout: 15_000,
    });

    ctx.assert.equal(await ctx.evaluate(`!!document.querySelector('${work}')`), false, 'one row a chat');
    ctx.assert.match(await ctx.evaluate(`document.querySelector('#home .hsays').textContent`), /1 chat is at work\./);
    ctx.assert.equal((await ctx.evaluate(`window.peix.sea().board`)).boats, 1, 'its boat still out');
    return out;
  } finally {
    try {
      sleeper.kill();
    } catch {
      // cleanup: never over the scenario's own failure
    }
  }
}
