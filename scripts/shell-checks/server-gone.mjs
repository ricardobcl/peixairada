// The board's page outlives its server (2026-12-26): one too slow to answer is waited for, one that ended is started,
// and the page you have stays through both, the chat open and what was typed in it kept, to find the server by itself.
// A page that is lost all the same, its process ended, comes back on the chat it was on; until it can, the window says
// why, with nothing drawn over the words, and what took the port meanwhile gets neither the key nor the window.
import { createServer } from 'node:http';
import { waitFor } from '../../lib/testserver.mjs';

export const meta = {};

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;
  const { server } = ctx;
  const url = ctx.solid('00ff00');
  const text = () => ctx.js(`return document.body?.innerText || ''`).catch(() => '');
  const kept = () => ctx.js(`return [window.__kept ?? null, window.peix ? peix.state().current : null]`);

  const said = (words, from) =>
    waitFor(() => words.test(ctx.appLog().slice(from)), { what: String(words), timeout: 40_000 });

  const board = `!!window.peix && peix.state().snapshots > 0 && peix.state().current === ${JSON.stringify(chat.id)}`;

  await ctx.board();
  await ctx.openChat(chat.id);
  await ctx.link(url);
  const { key } = await ctx.halfOf(url);
  const pageUp = async () => !!(await ctx.win()).panes[key]?.up;

  await waitFor(pageUp, { what: 'the page beside the chat' });
  await ctx.js(`window.__kept = 'half written'; return true`);

  // slow: it takes the call and answers nothing
  let from = ctx.appLog().length;

  process.kill(server.proc.pid, 'SIGSTOP');

  try {
    await said(/fish: the server gone/, from);
    ctx.assert.deepEqual(await kept(), ['half written', chat.id], 'the page stays while the server is slow');
    ctx.assert.equal(await pageUp(), true, 'and the one beside it');
  } finally {
    process.kill(server.proc.pid, 'SIGCONT');
  }

  await said(/fish: the server back/, from);
  ctx.assert.doesNotMatch(ctx.appLog().slice(from), /starting the server/, 'nothing started in place of a slow one');
  ctx.assert.deepEqual(await kept(), ['half written', chat.id]);

  // ended: the shell goes to start it, and cannot here, with no node in it; it is back by itself, the page the same
  from = ctx.appLog().length;
  process.kill(server.proc.pid, 'SIGKILL');
  await said(/nothing answering on .+starting the server[^]+no node binary/, from);
  ctx.assert.deepEqual(await kept(), ['half written', chat.id], 'the page stays while there is no server');

  // …its process ended meanwhile: the window says why, the page beside the chat not drawn over it
  await ctx.ask('die');
  await waitFor(async () => /not answering on port/.test(await text()), { what: 'the words in its place' });
  ctx.assert.equal(await pageUp(), false, 'nothing over the words');

  // a stranger on the port: asked for its proof alone, whatever chat the address names
  const asked = [];

  const stranger = createServer((req, res) => {
    asked.push(req.url);
    res.end('a stranger');
  });

  await new Promise(up => stranger.listen(server.port, '127.0.0.1', () => up(true)));

  try {
    await waitFor(async () => /not your board/.test(await text()), { what: 'the stranger said', timeout: 40_000 });
    ctx.assert.deepEqual([...new Set(asked)], ['/api/alive'], 'no page asked of it');
  } finally {
    stranger.closeAllConnections();
    await new Promise(down => stranger.close(() => down(true)));
  }

  await server.restart();
  await ctx.until(board, 'the board again, on its chat', 40_000);

  // its process ended again and again: Home, should the chat be what ends it
  const died = async () => {
    await ctx.js(`window.__old = true; return true`);
    await ctx.ask('die');

    // a question on its way to the page as its process ended fails: asked again
    await waitFor(
      () => ctx.js(`return !window.__old && !!window.peix && peix.state().snapshots > 0`).catch(() => false),
      { what: 'the board again', timeout: 30_000 },
    );
  };

  await died();
  await died();
  ctx.assert.deepEqual(await ctx.js(`return [peix.state().current, location.hash]`), [null, ''], 'Home');

  return { key };
}
