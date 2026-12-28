// The example plugin's server part (docs/PLUGINS.md): it runs in a process of its own, handed `ctx` alone. It counts
// the TODOs a chat's words name (onText, summarize: the chat's `x.example`), answers its page's JSON calls (route), lends
// Claude that count as a tool (tool), and serves a stream of its own on its socket — the time, each second — for its tab,
// under /x/example/clock.
import { createServer } from 'node:http';

/** @param {import('../../lib/plugin-api').PluginContext} ctx */
export function start(ctx) {
  const counts = new Map();

  ctx.onText((bag, text) => {
    bag.todos = (bag.todos || 0) + (text.match(/\bTODO\b/g) || []).length;
  });

  ctx.summarize((bag, { id }) => {
    counts.set(id, bag.todos || 0);
    return bag.todos ? { todos: bag.todos } : null;
  });

  // one that asks nothing first: with an `ask`, the board puts its question, and the answers are the board's
  ctx.tool({
    name: 'todos',
    title: 'Count the TODOs',
    description: 'How many TODOs the words of this chat name, yours and the user’s.',
    input: { type: 'object', properties: {} },
    run: (input, { chat }) => ({ text: `${counts.get(chat) || 0} so far` }),
  });

  ctx.route(({ method, path }) => {
    if (method === 'GET' && path === '/hello') return { body: { word: `hello from ${ctx.name}` } };
    return null; // not its own: a 404
  });

  if (!ctx.socketPath) return;

  const server = createServer((req, res) => {
    if (!req.url.startsWith('/clock')) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });

    const tick = () => res.write(`data: ${new Date().toISOString()}\n\n`);
    const timer = setInterval(tick, 1000);

    tick();
    req.on('close', () => clearInterval(timer));
  });

  return new Promise(listening => server.listen(ctx.socketPath, listening));
}
