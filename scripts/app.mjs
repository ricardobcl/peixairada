#!/usr/bin/env node
// The Linux window for real, driven: what no scenario can reach, as scripts/shell.mjs is for the Mac's. The program itself
// (linux/app), in WebKitGTK, on a throwaway server and a fixture.
//   npm run app                    every check in scripts/app-checks/
//   npm run app -- pane            the ones named
//   npm run app -- --shots <dir>   where the window's pictures go
// It has a desktop of its own, and nothing of yours: a bus, a compositor with no screen (mutter --headless), a home, a
// tray and a notification service (scripts/fakes/faketray.mjs), and a systemctl that only notes what it is asked.
// A check is an ES module: `export default async function (ctx) { … }`; what it throws is why it failed. `ctx`:
//   srv            the server (lib/testserver.mjs)          chats        the fixture's
//   ask(what, {…}) of the window: scripts/app-probe.mjs     desk(what)   of the tray and the notifications
//   page(js, key)  a script in the board's page, or in that of a tab beside it
//   wait(what, fn) until fn's answer is truthy              shot(name)   a picture
//   log()          what the window said                     asked()      what systemctl was asked
//   home           its home, with `config` and `data` in it
// `meta`: {env, app} the server's environment and the window's, `down` no board to wait for, `tray: false` no tray.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sleep, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { ID, entry } from './desktop-entry.mjs';
import { defaultFixture } from './fixture.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CHECKS = join(ROOT, 'scripts', 'app-checks');
const NEEDS = ['gjs', 'mutter', 'dbus-daemon'];

const argv = process.argv.slice(2);
const at = argv.indexOf('--shots');
const shots = at < 0 ? join(tmpdir(), 'peixairada-shots', 'app') : argv.splice(at, 2)[1];
const missing = NEEDS.filter(bin => spawnSync('sh', ['-c', `command -v ${bin}`]).status !== 0);

if (missing.length) {
  console.error(`not run: ${missing.join(', ')} missing (docs/LINUX.md)`);
  process.exit(3);
}

/** A program that takes and gives lines of JSON: {id, ask, …} → {id, value | error}. */
function talk(proc, said) {
  const waits = new Map();
  let count = 0;
  let up = null;

  const ready = new Promise((resolve, reject) => {
    up = resolve;

    proc.on('exit', code => {
      const error = new Error(`it ended (${code}):\n${said().slice(-1500)}`);

      reject(error);
      for (const wait of waits.values()) wait.reject(error);
      waits.clear();
    });
  });

  ready.catch(() => {}); // told to whoever waits on it, if anyone does

  createInterface({ input: proc.stdout }).on('line', line => {
    if (!line.startsWith('{')) return;
    const { id, value, error, up: there } = JSON.parse(line);

    if (there) return up();
    const wait = waits.get(id);

    waits.delete(id);
    if (error) wait?.reject(new Error(error));
    else wait?.resolve(value);
  });

  const ask = async (what, given = {}) => {
    await ready;

    return new Promise((resolve, reject) => {
      const id = ++count;
      const late = setTimeout(() => reject(new Error(`no answer to ${what} in 15 s`)), 15_000);

      const over = then => value => {
        clearTimeout(late);
        then(value);
      };

      waits.set(id, { resolve: over(resolve), reject: over(reject) });
      proc.stdin.write(`${JSON.stringify({ id, ask: what, ...given })}\n`);
    });
  };

  return { ask, ready };
}

