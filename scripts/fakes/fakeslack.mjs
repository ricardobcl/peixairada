#!/usr/bin/env node
// A Slack connector for a real Claude Code in a lab (2026-12-27): an MCP server over stdio, its answers made up
// (slackwords.mjs). FAKESLACK is a JSON file, `{ "<channel>:<ts>": {place, messages: [{who, at, text}]} }`, read at every
// call: a thread it does not have is Slack's own refusal. It posts nothing: there is no tool to.
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { threadSaid } from './slackwords.mjs';

const say = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

const TOOLS = [
  {
    name: 'slack_read_thread',
    description: 'Reads a thread',
    inputSchema: {
      type: 'object',
      properties: { channel_id: { type: 'string' }, message_ts: { type: 'string' } },
      required: ['channel_id', 'message_ts'],
    },
    annotations: { readOnlyHint: true },
  },
];

/** @param {{arguments: {channel_id?: string, message_ts?: string}}} call */
function called({ arguments: input = {} }) {
  const thread = JSON.parse(readFileSync(process.env.FAKESLACK, 'utf8'))[`${input.channel_id}:${input.message_ts}`];

  if (!thread) return { isError: true, content: [{ type: 'text', text: 'channel_not_found' }] };
  const messages = thread.messages.map(message => ({ ...message, at: new Date(message.at) }));

  return { content: [{ type: 'text', text: threadSaid(messages, { place: thread.place }) }] };
}

createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line);

  if (id === undefined) return; // a notification

  if (method === 'initialize') {
    say({
      id,
      result: {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'fakeslack', version: '1' },
      },
    });
  } else if (method === 'tools/list') say({ id, result: { tools: TOOLS } });
  else if (method === 'tools/call') say({ id, result: called(params) });
  else say({ id, result: {} });
});
