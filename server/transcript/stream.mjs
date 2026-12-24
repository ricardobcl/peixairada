// What the tools of a `claude -p` answered (2026-12-24), off its stream-json output: a loop's round and a Slack look are
// told by the tool's own words, never by what their claude says of them.
import { resultText } from './text.mjs';

/** Every call in the output with its answer, in the order they were made: `{name, input, text, failed}`, `text` null while
 *  none came. */
export function callsIn(output) {
  const calls = new Map();

  for (const line of output.split('\n')) {
    if (!/"tool_(?:use|result)"/.test(line)) continue;
    let content;

    try {
      content = JSON.parse(line).message?.content;
    } catch {
      continue; // a line cut short, as the last of a run that was stopped
    }

    for (const block of Array.isArray(content) ? content : []) {
      if (block?.type === 'tool_use') {
        calls.set(block.id, { name: String(block.name), input: block.input || {}, text: null, failed: false });
      } else if (block?.type === 'tool_result' && calls.has(block.tool_use_id)) {
        Object.assign(calls.get(block.tool_use_id), { text: resultText(block), failed: !!block.is_error });
      }
    }
  }

  return [...calls.values()];
}
