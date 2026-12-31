// A fold and a merge do what their box says: `then done for good`, a chat with a monitor or a command out too (2026-12-31).
// The box names what that ends, and the press on it is the second ask a plain Done has. What begins after the box was
// drawn is not in what it said: that asks, and the chat stays till you have ticked it.
import { spawn } from 'node:child_process';
import { makeFixture, replyLines, toolLines } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { lanesShut: [] } };
const sid = JSON.stringify;

export default async function (ctx) {
  const out = {};
  const sleepers = [1, 2, 3].map(() => spawn('sleep', ['300'], { stdio: 'ignore' }));

  try {
    const cwd = ctx.fixture.chats[0].cwd;

    const watching = (title, index) => ({
      cwd,
      title,
      prompt: `words of ${title}`,
      reply: 'on it',
      live: { pid: sleepers[index].pid, startedAt: Date.now() - 3600_000 },
      lines: id => [
        ...toolLines({
          id,
          cwd,
          name: 'Monitor',
          input: { command: 'gh pr checks', description: `the run of ${title}`, timeout_ms: 3600_000 },
          result: `Monitor started (task mon${index}abc12, expires in 60m unless the source ends first).`,
        }),
        ...replyLines({ id, cwd, text: 'Watching it.', at: new Date() }),
      ],
    });

    const {
      chats: [folded, first, second],
    } = makeFixture(ctx.fixture.dir, [
      watching('Folded', 0),
      watching('First', 1),
      { cwd, title: 'Second', prompt: 'b', reply: 'Done.' },
    ]);

    await ctx.reload();
    const at = id => `window.peix.session(${sid(id)})`;
    const said = id => `document.querySelector('#hoChats .hochat[data-id=${sid(id)}] .hx')?.textContent`;

    await ctx.waitFor(`${at(folded.id)}?.tasks?.length && ${at(first.id)}?.tasks?.length && ${at(second.id)}`, {
      what: 'the chats, two of them watching',
    });

    const menu = async (id, label) => {
      await ctx.evaluate(
        `(el => { const r = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 8, clientY: r.top + 8 })); })(document.querySelector('#slist > .card[data-id=${sid(id)}] .title'))`,
      );

      await ctx.evaluate(
        `[...document.querySelectorAll('#ctxm button')].find(b => b.textContent.startsWith(${sid(label)})).click()`,
      );

      await ctx.waitFor(`document.querySelector('#pick').open`, { what: 'the picker' });
    };

    const pick = async words => {
      await ctx.fill('#pickq', words);

      await ctx.evaluate(
        `document.querySelector('#pickq').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
      );
    };

    const box = () =>
      ctx.waitFor(`document.querySelector('#handoff').open && !document.querySelector('#hoGo').disabled`, {
        what: 'the box, its handoff in it',
      });

    // ---- a fold: named in the box, and done for good after it
    await menu(folded.id, 'Fold into…');
    await pick('Plain chat');
    await box();

    await ctx.waitFor(`${said(folded.id)} === 'ends monitor · the run of Folded, then done for good'`, {
      what: 'the box naming the watch',
    });

    await ctx.settle();
    await ctx.shot('1-fold');
    await ctx.evaluate(`document.querySelector('#hoGo').click()`);

    await ctx.waitFor(`${at(folded.id)}.done && ${at(folded.id)}.forGood`, {
      timeout: 25_000,
      what: 'the folded chat done for good, its watch and all',
    });

    // ---- a merge: the watch named, and done; words begun in a prompt since the box was drawn are asked about
    const made = await ctx.server.api(`/api/sessions/${second.id}/terminal`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cols: 120, rows: 24 }),
    });

    await ctx.waitFor(`${at(second.id)}.live?.status === 'idle' && ${at(second.id)}.terminal`, { what: 'its Claude' });
    await menu(first.id, 'Merge with…');
    await pick('second');
    await ctx.waitFor(`/2 in/.test(document.querySelector('#pickq').placeholder)`, { what: 'both taken in' });
    await ctx.evaluate(`document.querySelector('#picklist .pkrow.go').click()`);
    await box();

    await ctx.waitFor(`${said(first.id)} === 'ends monitor · the run of First, then done for good'`, {
      what: 'the watch named',
    });

    out.second = await ctx.evaluate(said(second.id));
    ctx.assert.equal(out.second, 'then done for good');

    await ctx.evaluate(`new Promise(res => {
      const ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/terminals/${made.body.terminal.id}/ws?key=' + encodeURIComponent(window.PEIX_KEY));
      ws.onopen = () => { ws.send(JSON.stringify({ t: 'in', d: 'wait, one more' })); setTimeout(() => { ws.close(); res(true); }, 500); };
    })`);

    await ctx.evaluate(`document.querySelector('#hoGo').click()`);

    await ctx.waitFor(`${at(first.id)}.done && ${at(first.id)}.forGood`, {
      timeout: 25_000,
      what: 'the first done for good, its watch and all',
    });

    await ctx.waitFor(`/^Done ends a draft of yours/.test(document.querySelector('.note')?.textContent)`, {
      what: 'the second asked about',
    });

    ctx.assert.equal(await ctx.evaluate(`${at(second.id)}.done`), false, 'its words still there');
    return out;
  } finally {
    for (const sleeper of sleepers) sleeper.kill();
  }
}
