// The board, as the plugin reaches it: its own server on this Mac, by the address and the key file it left beside the
// plugin (server/slack/inchat.mjs). The key goes out only after what answers has proved it holds it (aliveProof), and is
// asked for a proof again after every failure: a board that restarts leaves its port free a moment.
const enc = new TextEncoder();
const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');

const joined = (left, right) => new Uint8Array([...left, ...new Uint8Array(right)]);
const sha256 = bytes => crypto.subtle.digest('SHA-256', bytes);

/** HMAC-SHA256 by hand: of crypto.subtle a plugin of Claude Code's has the digest alone. */
async function hmac(key, message) {
  const block = new Uint8Array(64);

  block.set(key.length > 64 ? new Uint8Array(await sha256(key)) : key);
  const pad = byte => block.map(one => one ^ byte);

  return sha256(joined(pad(0x5c), await sha256(joined(pad(0x36), message))));
}

let proven = null; // the board's address and key, once it proved it holds that key

/** What the board left beside the plugin: its address, where its key is, whether Slack is on. */
export async function boardFile($) {
  return JSON.parse(await $.fs.read(`${$.plugin.root}/../board.json`));
}

async function prove($) {
  const { url, keyFile } = await boardFile($);
  const key = (await $.fs.read(keyFile)).trim();
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const answer = await $.http.fetch(`${url}api/alive`, { headers: { 'x-peix-nonce': nonce }, timeoutMs: 5000 });
  const proof = hex(await hmac(enc.encode(key), enc.encode(`peix-alive:${nonce}`)));

  if (answer.headers['x-peix-proof'] !== proof) throw new Error('what answers is not the board');
  return { url, key };
}

/** The board asked, `path` under its address: its answer, or a throw in its own words. */
export async function askBoard($, method, path, body = null, timeoutMs = 10_000) {
  let answer;

  try {
    proven ||= await prove($);

    answer = await $.http.fetch(`${proven.url}${path}`, {
      method,
      timeoutMs,
      headers: { 'x-peix-key': proven.key, ...(body && { 'content-type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) }),
    });
  } catch (error) {
    proven = null;
    throw Object.assign(new Error('the board does not answer'), { cause: error });
  }

  let said = {};

  try {
    said = JSON.parse(answer.text || '{}');
  } catch {
    // no words of the board's: its status says enough
  }

  if (answer.ok) return said;
  if (answer.status === 401) proven = null; // a new key
  throw Object.assign(new Error(said.error || `the board answered ${answer.status}`), {
    status: answer.status,
    maybe: !!said.maybe,
  });
}
