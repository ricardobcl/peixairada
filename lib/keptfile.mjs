// A JSON file the board keeps, read (2026-12-31): nothing that did not read is written over. One that makes no sense — cut
// short, emptied, a hand edit's slip — is set aside as `<file>.bad-<ms>`, and its keeper starts afresh. One that could
// not be read at all — its permissions, the disk — may be whole: it is left where it is, and its keeper saves nothing.
import { readFileSync, renameSync } from 'node:fs';

/** @typedef {{ value?: any, text?: string, bad?: string, unread?: boolean, why?: string }} Read */

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

/** What `file` holds (`value`, and its `text`), nothing at all for no file, or `why` not: `bad`, where it was set aside,
 *  or `unread`, left as it is. @param {(value: any) => boolean} [holds] what it has to hold
 *  @returns {Read} */
export function readKept(file, holds = isObject) {
  let text;
  let why = 'it holds something else';

  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    return error.code === 'ENOENT' ? {} : { unread: true, why: error.message };
  }

  try {
    const value = JSON.parse(text);

    if (holds(value)) return { value, text };
  } catch (error) {
    why = error.message;
  }

  const bad = `${file}.bad-${Date.now()}`;

  try {
    renameSync(file, bad);
    return { bad, why };
  } catch (error) {
    return { unread: true, why: `${why}, and it could not be kept as ${bad}: ${error.message}` };
  }
}