/** A desktop with nothing on it: its environment, and its end. */
async function desktop(home) {
  const dirs = Object.fromEntries(
    ['run', 'state', 'data', 'cache', 'config', 'bin'].map(name => [name, join(home, name)]),
  );

  for (const dir of Object.values(dirs)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dirs.bin, 'systemctl'), `#!/bin/sh\necho "$*" >> "${home}/systemctl.log"\n`);
  chmodSync(join(dirs.bin, 'systemctl'), 0o755);

  // written out, not taken from this shell and mended: what is left out of a list cannot reach your desktop
  /** @type {NodeJS.ProcessEnv} */
  const env = {
    PATH: `${dirs.bin}:/usr/bin:/bin`,
    HOME: home,
    LANG: 'C.UTF-8',
    XDG_RUNTIME_DIR: dirs.run,
    XDG_STATE_HOME: dirs.state,
    XDG_DATA_HOME: dirs.data,
    XDG_CACHE_HOME: dirs.cache,
    XDG_CONFIG_HOME: dirs.config,
    XDG_CURRENT_DESKTOP: 'GNOME',
    GSETTINGS_BACKEND: 'memory',
    GTK_A11Y: 'none',
    GDK_BACKEND: 'wayland',
    LIBGL_ALWAYS_SOFTWARE: '1',
    // the browser engine's own sandbox needs namespaces a container does not give; what it shows here is the fixture's
    ...(existsSync('/run/.containerenv') || existsSync('/.dockerenv')
      ? { WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1' }
      : {}),
  };

  const procs = [];
  let said = '';

  const run = (cmd, args, more = {}) => {
    const proc = spawn(cmd, args, { env: { ...env, ...more }, stdio: ['pipe', 'pipe', 'pipe'], cwd: ROOT });

    proc.stderr.on('data', data => (said += data));
    procs.push(proc);
    return proc;
  };

  // no service folder in it: a bus of its own would still start the system's programs when one is asked for by name
  writeFileSync(
    join(home, 'bus.conf'),
    `<busconfig><type>session</type><listen>unix:path=${dirs.run}/bus</listen><auth>EXTERNAL</auth>
    <policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>`,
  );

  const bus = run('dbus-daemon', [`--config-file=${join(home, 'bus.conf')}`, '--nofork', '--print-address']);

  await new Promise(resolve => bus.stdout.once('data', resolve));
  env.DBUS_SESSION_BUS_ADDRESS = `unix:path=${dirs.run}/bus`;

  run('mutter', [
    '--headless',
    '--wayland',
    '--no-x11',
    '--virtual-monitor',
    '1400x900',
    '--wayland-display',
    'peix',
  ]).stdout.resume();

  await waitFor(() => existsSync(join(dirs.run, 'peix')), { what: `the compositor: ${said}` });
  env.WAYLAND_DISPLAY = 'peix';

  return {
    env,
    run,
    said: () => said,
    async end() {
      for (const proc of procs.toReversed()) proc.kill();

      await Promise.all(
        procs.map(proc => proc.exitCode ?? proc.signalCode ?? new Promise(resolve => proc.once('exit', resolve))),
      );
    },
  };
}

async function one(name) {
  const check = await import(pathToFileURL(join(CHECKS, `${name}.mjs`)).href);
  const home = tmpDir('pa-'); // short: a socket's path has 107 bytes
  const { chats } = defaultFixture(join(home, 'claude'));
  const desk = await desktop(home);
  const dir = join(home, 'state', 'peixairada');

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  mkdirSync(join(home, 'data', 'applications'));
  writeFileSync(join(home, 'data', 'applications', `${ID}.desktop`), entry(ROOT, 7331));

  // BOARD_OS as the machine: the page in Linux's words and keys
  const srv = await startTestServer({
    claudeDir: join(home, 'claude'),
    fake: true,
    dir,
    keep: true,
    env: { BOARD_OS: '', ...check.meta?.env },
  });

  try {
    const tray = talk(desk.run('gjs', ['-m', join(ROOT, 'scripts/fakes/faketray.mjs')]), desk.said);

    await tray.ready;
    if (check.meta?.tray === false) await tray.ask('tray', { on: false });

    const app = desk.run('gjs', ['-m', join(ROOT, 'scripts/app-probe.mjs')], {
      PORT: String(srv.port),
      ...check.meta?.app,
    });

    const { ask } = talk(app, desk.said);

    const ctx = {
      srv,
      chats,
      app,
      home,
      ask,
      desk: tray.ask,
      page: (js, key = null) => ask('page', { js, key }),
      wait: (what, fn) => waitFor(fn, { what }),
      log: desk.said,
      asked: () => (existsSync(join(home, 'systemctl.log')) ? readFileSync(join(home, 'systemctl.log'), 'utf8') : ''),
      /** Once there is a picture to take: a view paints its page a while after it has loaded it, and one colour is small. */
      shot: async word => {
        const file = join(shots, `${name}-${word}.png`);

        await waitFor(async () => (await ask('shot', { file })) && statSync(file).size > 40_000, {
          what: 'a painted window',
        });

        return file;
      },
    };

    if (!check.meta?.down) await ctx.wait('the board in the window', async () => (await ask('state')).shown);
    await check.default(ctx);
  } catch (error) {
    error.message += `\n--- the window said\n${desk.said().slice(-2500)}`;
    throw error;
  } finally {
    await desk.end();
    await srv.stop();
  }
}

mkdirSync(shots, { recursive: true });

const all = readdirSync(CHECKS)
  .filter(file => file.endsWith('.mjs'))
  .map(file => file.slice(0, -4))
  .sort();

const names = argv.length ? all.filter(name => argv.some(arg => name.includes(arg))) : all;
let failed = 0;

for (const name of names) {
  const began = Date.now();

  process.stdout.write(`${name.padEnd(20)} … `);

  try {
    await one(name);
    console.log(`ok ${((Date.now() - began) / 1000).toFixed(1)}s`);
  } catch (error) {
    failed++;
    console.log(`FAILED\n${error.stack || error}`);
  }

  await sleep(50);
}

console.log(`\n${names.length - failed}/${names.length} passed (pictures: ${shots})`);
process.exit(failed || !names.length ? 1 : 0);
