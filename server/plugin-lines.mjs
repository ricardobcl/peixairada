// What a plugin prints, in the server's log (2026-12-26): a line the first time it comes, then once an hour at most, with
// how often it came meanwhile. One said at every look, a login that has ended or a Mac offline, wrote itself every few
// minutes for days, and the few lines that name a real fault stood among thousands of it.
import { createHash } from 'node:crypto';

const SAME_MS = 3600_000;
const LINES_MAX = 200; // told apart, a stream; past them the one written longest ago is new again
const GOES_ON = /^($|[\s\]})])/; // a stack's frames, a value's fields and its close: of the line before, written or left out with it

/** A stream's lines as `say` is to have them.
 *  @param {(line: string) => void} say
 *  @returns {(line: string) => void} */
export function linesOnce(say, now = Date.now) {
  const seen = new Map(); // a line, by its hash → when it was last written, and how often it came since
  let written = true;

  return line => {
    if (GOES_ON.test(line)) {
      if (written) say(line);
      return;
    }

    const key = createHash('sha1').update(line).digest('base64');
    const was = seen.get(key);
    const at = now();

    written = !was || at - was.at >= SAME_MS;

    if (!written) {
      was.again++;
      return;
    }

    seen.delete(key); // last again, in the order they were written
    seen.set(key, { at, again: 0 });
    if (seen.size > LINES_MAX) seen.delete(seen.keys().next().value);
    say(was?.again ? `${line} … (again, ${was.again + 1} times)` : line);
  };
}
