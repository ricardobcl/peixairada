// The board proved before its key goes to it, for what calls it from a terminal (2026-12-31): scripts/update.mjs, which
// imports this, and scripts/board.sh, which runs it. A board that is down, or starting again as an update has it do, leaves
// its port to whoever takes it, and both sent the key to whatever answered. What answers is asked for the HMAC of a nonce
// under the key (`aliveProof` in server/key.mjs), and is sent no key, only that.
//   PORT=7331 STATE_FILE=… node lib/boardproof.mjs     exit 0 proven, or no key here to give away; 1 not; 7 nothing answers
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PORT = process.env.PORT || '7331';
export const STATE =
  process.env.STATE_FILE || join(homedir(), 'Library', 'Application Support', 'peixAIrada', 'state.json');
export const KEY_AT = join(dirname(STATE), 'key');

/** The key as its file has it now, or none. */
export const keyNow = () => {
  try {
    return readFileSync(KEY_AT, 'utf8').trim();
  } catch {
    return '';
  }
};

export const NOT_IT = `what answers on 127.0.0.1:${PORT} did not show that it holds the key in ${KEY_AT}, so it was not sent it: another program has the board's port, or the board runs on another state folder or from before 2026-11-06`;

/** Whether what answers on the board's port holds `key`: true, false, or null for nothing that answers. */
export async function boardProven(key) {
  const nonce = randomBytes(16).toString('hex');

  try {
    const answer = await fetch(`http://127.0.0.1:${PORT}/api/alive`, {
      headers: { 'x-peix-nonce': nonce },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    });

    return answer.headers.get('x-peix-proof') === createHmac('sha256', key).update(`peix-alive:${nonce}`).digest('hex');
  } catch {
    return null; // refused, cut off or too slow: nothing that can be asked
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const key = keyNow();
  const proven = !key || (await boardProven(key));

  if (proven === false) console.error(NOT_IT);
  if (proven === null) console.error(`nothing answers on 127.0.0.1:${PORT}`);
  process.exitCode = proven ? 0 : proven === null ? 7 : 1; // 7: curl's own for a port nobody holds
}
