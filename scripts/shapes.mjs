#!/usr/bin/env node
// The kinds of line Claude Code writes in its transcripts, held against the ones somebody has looked at (scripts/shapes.json:
// what the board's reader and its tests name, and what 2.1.358 wrote in the lab, 2026-12-31). The format is nobody's
// promise, and a line of a kind the board does not know is let go in silence, or drawn as your own words: one such went
// unseen for seven weeks. So a release looks first (.claude/skills/release).
//   node scripts/shapes.mjs            the kinds not on the list, in the 200 transcripts written last: how many, by which
//                                      versions of Claude Code; exit 1 when there is one
//   node scripts/shapes.mjs --all      in every transcript
//   node scripts/shapes.mjs --keep     …and put on the list, once somebody has looked at what the board does with each
// It only reads (CLAUDE_DIR, else ~/.claude), and says a line's type and flags, never its words, but for the tag Claude Code
// put around some (`user <task-notification>`). One of those may be yours, and the list is public: --keep leaves them to you.
import { createReadStream, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const LIST = process.env.SHAPES_FILE || fileURLToPath(new URL('./shapes.json', import.meta.url)); // its own test's
const PROJECTS = join(process.env.CLAUDE_DIR || join(homedir(), '.claude'), 'projects');
const NEWEST = 200;
const args = process.argv.slice(2);
const odd = args.filter(arg => !['--all', '--keep'].includes(arg));

if (odd.length) {
  console.error('usage: node scripts/shapes.mjs [--all] [--keep]');
  process.exit(2);
}

/** A name of Claude Code's own, or `?`: a value that reads like anything else is not said. */
const name = value => (value == null ? '-' : /^[\w-]{1,40}$/.test(String(value)) ? String(value) : '?');

const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
const WRAPPED = /<([a-z]+(?:[-_][a-z]+)+)[\s>]/;

/** What stands around the words of a prompt, near its start and closed further on: `<pasted_content …>`. */
function wrapping(content) {
  const text = typeof content === 'string' ? content : content?.find?.(block => block?.type === 'text')?.text;
  const said = String(text || '').replace(REMINDER, '');
  const tag = WRAPPED.exec(said.slice(0, 400))?.[1];

  return tag && said.includes(`</${tag}`) ? tag : null; // its end may carry an id too
}

/** What kinds of line it is: its type, with what the board tells lines of that type apart by; and what is around its words,
 *  where they would be drawn as yours. */
function shapesOf(line) {
  const from = origin => (origin?.kind ? ` from:${name(origin.kind)}` : '');

  switch (line.type) {
    case 'system':
      return [`system ${name(line.subtype)}`];

    case 'attachment': {
      const { type, commandMode, origin } = line.attachment || {};

      return [`attachment ${name(type)}${commandMode ? ` ${name(commandMode)}` : ''}${from(origin)}`];
    }

    case 'queue-operation':
      return [`queue-operation ${name(line.operation)}`];
    case 'assistant':
      return [
        `assistant ${name(line.message?.stop_reason)}${line.message?.model === '<synthetic>' ? ' synthetic' : ''}`,
      ];

    case 'user': {
      const { content } = line.message || {};
      const answers = Array.isArray(content) && content.some(block => block?.type === 'tool_result');
      const flags = ['isMeta', 'isCompactSummary'].filter(flag => line[flag]);
      const tag = !answers && !flags.length && wrapping(content);
      const turn = line.turnOrigin ? ` turn:${name(line.turnOrigin)}` : '';

      return [
        `${['user', ...(answers ? ['tool_result'] : []), ...flags].join(' ')}${from(line.origin)}${turn}`,
        ...(tag ? [`user <${tag}>`] : []),
      ];
    }

    default:
      return [name(line.type)];
  }
}

const dirs = path => {
  try {
    return readdirSync(path);
  } catch {
    return []; // a file among the folders, or no folder at all: nothing in it
  }
};

const files = dirs(PROJECTS)
  .flatMap(slug =>
    dirs(join(PROJECTS, slug))
      .filter(file => file.endsWith('.jsonl'))
      .map(file => join(PROJECTS, slug, file)),
  )
  .map(path => ({ path, at: statSync(path, { throwIfNoEntry: false })?.mtimeMs || 0 }))
  .sort((one, other) => other.at - one.at)
  .slice(0, args.includes('--all') ? undefined : NEWEST);

if (!files.length) {
  console.error(`no transcripts under ${PROJECTS}`);
  process.exit(2);
}

const seen = new Map();

for (const { path } of files) {
  for await (const raw of createInterface({ input: createReadStream(path), crlfDelay: Infinity })) {
    let line;

    try {
      line = JSON.parse(raw);
    } catch {
      continue; // one still being written, or cut
    }

    if (!line || typeof line !== 'object' || line.isSidechain) continue;

    for (const shape of shapesOf(line)) {
      const row = seen.get(shape) || { count: 0, versions: new Set() };

      row.count++;
      if (/^[\d.]+$/.test(line.version)) row.versions.add(line.version);
      seen.set(shape, row);
    }
  }
}

const known = JSON.parse(readFileSync(LIST, 'utf8'));

const fresh = [...seen]
  .filter(([shape]) => !known.includes(shape))
  .sort(([, one], [, other]) => other.count - one.count);

const inOrder = (one, other) => one.localeCompare(other, 'en', { numeric: true });

console.log(`${files.length} transcripts, ${seen.size} kinds of line, ${fresh.length} not on the list`);

for (const [shape, { count, versions }] of fresh) {
  const range = [...versions].sort(inOrder);

  console.log(
    `${String(count).padStart(8)}  ${shape}${range.length ? `  (${[...new Set([range[0], range.at(-1)])].join(' to ')})` : ''}`,
  );
}

const tags = fresh.filter(([shape]) => shape.includes('<'));

if (args.includes('--keep')) {
  const kept = fresh.filter(row => !tags.includes(row)).map(([shape]) => shape);

  writeFileSync(LIST, `${JSON.stringify([...known, ...kept].sort(inOrder), null, 2)}\n`);
  if (kept.length) console.log(`${kept.length} on the list now`);

  if (tags.length) {
    console.log('The tags are yours to write in scripts/shapes.json: one of them may be your own words.');
  }

  process.exitCode = tags.length ? 1 : 0;
} else if (fresh.length) {
  console.log('Look at what the board does with each (server/transcript/fold.mjs), then --keep puts them on the list.');
  process.exitCode = 1;
}
