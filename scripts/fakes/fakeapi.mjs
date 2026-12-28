// A stand-in for Claude's API on loopback, for the real Claude Code in a lab (lib/reallab.mjs): what it "says" is a
// function's of the last words it was sent, streamed as the API does; nothing is spent and nothing leaves this Mac.
//   const api = await fakeApi((said, ask) => [{ type: 'tool_use', name: 'Bash', input: { command: 'ls' } }])
// `said`: the words since it last spoke, a tool's result too; `ask`: its messages, the names of its tools, whether an agent asks.
// Text or blocks come back; nothing, and it says "ok".
import { createServer } from 'node:http';

const textOf = content =>
  typeof content === 'string'
    ? content
    : (content || []).map(block => block.text ?? (block.content ? textOf(block.content) : '')).join('\n');

/** @param {(said: string, ask: { messages: any[], tools: any[], agent: boolean }) => any} answer */
export async function fakeApi(answer) {
  let count = 0;
  /** @type {string[]} */
  const heard = []; // the words of each ask that has tools: the chat's own

  const server = createServer(async (req, res) => {
    const pieces = [];

    for await (const piece of req) pieces.push(piece);

    if (req.url.split('?')[0] !== '/v1/messages') {
      res.writeHead(req.url.includes('count_tokens') ? 200 : 404, { 'content-type': 'application/json' });
      return res.end(req.url.includes('count_tokens') ? '{"input_tokens":10}' : '{}');
    }

    const body = JSON.parse(Buffer.concat(pieces).toString('utf8') || '{}');
    const nr = ++count;
    const messages = body.messages || [];

    const said = messages
      .slice(messages.findLastIndex(message => message.role === 'assistant') + 1)
      .map(message => textOf(message.content))
      .join('\n');

    const tools = body.tools || [];
    let blocks = null;

    if (tools.length) {
      heard.push(said);

      blocks = await answer(said, {
        messages,
        tools,
        agent: !!req.headers['x-claude-code-agent-id'],
      });
    }

    blocks = (typeof blocks === 'string' || !blocks ? [{ type: 'text', text: blocks || 'ok' }] : blocks).map(
      (block, index) => (block.type === 'tool_use' ? { id: `toolu_lab${nr}_${index}`, ...block } : block),
    );

    const usage = { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    const reason = blocks.some(block => block.type === 'tool_use') ? 'tool_use' : 'end_turn';
    const message = { id: `msg_lab${nr}`, type: 'message', role: 'assistant', model: body.model, stop_sequence: null };

    if (!body.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ...message, content: blocks, stop_reason: reason, usage }));
    }

    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);

    send('message_start', { message: { ...message, content: [], stop_reason: null, usage } });

    for (const [index, block] of blocks.entries()) {
      const tool = block.type === 'tool_use';

      send('content_block_start', {
        index,
        content_block: tool ? { ...block, input: {} } : { type: 'text', text: '' },
      });

      send('content_block_delta', {
        index,
        delta: tool
          ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) }
          : { type: 'text_delta', text: block.text },
      });

      send('content_block_stop', { index });
    }

    send('message_delta', { delta: { stop_reason: reason, stop_sequence: null }, usage: { output_tokens: 10 } });
    send('message_stop', {});
    res.end();
  });

  await new Promise(done => server.listen(0, '127.0.0.1', () => done(undefined)));
  server.unref();
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

  return { url: `http://127.0.0.1:${port}`, heard };
}
