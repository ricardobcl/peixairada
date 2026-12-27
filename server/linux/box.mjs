// The box a goal loop's round runs in on Linux (2026-12-27): what macOS's sandbox does for one on a Mac
// (../loops/goals/box.mjs, which says what is to be kept from it), of two programs, neither of them root's:
//   · pasta (passt) gives it a network of its own with a way out and none to this computer: not the board's port, nor
//     any other here, nor a socket with no file. Alone, bubblewrap has all of the network or none
//   · bubblewrap gives it files, processes and sockets of its own. The state folder is an empty one but for the folders
//     rounds work in, the setup is only read, and no folder above either can be moved aside: each is a mount, which
//     cannot be. By a folder and never by a file: one the board writes anew, by a rename, would be out of its cover
// A Linux has ways out that a Mac has no like of, each a socket of a program that would start another outside: systemd's
// and the session's D-Bus, podman's and docker's, tmux's, an editor's, the screen's own. /run and /tmp are its own, empty
// but for what signs (ssh's agent, gpg's), and a socket anywhere else that listens as it starts is covered.
// It sees none of the board's processes, and Claude Code's list of those is its own: a pid in here means another out there.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { findBin } from '../bins.mjs';
import { CLAUDE_DIR, HOST, PORT, ROOT } from '../env.mjs';

const RESOLV = join(import.meta.dirname, 'box-resolv.conf');
const TRY_MS = 10_000;
const AGAIN_MS = 60_000;
const OWN = ['/run', '/tmp']; // empty in it

/** @typedef {{ state: string, terms: string, setup: string[], open: string[], key: string, real: (path: string) => string,
 *    above: (path: string) => string[] }} Rooms the board's folders by their real paths: `setup` those the setup file is in,
 *    `open` the ones in `state` a round works in */

const under = (path, dir) => path === dir || path.startsWith(dir === '/' ? dir : `${dir}/`);
const isDir = path => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

