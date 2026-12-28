// Questions go longest wait first, and the bar says how long (2026-11-01, round XIX's S4). Notifications favour whoever
// pinged last, so the status bar's count walked newest first and an old question sat behind every new one. Its click
// lists them (2026-12-14; it walked to the next one, round and round, before). What this checks: the count reads
// `3 asking · 1h` off the oldest; a click lists them oldest first, each with how long and what it asks, the keys in
// the list and its button saying it is open; a row opens its chat and the list goes; the launcher has the same list,
// as a row of its menu, whose ⏎ opens one; and the app's `state` post carries the questions in that order with the
// moment each began, for the fish's menu to word.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { makeFixture } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  await ctx.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__posts = []; window.webkit = { messageHandlers: { hub: { postMessage: m => window.__posts.push(m) } } };`,
  });

  await ctx.reload();

  const cwd = realpathSync(tmpdir());
  const sleeps = Array.from({ length: 3 }, () => spawn('sleep', ['120'], { stdio: 'ignore' }));

  try {
    const ago = minutes => Date.now() - minutes * 60_000;

    // the newest word is on the chat waiting longest, so neither the list's order nor the word's can pass for the wait's
    const asks = [
      ['Waiting five minutes', 5, 90],
      ['Waiting ninety minutes', 90, 1],
      ['Waiting forty minutes', 40, 50],
    ];

    makeFixture(
      ctx.fixture.dir,
      asks.map(([title, wait, word], index) => ({
        cwd,
        title,
        prompt: 'go',
        reply: 'one question',
        at: new Date(ago(word)),
        live: {
          pid: sleeps[index].pid,
          startedAt: ago(120),
          status: 'waiting',
          waitingFor: 'input needed',
          statusAt: ago(wait),
        },
      })),
    );

    await ctx.waitFor(`document.querySelector('#sbar .seg.ask')?.textContent.includes('3 asking')`, {
      what: 'the three questions counted',
      timeout: 15000,
    });

    const said = await ctx.evaluate(`document.querySelector('#sbar .seg.ask em').textContent.trim()`);

    ctx.assert.equal(said, '3 asking · 1h', 'the count and the longest wait');
    // a click lists them, longest wait first
    await ctx.evaluate(`document.querySelector('#sbar .seg.ask').click()`);
    await ctx.waitFor(`document.querySelectorAll('#sbPanel .askp .sbask').length === 3`, { what: 'the list' });

    const list = await ctx
      .evaluate(
        `JSON.stringify({ rows: [...document.querySelectorAll('#sbPanel .sbask')].map(r => [[...r.querySelector('.t').childNodes].filter(n => n.nodeName !== 'B').map(n => n.textContent).join(''), r.querySelector('time').textContent, r.querySelector('.q').textContent]), keys: !!document.activeElement?.matches('#sbPanel .askp'), expanded: document.querySelector('#sbar .seg.ask').getAttribute('aria-expanded') })`,
      )
      .then(JSON.parse);

    ctx.assert.deepEqual(
      list,
      {
        rows: [
          ['Waiting ninety minutes', '1h', 'Has a question for you'],
          ['Waiting forty minutes', '40m', 'Has a question for you'],
          ['Waiting five minutes', '5m', 'Has a question for you'],
        ],
        keys: true,
        expanded: 'true',
      },
      'longest wait first, each how long and what it waits on; the keys in it',
    );

    await ctx.settle();

    await ctx.shot('1-list', {
      ...(await ctx
        .evaluate(
          `JSON.stringify((r => ({ x: 0, y: Math.max(0, r.top - 12), width: 700, height: innerHeight - Math.max(0, r.top - 12) }))(document.querySelector('#sbPanel .askp').getBoundingClientRect()))`,
        )
        .then(JSON.parse)),
    });

    // a row opens its chat, and the list goes
    await ctx.evaluate(`document.querySelectorAll('#sbPanel .sbask')[1].click()`);

    await ctx.waitFor(
      `window.peix.session(window.peix.state().current)?.title === 'Waiting forty minutes' && !document.querySelector('#sbPanel .askp')`,
      { what: 'the row’s chat open, the list gone' },
    );

    // the launcher has the list: a row of its menu while one asks, the same order, ⏎ opening one
    await ctx.key('KeyL');

    await ctx.waitFor(`document.querySelector('#picklist .pkrow.menu .n')?.textContent === 'Asking you'`, {
      what: 'the launcher’s Asking you',
    });

    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(`document.querySelectorAll('#picklist .pkrow.chat').length === 3`, { what: 'its list' });

    const launched = await ctx.evaluate(
      `[...document.querySelectorAll('#picklist .pkrow.chat')].map(r => r.querySelector('.n').firstChild.textContent + ' ' + r.querySelector('.st').textContent)`,
    );

    ctx.assert.deepEqual(
      launched,
      ['Waiting ninety minutes 1h', 'Waiting forty minutes 40m', 'Waiting five minutes 5m'],
      'the launcher’s, in the same order',
    );

    await ctx.evaluate(
      `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
    );

    await ctx.waitFor(
      `!document.querySelector('#pick').open && window.peix.session(window.peix.state().current)?.title === 'Waiting ninety minutes'`,
      { what: 'the first opened from the launcher' },
    );

    const post = await ctx
      .evaluate(
        `JSON.stringify(window.__posts.filter(m => m.type === 'state').pop().needs.map(n => [n.title, Math.round((Date.now() - Number(n.since)) / 60000)]))`,
      )
      .then(JSON.parse);

    ctx.assert.deepEqual(
      post,
      [
        ['Waiting ninety minutes', 90],
        ['Waiting forty minutes', 40],
        ['Waiting five minutes', 5],
      ],
      'the app hears them in that order, each with its moment',
    );

    return { said, list, launched };
  } finally {
    for (const child of sleeps) child.kill();
  }
}
