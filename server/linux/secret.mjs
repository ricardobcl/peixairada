// A secret in the desktop's keyring (GNOME Keyring, KWallet) by libsecret's secret-tool, where a Mac has its keychain.
// The secret goes in on stdin and comes out on stdout: never an argument, which every account can read.
import { execFile } from 'node:child_process';
import { findBin } from '../bins.mjs';

const ASK_MS = 60_000; // a locked keyring asks you for its password

const tool = () => findBin('secret-tool', 'a token cannot be kept in the keyring');
const attributes = (service, account) => ['service', service, 'account', account];

function run(args, input = '') {
  const bin = tool();

  if (!bin) return Promise.reject(new Error('secret-tool is not installed (the package libsecret)'));

  return new Promise((done, fail) => {
    const child = execFile(bin, args, { timeout: ASK_MS }, (error, out, err) =>
      error ? fail(Object.assign(error, { said: String(err || '').trim() })) : done(String(out)),
    );

    child.stdin.on('error', () => {}); // one that ended before it read: its exit says why
    child.stdin.end(input);
  });
}

/** `{ secret }`, or `{ why }` when the keyring could not be asked; neither when it holds none. */
export async function readSecret(service, account) {
  try {
    return { secret: (await run(['lookup', ...attributes(service, account)])).trim() || null };
  } catch (error) {
    // exit 1 and not a word is its "none"
    return error.code === 1 && !error.said ? { secret: null } : { secret: null, why: error.said || error.message };
  }
}

/** Kept, or with an empty `secret` forgotten; a throw says why not. */
export async function keepSecret(service, account, secret) {
  try {
    if (secret) await run(['store', `--label=${service}`, ...attributes(service, account)], secret);
    else await run(['clear', ...attributes(service, account)]);
  } catch (error) {
    if (!secret && error.code === 1 && !error.said) return; // there was none
    throw new Error(error.said?.split('\n')[0] || error.message, { cause: error });
  }
}