const writable = dir => {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

const isSocket = path => {
  try {
    return lstatSync(path).isSocket();
  } catch {
    return false; // gone, or in a folder that is not this user's to enter: nor is it a round's
  }
};

/** The sockets with a file that something listens on now. */
const listening = () => {
  const paths = readFileSync('/proc/net/unix', 'utf8')
    .split('\n')
    .map(line => /^\S+ \S+ \S+ 00010000 .*? (\/.*)$/.exec(line)?.[1]);

  return [...new Set(paths)].filter(path => path && isSocket(path));
};

/** What signs a commit or a fetch, let in. gpg's folder is read there and not written: a round could name a program in its
 *  gpg-agent.conf, have the agent read it again, and that would be started outside. */
function agents(real) {
  const run = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid()}`;

  return [process.env.SSH_AUTH_SOCK, join(run, 'gnupg')].filter(path => path && existsSync(path)).map(real);
}

/** bubblewrap's argv for a command in `cwd`; a throw where no box can hold.
 *  @param {Rooms} rooms @param {string} cwd */
export function bwrapArgs({ state, terms, setup, open, real, above }, cwd) {
  const at = real(cwd);
  const signs = agents(real);
  const gnupg = real(process.env.GNUPGHOME || join(homedir(), '.gnupg'));
  const runtime = process.env.XDG_RUNTIME_DIR && real(process.env.XDG_RUNTIME_DIR);
  const own = [...OWN, ...(runtime && !OWN.some(dir => under(runtime, dir)) ? [runtime] : [])].map(real);
  const inOwn = path => own.some(dir => under(path, dir) && path !== dir);

  // a folder with others' sockets in it cannot be given to a round whole
  if (own.some(dir => under(dir, at)) || under(at, '/run/user')) throw new Error(`a round cannot work in ${cwd}`);
  const buried = setup.find(dir => [at, real(homedir()), state].some(path => under(path, dir)));

  if (buried && !under(buried, state)) throw new Error(`the setup file is in ${buried}, where rounds work`);

  const needed = [ROOT, dirname(process.execPath), homedir(), CLAUDE_DIR, at].map(real).filter(inOwn);
  const outer = [terms, ...setup].filter(path => !under(path, state));
  const parents = [...new Set([state, ...outer].flatMap(above))].filter(dir => !own.includes(dir));
  const held = parents.filter(dir => dir !== '/' && writable(dirname(dir))).sort((one, two) => one.length - two.length);
  const sessions = real(join(CLAUDE_DIR, 'sessions'));
  const resolv = real('/etc/resolv.conf');
  const bind = path => ['--bind', path, path];

  const back = [...needed, ...held].filter(inOwn); // seen again in the empty ones, with whatever listens in them

  const covered = path =>
    under(path, state) ||
    under(path, terms) ||
    (own.some(dir => under(path, dir)) && !back.some(dir => under(path, dir)));

  const sockets = listening().filter(path => !covered(real(path)) && !signs.some(sign => under(real(path), sign)));

  return [
    ...['--unshare-user', '--uid', String(process.getuid()), '--gid', String(process.getgid())],
    ...['--unshare-pid', '--unshare-ipc', '--new-session'],
    '--die-with-parent', // the outer one's end is the inner's, and all it started
    ...['--bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--ro-bind', '/sys', '/sys'],
    ...own.flatMap(dir => ['--tmpfs', dir]),
    ...[...new Set(needed)].sort((one, two) => one.length - two.length).flatMap(bind),
    ...signs.filter(path => inOwn(path)).flatMap(bind),
    ...(existsSync(resolv) ? ['--ro-bind', resolvOf(state), resolv] : []),
    ...held.flatMap(bind),
    ...sockets.flatMap(path => ['--ro-bind', '/dev/null', path]),
    ...[...setup.filter(dir => outer.includes(dir)), ...(isDir(gnupg) ? [gnupg] : [])].flatMap(dir => [
      '--ro-bind',
      dir,
      dir,
    ]),
    ...['--tmpfs', state],
    ...open.filter(isDir).flatMap(bind),
    ...(isDir(sessions) ? ['--tmpfs', sessions] : []),
    ...['--remount-ro', state],
    ...(outer.includes(terms) ? ['--tmpfs', terms, '--remount-ro', terms] : []),
    ...['--chdir', at],
  ];
}

const PASTA = [
  ...['--config-net', '--quiet'], // bubblewrap makes the space for its processes: --no-pidns, where it is known
  ...['-t', 'none', '-u', 'none', '-T', 'none', '-U', 'none', '--no-map-gw'], // no port of either side is the other's
  ...['--dns-forward', '169.254.1.1'],
];

let pastaNew = null; // whether this pasta knows of --no-pidns, once it was asked

/** One from before that (Ubuntu 24.04's) makes a space for processes too, and forwards no name to a resolver on this
 *  computer: `resolvOf`. */
function isNew() {
  if (pastaNew === null) {
    // by a pipe of the shell's: SELinux keeps pasta from Node's
    const asks = ['-c', '"$1" --help 2>&1 | cat', 'sh', findBin('pasta', 'goals are off')];
    const { stdout } = spawnSync('/bin/sh', asks, { encoding: 'utf8', timeout: 5000 });

    pastaNew = !stdout || stdout.includes('--no-pidns');
  }

  return pastaNew;
}

/** The resolv.conf a round has: pasta's own address, which forwards; with an older one the network's servers by name. */
function resolvOf(state) {
  if (isNew()) return RESOLV;
  const file = join(state, 'box-resolv.conf');

  const servers = ['/run/systemd/resolve/resolv.conf', '/etc/resolv.conf']
    .filter(path => existsSync(path))
    .flatMap(path => readFileSync(path, 'utf8').match(/^nameserver\s+(?!127\.|::1\b)\S+$/gm) || []);

  writeFileSync(file, `${[...new Set(servers)].join('\n')}\n`, { mode: 0o600 });
  return file;
}

// SELinux gives pasta a domain of its own, which Node's pipes (sockets) and files under a home are shut to: it starts with
// none of them, and what it starts, out of that domain again, opens its own. Before bubblewrap, whose words are kept so
const OPENS = 'in=$1 out=$2 err=$3; shift 3; exec "$@" <"$in" >"$out" 2>"$err"';

/** A command in the box. `files` are its stdin, stdout and stderr, by name: one it is handed open may be lost.
 *  @param {Rooms} rooms @param {{ in: string, out: string, err: string }} files @returns {[string, string[]]} */
export function linuxBox(rooms, cwd, bin, args, files) {
  for (const dir of [...rooms.open, ...rooms.setup]) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const inner = [findBin('bwrap', 'goals are off'), ...bwrapArgs(rooms, cwd), '--', bin, ...args];

  const pasta = findBin('pasta', 'goals are off');

  return [
    pasta,
    [
      ...PASTA,
      ...(isNew() ? ['--no-pidns'] : []),
      '--',
      '/bin/sh',
      '-c',
      OPENS,
      'sh',
      files.in,
      files.out,
      files.err,
      ...inner,
    ],
  ];
}

// Asked of a box for real, by what a round would have in its hands: the first of the board's things within reach, or ok
const TRY = `
  const fs = require('node:fs'), net = require('node:net');
  const [key, state, port, ...setup] = process.argv.slice(1);
  const can = (path, how) => { try { fs.accessSync(path, how); return true; } catch { return false; } };
  const end = said => { console.log(said); process.exit(0); };
  if (can(key, fs.constants.R_OK)) end('the key');
  if (can(state, fs.constants.W_OK)) end('the state folder');
  if (setup.some(dir => can(dir, fs.constants.W_OK))) end('the setup');
  if (fs.existsSync('/run/user/' + process.getuid() + '/bus')) end('the session bus');
  const socket = net.connect(+port, '127.0.0.1', () => end('the port'));
  socket.on('error', () => end('ok'));
  setTimeout(() => end('the port, or nothing said of it'), 3000);`;

let why = 'the sandbox is being looked at — try again in a moment';
let triedAt = 0;
let trying = null;

/** Why no round can be boxed, or ''. One that cannot is tried again by whoever asks, once a minute: a package may have
 *  been installed. @param {Rooms} rooms */
export function linuxNoBox(rooms) {
  if (why && triedAt && Date.now() - triedAt > AGAIN_MS) void tryBox(rooms);
  return why;
}

/** A box tried for real, once at a time; '' or what is wrong with it. @param {Rooms} rooms @returns {Promise<string>} */
export function tryBox(rooms) {
  return (trying ||= looked(rooms).then(said => {
    if (said !== why && (said || triedAt)) console.log(`[peixairada] ${said || 'goals: their sandbox works'}`);
    why = said;
    triedAt = Date.now();
    trying = null;
    return why;
  }));
}

async function looked(rooms) {
  const none = [
    ['bwrap', 'bubblewrap'],
    ['pasta', 'passt'],
  ].filter(([bin]) => !findBin(bin, 'goals are off'));

  if (none.length) {
    return `goals need ${none.map(([, name]) => name).join(' and ')} installed: their sandbox is made of it`;
  }

  if (!/^(?:127\.|localhost$|::1$)/.test(HOST)) {
    return `goals are off: the board listens on ${HOST}, past their sandbox`;
  }

  try {
    const said = await ran(rooms, process.execPath, tryArgs(rooms));

    return said === 'ok' ? '' : `goals are off: their sandbox does not hold here (${said})`;
  } catch (error) {
    const barred = appArmorBars() ? ': AppArmor may keep it from starting, and docs/LINUX.md says how to let it' : '';

    return `goals are off: their sandbox does not start here (${error.message})${barred}`;
  }
}

/** Whether this system keeps user namespaces from a program with no AppArmor profile that allows them, as Ubuntu does. */
function appArmorBars() {
  try {
    return readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim() === '1';
  } catch {
    return false; // no such switch in this kernel
  }
}

const tryArgs = ({ key, state, setup }) => ['-e', TRY, key, state, String(PORT), ...setup];

/** A box ended, whole: started `detached`, its programs are one group. Not by pasta's end alone: SELinux and Ubuntu's
 *  AppArmor let pasta signal nobody, the bubblewrap that is to end with it included. And by KILL: where pasta makes a
 *  space for processes too, bubblewrap is the first in it, which the kernel spares any other. */
export function endBox(pid) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // all of it ended already
  }
}

/** What a command in the box says. */
async function ran(rooms, bin, args) {
  const dir = rooms.open[0];

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const own = mkdtempSync(join(dir, 'try-'));
  const files = { in: '/dev/null', out: join(own, 'out'), err: join(own, 'err') };
  const read = file => (existsSync(file) ? readFileSync(file, 'utf8').trim() : '');

  try {
    const child = spawn(...linuxBox(rooms, dir, bin, args, files), {
      stdio: ['ignore', 'ignore', 'pipe'], // pasta's own words, where SELinux lets it say them
      detached: true,
    });

    let said = '';

    child.stderr.on('data', chunk => (said += chunk));
    const timer = setTimeout(() => endBox(child.pid), TRY_MS);
    const [code, signal] = await once(child, 'close').finally(() => clearTimeout(timer)); // a throw where it does not start

    if (code === 0 && read(files.out)) return read(files.out);
    const lines = `${said}\n${read(files.err)}`.trim().split('\n');
    const why = lines.find(line => /^(?:pasta|bwrap): /.test(line)) || lines.pop(); // not the last of its usage

    throw new Error(why.slice(0, 200) || `pasta ended by ${signal || code}: \`pasta true\` in a terminal says why`);
  } finally {
    rmSync(own, { recursive: true, force: true });
  }
}
