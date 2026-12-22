// Claude asked once, for a plugin (API 9, 2026-12-22: ctx.reader): words in, an answer in the shape of a schema back. It
// is the board's own reader (runReader, lunch.mjs) with nothing to reach: no tool, no MCP server, none of your settings,
// an empty folder. Each asks for your plan's use, so it is for a press; what the board holds it to is one at a time a
// plugin, PROMPT_MAX and READ_MS, and its end with the plugin's. The prompt goes in on stdin, and neither it nor the
// answer is logged, only that it was asked; the schema and the model ride argv, which any program here may read.
import { runReader } from './lunch.mjs';

const PROMPT_MAX = 60_000; // characters
const SCHEMA_MAX = 20_000;
const READ_MS = 60_000; // unless it says less, or more up to `most`
const MODEL = /^[a-z0-9][\w.:[\]-]{0,79}$/i; // never one claude would read as an option

const reading = new Map(); // a plugin → what ends the one it waits for

/** `arg` {prompt, schema, timeout, model} asked for `plugin`: the answer, or a throw in words. `most`: the longest it may
 *  take, short of a route's own, so that a call can still say how it ended. */
export async function askReader(plugin, arg, most) {
  const prompt = typeof arg?.prompt === 'string' ? arg.prompt : '';
  const { schema, model = null } = arg ?? {};
  const timeout = Math.min(most, Math.max(1000, Number(arg?.timeout) || READ_MS));

  if (!prompt.trim()) throw new Error('reader: no prompt');

  if (prompt.length > PROMPT_MAX) {
    throw new Error(`too much to ask Claude at once: ${prompt.length} characters, ${PROMPT_MAX} at most`);
  }

  if (!schema || typeof schema !== 'object' || schema.type !== 'object') {
    throw new Error('reader: a JSON schema of an object');
  }

  if (JSON.stringify(schema).length > SCHEMA_MAX) {
    throw new Error(`reader: a schema of ${SCHEMA_MAX} characters at most`);
  }

  if (model !== null && !MODEL.test(String(model))) throw new Error('reader: no such model');
  if (reading.has(plugin)) throw new Error('Claude is still answering the last one: one at a time');

  const stop = new AbortController();

  reading.set(plugin, stop);
  console.log(`[peixairada] plugin ${plugin.name} asks Claude`);

  try {
    return await runReader({ content: [{ type: 'text', text: prompt }], schema, model, timeout, signal: stop.signal });
  } finally {
    if (reading.get(plugin) === stop) reading.delete(plugin);
  }
}

/** The one a plugin waits for ended, as the plugin is. */
export function endReader(plugin) {
  reading.get(plugin)?.abort();
  reading.delete(plugin);
}
