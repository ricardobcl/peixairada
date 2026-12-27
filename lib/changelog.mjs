// A release's notes (2026-11-27): CHANGELOG.md at the checkout's root, newest first, a section a release — a heading
// `## 0.2 — 27 November 2026` and its markdown down to the next `## `. A release is the commit that sets package.json's
// version (lib/version.mjs counts the patch from it), so `0.2` and `0.2.0` name the same one. The updater reads the
// sections between the release a board is on and the one it would take (server/update.mjs); the page shows them as a
// reply is shown, through md() and DOMPurify; scripts/release.mjs writes a new one at the top.
//
//   node lib/changelog.mjs [since]      — prints the sections after `since` (every one, without), newest first
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const CHANGELOG = 'CHANGELOG.md';
const NOTES_MAX = 6; // sections handed to the page at once: a board a long way behind reads the newest

export const NOTE_CHARS = 12_000; // a section's markdown, at most: `cut` refuses a longer one (scripts/release.mjs)

/** "0.2", "0.2.0", "v0.2.1" → [0, 2, 1]; null for anything else. */
export function verParts(version) {
  const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(version ?? '').trim());

  return match ? [Number(match[1]), Number(match[2]), Number(match[3] || 0)] : null;
}

/** -1, 0 or 1 as `left` is older than, the same as or newer than `right` — anything that is no version the oldest of all. */
export function verCmp(left, right) {
  const leftParts = verParts(left);
  const rightParts = verParts(right);

  if (!leftParts || !rightParts) return leftParts ? 1 : rightParts ? -1 : 0;

  for (let index = 0; index < 3; index++) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] < rightParts[index] ? -1 : 1;
  }

  return 0;
}

/** A release's name as people say it: `0.2` for 0.2.0, the patch only when there is one. */
export const relName = version => {
  const parts = verParts(version);

  return parts ? (parts[2] ? parts.join('.') : `${parts[0]}.${parts[1]}`) : String(version ?? '');
};

/** Markdown with each paragraph and bullet on one line: the page draws a line's end as one (`breaks`, for what people type
 *  in chats), and notes wrapped in the file came out ragged. A fence, a table and a line ended on purpose (two spaces, a
 *  backslash) stay as they are. */
export function unwrapped(md) {
  const out = [];
  let fence = false;

  for (const line of md.split('\n')) {
    const mark = /^\s*(?:```|~~~)/.test(line);
    const before = out.at(-1);
    const begins = mark || /^\s*(?:[-*+] |\d+[.)] |#{1,6} |>|\||<|$)/.test(line);
    const ended = before == null || /^\s*(?:#{1,6} |\||```|~~~|$)|(?: {2}|\\)$/.test(before);

    if (fence || begins || ended) out.push(line);
    else out[out.length - 1] = `${before} ${line.trim()}`;
    if (mark) fence = !fence;
  }

  return out.join('\n');
}

/** The sections of a changelog, in the file's order: {version, title — the rest of the heading's line, a date as a rule —,
 *  md}. A heading of another level two or one (not a version) ends a section; deeper ones are its own. */
export function changelogSections(text) {
  const out = [];
  let cur = null;

  for (const line of String(text || '').split('\n')) {
    const match = /^## +v?(\d+\.\d+(?:\.\d+)?)(?![\w.])[ \t]*(?:[—–:-][ \t]*)?(.*)$/.exec(line);

    if (match) {
      cur = { version: match[1], title: match[2].trim(), md: '' };
      out.push(cur);
    } else if (/^#{1,2} /.test(line)) cur = null;
    else if (cur) cur.md += `${line}\n`;
  }

  for (const section of out) section.md = unwrapped(section.md.trim()).slice(0, NOTE_CHARS);
  return out;
}

/** The sections newer than `from` and no newer than `to` (any, without), newest first, NOTES_MAX at most. */
export function notesBetween(text, from, to = null) {
  return changelogSections(text)
    .filter(section => verCmp(section.version, from) > 0 && (to == null || verCmp(section.version, to) <= 0))
    .sort((left, right) => verCmp(right.version, left.version))
    .slice(0, NOTES_MAX);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..');
  let text = '';

  try {
    text = readFileSync(join(dir, CHANGELOG), 'utf8');
  } catch {
    // no CHANGELOG.md: no notes
  }

  for (const section of notesBetween(text, process.argv[2] || '0.0.0')) {
    console.log(`## ${relName(section.version)}${section.title ? ` — ${section.title}` : ''}\n\n${section.md}\n`);
  }
}
