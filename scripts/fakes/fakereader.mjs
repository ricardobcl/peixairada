#!/usr/bin/env node
// A stand-in for the claude -p that reads the lunch menus (2026-10-18; READER_BIN): reads the one stream-json message on
// stdin, answers as print mode does — a `result` line with `structured_output` — from FAKEREADER_FILE, a JSON object:
//   { reads: { <words in the prompt>: <a read: {isMenu, kind, days, price, closed}> }, slack: {places: [...]}, fail: <words> }
// A Slack look (2026-12-24) is told by `looks`, [{ match, answer, calls: [{ name, input, result, failed }], ms }]: the first
// whose `match` (a regex) is in the prompt, its calls printed as claude's stream has them.
// The first key of `reads` found in the prompt's text (a caption, a place's name) is the answer; none, not a menu. A
// run with --allowedTools (the Slack read) answers `slack`. A prompt holding `fail`'s words ends with no answer. Every
// run is a line in FAKEREADER_LOG: slack, or the key it answered with (none when none). One holding `hold`'s words is never
// answered: it waits till it is ended. One holding `lost`'s has no network: a line for each try, as claude's stream has them. One holding `prose`'s is answered in words, not in the shape asked for.
import { appendFileSync, readFileSync } from 'node:fs';

let data = {};

try {
  data = JSON.parse(readFileSync(process.env.FAKEREADER_FILE, 'utf8'));
} catch {
  // no FAKEREADER_FILE: no answers
}

const slack = process.argv.includes('--allowedTools');
let raw = '';

/** A Slack look played: its calls and their answers on the stream, then its answer. */
function answerLook({ match, answer, calls = [], ms = 0 }) {
  const line = value => process.stdout.write(`${JSON.stringify(value)}\n`);

  if (process.env.FAKEREADER_LOG) appendFileSync(process.env.FAKEREADER_LOG, `look ${match}\n`);

  calls.forEach(({ name, input, result, failed = false }, index) => {
    const id = `toolu_look${index}`;

    line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });

    line({
      type: 'user',
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: result, is_error: failed }] },
    });
  });

  setTimeout(
    () => line({ type: 'result', subtype: 'success', is_error: false, result: 'done', structured_output: answer }),
    ms,
  );
}

process.stdin.setEncoding('utf8');

process.stdin.on('data', chunk => {
  raw += chunk;
});

process.stdin.on('end', () => {
  let text = '';

  try {
    text = JSON.parse(raw.split('\n')[0])
      .message.content.filter(block => block.type === 'text')
      .map(block => block.text)
      .join('\n');
  } catch {
    // not a message of claude's stream on stdin: no text
  }

  const look = slack && (data.looks || []).find(step => new RegExp(step.match).test(text));

  if (look) return void answerLook(look);
  const key = slack ? 'slack' : Object.keys(data.reads || {}).find(words => text.includes(words)) || 'none';

  if (process.env.FAKEREADER_LOG) appendFileSync(process.env.FAKEREADER_LOG, `${key}\n`);

  if (data.fail && text.includes(data.fail)) {
    process.stdout.write(`${JSON.stringify({ type: 'result', is_error: true, result: 'fake failure' })}\n`);
    return;
  }

  if (data.hold && text.includes(data.hold)) {
    setInterval(() => {}, 1000);
    return;
  }

  if (data.lost && text.includes(data.lost)) {
    let attempt = 0;

    setInterval(() => {
      attempt++;

      process.stdout.write(
        `${JSON.stringify({ type: 'system', subtype: 'api_retry', attempt, max_retries: 10, retry_delay_ms: 100, error_status: null, error: 'unknown' })}\n`,
      );
    }, 100);

    return;
  }

  if (data.prose && text.includes(data.prose)) {
    process.stdout.write(
      `${JSON.stringify({ type: 'result', is_error: false, result: `I would rather not: ${text}` })}\n`,
    );

    return;
  }

  const answer = slack
    ? data.slack || { places: [] }
    : data.reads?.[key] || { isMenu: false, kind: 'other', days: [], price: null, closed: null };

  process.stdout.write(
    `${JSON.stringify({ type: 'system', subtype: 'init' })}\n${JSON.stringify({
      type: 'result',
      subtype: 'success',
      is_error: false,
      result: JSON.stringify(answer),
      structured_output: answer,
    })}\n`,
  );
});
