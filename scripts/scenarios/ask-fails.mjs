// An ask that fails is said in words (2026-12-26). One nothing answers — the server going down with the ask on its way —
// said the browser's own "Failed to fetch"; a failure with no words of the server's, "HTTP 500". Checked: ✓ on a card
// either way, a file dropped on the board, and one dropped on a chat with nowhere to put it; the browser's words are in
// the server's log once it answers, with the ask they were about.
import { waitFor } from '../../lib/testserver.mjs';

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;
  const note = () => ctx.evaluate(`[...document.querySelectorAll('.note')].at(-1)?.textContent || ''`);
  const clear = () => ctx.evaluate(`document.querySelectorAll('.note').forEach(note => note.remove())`);

  // the asks this names fail as the mode says: `gone` as Chrome says it, `blank` a 500 whose body is no JSON
  await ctx.evaluate(`(() => {
    const real = window.fetch;
    window.__mode = 'gone';
    window.fetch = async (url, options) => {
      if (!/\\/(done|attach)\\b/.test(url) || window.__mode === 'real') return real(url, options);
      if (window.__mode === 'gone') throw new TypeError('Failed to fetch');
      return new Response('<h1>oops</h1>', { status: 500 });
    };
  })()`);

  const tick = async what => {
    await clear();
    await ctx.evaluate(`document.querySelector('#slist > .card[data-id="${chat.id}"] .act[data-act="done"]').click()`);
    await ctx.waitFor(`document.querySelector('.note')`, { what });
    return note();
  };

  const gone = await tick('no answer');

  ctx.assert.match(gone, /the board’s server did not answer — it may be starting again/);
  ctx.assert.ok(!/fetch/i.test(gone), gone);
  await ctx.shot('no-answer');

  await ctx.evaluate(`window.__mode = 'blank'`);

  ctx.assert.match(
    await tick('a failure without words'),
    /server failed \(HTTP 500\).*~\/Library\/Logs\/peixairada\.log/,
  );

  await waitFor(() => /the page \(ask\): nothing answered: Failed to fetch/.test(ctx.server.logText()), {
    what: 'the browser’s words in the log',
  });

  ctx.assert.match(ctx.server.logText(), new RegExp(`stack: POST /api/sessions/${chat.id}/done`));

  // ---- a file dropped ----
  const drop = () =>
    ctx.evaluate(`(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['words'], 'notes.txt', { type: 'text/plain' }));
      document.querySelector('#chat').dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }));
    })()`);

  await ctx.openChat(chat.id);
  await clear();
  await ctx.evaluate(`window.__mode = 'gone'`);
  await drop();
  await ctx.waitFor(`document.querySelector('.note')`, { what: 'the drop, unanswered' });
  ctx.assert.match(await note(), /Could not save notes\.txt: the board’s server did not answer/);

  await clear();
  await ctx.evaluate(`window.__mode = 'real'`);
  await drop();
  await ctx.waitFor(`document.querySelector('.note')`, { what: 'nowhere to put it' });
  ctx.assert.match(await note(), /resume the chat first, then drop again/);
  return { gone };
}
