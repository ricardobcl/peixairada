// The board's server, as the window finds it: proved before it is trusted with anything, and started when it is the service
// (scripts/systemd.sh) and stopped. Mac: mac/Sources/ServerController.swift.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';
import { redacted } from './rules.mjs';

const UNIT = 'peixairada.service';
const asked = Number(GLib.getenv('PORT'));

export const PORT = Number.isInteger(asked) && asked > 0 && asked < 65536 ? asked : 7331;
export const ORIGIN = `http://127.0.0.1:${PORT}`;

/** A folder of XDG's, which says a relative one is to be ignored. */
export const stateDir = GLib.build_filenamev([GLib.get_user_state_dir(), 'peixairada']);

export const log = text => printerr(`[peixairada app] ${redacted(text)}`); // the journal has it, or the terminal

/** The board's key, a file beside the server's state, or null: none yet, or none that is one. */
export function boardKey() {
  try {
    const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([stateDir, 'key']));
    const key = new TextDecoder().decode(bytes).trim();

    return /^[0-9a-f]{64}$/i.test(key) ? key : null;
  } catch {
    return null; // before the server's first boot there is none
  }
}

/** Sixteen bytes of the kernel's, in hex: GLib's own numbers can be told from the ones before, and answered in advance. */
function unguessed() {
  const kernel = Gio.File.new_for_path('/dev/urandom').read(null);

  try {
    return [...kernel.read_bytes(16, null).toArray()].map(byte => byte.toString(16).padStart(2, '0')).join('');
  } finally {
    kernel.close(null); // at once: one is opened at every look, and an idle window hardly collects its garbage
  }
}

const session = new Soup.Session({ timeout: 2, proxy_resolver: null });

Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

/** What answers on the port: 'ours', 'silent', 'slow' — something took the call and said nothing in time, as a server held
 *  up or a computer just awake does — or 'stranger'. It is sent a nonce and no key: only the board can answer
 *  with the nonce's HMAC under the key (aliveProof, server/key.mjs). */
export async function probe() {
  const key = boardKey();

  if (!key) return 'silent';

  const nonce = unguessed();
  const message = Soup.Message.new('GET', `${ORIGIN}/api/alive`);

  message.set_flags(Soup.MessageFlags.NO_REDIRECT);
  message.request_headers.append('X-Peix-Nonce', nonce);

  try {
    await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, null);
  } catch (error) {
    return error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.TIMED_OUT) ? 'slow' : 'silent';
  }

  const want = GLib.compute_hmac_for_string(
    GLib.ChecksumType.SHA256,
    new TextEncoder().encode(key),
    `peix-alive:${nonce}`,
    -1,
  );

  return message.status_code === 204 && message.response_headers.get_one('X-Peix-Proof') === want ? 'ours' : 'stranger';
}

/** The service asked for by systemd: 'start' or 'restart'. Its word on it: null, or why not. */
export function service(verb) {
  return new Promise(resolve => {
    try {
      const run = Gio.Subprocess.new(['systemctl', '--user', verb, UNIT], Gio.SubprocessFlags.STDERR_PIPE);

      run.communicate_utf8_async(null, null, (_, result) => {
        try {
          const [, , said] = run.communicate_utf8_finish(result);

          resolve(run.get_successful() ? null : said.trim() || `systemctl ended with ${run.get_exit_status()}`);
        } catch (error) {
          resolve(error.message);
        }
      });
    } catch (error) {
      resolve(error.message); // no systemd here
    }
  });
}

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Until it is the board that answers, or something else does, or `tries` looks a quarter of a second apart went by. */
export async function waitUp(tries) {
  let said = await probe();

  while ((said === 'silent' || said === 'slow') && tries-- > 0) {
    await sleep(250);
    said = await probe();
  }

  return said;
}
