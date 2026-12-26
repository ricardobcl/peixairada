// A file as it stood before what Claude did to it since your last word: what its tab compares with when it is opened
// after the edits were made (js/file/tabs.js). Read off the chat's transcript, where each edit's result has the lines it
// changed and, for a short file, the whole text it began from. Edits a command made are in none of them: they are
// known only to a tab that was open.
import { open } from 'node:fs/promises';

const BACK_MAX = 4e6; // of the transcript's end: past it the edits are not looked for

/** The transcript's lines from its end, the last first; the one its start cuts is no JSON, and passed over. */
async function lastLines(file) {
  let handle;

  try {
    handle = await open(file);
    const { size } = await handle.stat();
    const bytes = Buffer.alloc(Math.min(size, BACK_MAX));
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, size - bytes.length);

    return bytes.toString('utf8', 0, bytesRead).split('\n').reverse();
  } catch {
    return []; // gone, or not to be read: the file is shown with nothing marked
  } finally {
    await handle?.close();
  }
}

/** `text` with an edit's hunks taken back; null where it does not hold the lines the edit left. An edit's own lines
 *  have their tabs written as spaces, so a line is known by what follows its indent. */
export function takenBack(text, hunks) {
  const lines = text.split('\n');

  for (const { newStart, lines: rows } of [...hunks].reverse()) {
    const was = [];
    let at = Math.max(0, newStart - 1);
    const from = at;

    for (const row of rows) {
      if (row[0] === '\\') continue; // no newline at its end

      if (row[0] === '-') {
        was.push(row.slice(1));
        continue;
      }

      if (lines[at]?.trimStart() !== row.slice(1).trimStart()) return null;
      if (row[0] === ' ') was.push(lines[at]);
      at++;
    }

    lines.splice(from, at - from, ...was);
  }

  return lines.join('\n');
}

/**
 * What a file's text was before the first edit of Claude's since your last word, or null: none was made, it is a new
 * file, or it was changed some other way since.
 * @param {any} session
 * @param {string[]} paths the names it goes by
 * @param {string} text as it is now
 */
export async function beforeWord(session, paths, text) {
  if (!session.lastUserAt || !paths.some(path => session.touched.has(path))) return null;
  let was = text;
  let edits = 0;

  for (const row of await lastLines(session.file)) {
    if (!row.includes('"structuredPatch"')) continue;
    let line;

    try {
      line = JSON.parse(row);
    } catch {
      continue; // cut by where the read began
    }

    if (line.timestamp < session.lastUserAt) break;
    const { filePath, originalFile, structuredPatch, type } = line.toolUseResult || {};

    if (!paths.includes(filePath) || !Array.isArray(structuredPatch)) continue;
    if (type === 'create') return null;
    edits++;
    if (typeof originalFile === 'string') was = originalFile;
    else if (was !== null) was = takenBack(was, structuredPatch);
  }

  return edits ? was : null;
}
