// The Linux desktop's part (server/linux/), each program a fake: what it is handed, and what is made of its answer.
import './env.mjs'; // first: the server's modules read where its state lives as they are imported
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { alive, ON_LINUX, startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const desktop = await import('../server/linux/desktop.mjs');
const { idleSleepOn, inhibitArgs, powerNow } = await import('../server/linux/awake.mjs');
const { keepSecret, readSecret } = await import('../server/linux/secret.mjs');
const { inScope, scopeArgs } = await import('../server/linux/scope.mjs');
const { givePty, keepPty } = await import('../server/linux/pty-build.mjs');
const FAKES = fileURLToPath(new URL('../scripts/fakes/', import.meta.url));

// one for the whole file: a program is looked for once, and whatever opens a tab asks it where there is no display
const SYSTEMCTL = join(tmpDir('peix-systemctl-'), 'systemctl');

writeFileSync(SYSTEMCTL, '#!/bin/sh\necho LANG=C\n', { mode: 0o755 });
process.env.SYSTEMCTL_BIN = SYSTEMCTL;

/** A program that is the shell script `body`, named by `knob` until the test ends. */
function fake(ctx, knob, body) {
  const file = join(tmpDir('peix-bin-'), 'tool');
  const had = process.env[knob];

  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  process.env[knob] = file;

  ctx.after(() => {
    if (had === undefined) delete process.env[knob];
    else process.env[knob] = had;
  });

  return file;
}

const setEnv = (ctx, name, value) => {
  const had = process.env[name];

  process.env[name] = value;

  ctx.after(() => {
    if (had === undefined) delete process.env[name];
    else process.env[name] = had;
  });
};

test('a tab with a secret: a page of this user’s alone is opened, the address in no argument; an old one is swept', async ctx => {
  const dir = tmpDir('peix-open-');
  const state = dirname(process.env.STATE_FILE);

  setEnv(ctx, 'XDG_OPEN_BIN', join(FAKES, 'fakexdgopen.mjs'));
  setEnv(ctx, 'FAKE_OPEN_LOG', join(dir, 'opened'));
  mkdirSync(state, { recursive: true });
  writeFileSync(join(state, `open-${'0'.repeat(16)}.html`), 'left by a server that died');
  writeFileSync(join(state, 'open-notes.html'), 'not the board’s');
  const url = 'http://127.0.0.1:7331/?a=1&b="><script>#ticket=s3cret';

  desktop.openSecretUrl(url);
  await waitFor(() => existsSync(join(dir, 'opened')), { what: 'the page opened' });
  const argv = readFileSync(join(dir, 'opened.argv'), 'utf8');
  const pages = readdirSync(state).filter(name => /^open-[0-9a-f]{16}\.html$/.test(name));

  assert.ok(!argv.includes('s3cret') && !argv.includes('7331'), argv);
  assert.equal(pages.length, 1, 'the old page gone, the new one there');
  assert.equal(statSync(join(state, pages[0])).mode & 0o777, 0o600);
  assert.ok(!readFileSync(join(state, pages[0]), 'utf8').includes('"><script'), 'the address is no markup');
  assert.ok(existsSync(join(state, 'open-notes.html')), 'only its own are swept');
  desktop.sweepOpenPages();
  assert.ok(!existsSync(join(state, pages[0])));
});

test('askDesktop: only its own button is a yes; its words cannot forge a line; no dialog program, one that failed or no display is a throw', async ctx => {
  const log = join(tmpDir('peix-ask-'), 'args');

  setEnv(ctx, 'ASK_LOG', log);
  setEnv(ctx, 'DISPLAY', ':0');
  setEnv(ctx, 'WAYLAND_DISPLAY', '');
  setEnv(ctx, 'XAUTHORITY', '');

  fake(
    ctx,
    'ZENITY_BIN',
    'printf "%s\\n" "$DISPLAY" "$@" > "$ASK_LOG"; echo "no such option" >&2; exit "${ASK_CODE:-0}"',
  );

  assert.equal(await desktop.askDesktop(['Install?', 'a\nb\u202ec\u0007'], 'Install', 5), true);
  const args = readFileSync(log, 'utf8');

  assert.match(args, /^--no-markup$/m);
  assert.match(args, /^--default-cancel$/m);
  assert.match(args, /^--text=Install\?\na bc $/m, 'a stranger’s newline is a space, a direction mark is gone');

  for (const code of ['1', '5']) {
    process.env.ASK_CODE = code;
    assert.equal(await desktop.askDesktop(['x'], 'ok', 5), false, `exit ${code}`);
  }

  process.env.ASK_CODE = '255';
  await assert.rejects(desktop.askDesktop(['x'], 'ok', 5), /could not ask: no such option/);
  delete process.env.ASK_CODE;

  // a service from before the desktop: the display is systemd's to say, once there is one
  process.env.DISPLAY = '';
  await assert.rejects(desktop.askDesktop(['x'], 'ok', 5), /no desktop/);
  writeFileSync(SYSTEMCTL, '#!/bin/sh\nprintf "DISPLAY=:7\\nXAUTHORITY=/run/x auth\\nPATH=/evil\\n"\n');
  const path = process.env.PATH;

  assert.equal(await desktop.askDesktop(['x'], 'ok', 5), true);
  assert.match(readFileSync(log, 'utf8'), /^:7\n/);
  assert.deepEqual([process.env.PATH, process.env.XAUTHORITY], [path, ''], 'nothing else is taken');
  writeFileSync(process.env.ZENITY_BIN, '#!/nowhere/at/all\n');
  await assert.rejects(desktop.askDesktop(['x'], 'ok', 5), 'one that never ran is no answer');
});

test(
  'a child that ends with the server is ended whole, what it started too; one that ended is no longer looked for',
  ON_LINUX,
  async () => {
    const dir = tmpDir('peix-with-us-');
    const pids = join(dir, 'pids');

    const code = `
    import { spawn } from 'node:child_process';
    import { existsSync } from 'node:fs';
    import { endsWithUs, WITH_US } from ${JSON.stringify(new URL('../server/children.mjs', import.meta.url).href)};
    endsWithUs(spawn('true', [], { stdio: 'ignore', ...WITH_US }));
    endsWithUs(spawn('sh', ['-c', 'sleep 60 & echo $$ $! > "$0.new"; mv "$0.new" "$0"; wait', ${JSON.stringify(pids)}], { stdio: 'ignore', ...WITH_US }));
    setInterval(() => existsSync(${JSON.stringify(pids)}) && process.exit(0), 20);`;

    execFileSync(process.execPath, ['--input-type=module', '-e', code], { timeout: 20_000 });
    const both = readFileSync(pids, 'utf8').trim().split(' ').map(Number);

    assert.equal(both.length, 2);
    await waitFor(() => both.every(pid => !alive(pid)), { what: 'both ended' });
  },
);

test('showArgs: the file is selected by its address, whatever its name, and never opened', () => {
  const args = desktop.showArgs('/tmp/a b/-x#1 é.txt');

  assert.deepEqual(args.slice(0, 2), ['--user', 'call']);
  assert.deepEqual(args.slice(-5), ['ShowItems', 'ass', '1', 'file:///tmp/a%20b/-x%231%20%C3%A9.txt', '']);
});

test('readIdle: GNOME’s count, else logind’s hint, else unknown', async ctx => {
  const bin = fake(ctx, 'BUSCTL_BIN', '[ "$1" = --user ] && echo "t 754000"');

  assert.equal(await desktop.readIdle(), 754_000);
  writeFileSync(bin, '#!/bin/sh\n[ "$1" = --user ] && exit 1\nprintf "b true\\nt 1000000000\\n"\n');
  assert.equal(await desktop.readIdle(1_600_000), 600_000);
  writeFileSync(bin, '#!/bin/sh\n[ "$1" = --user ] && exit 1\nprintf "b false\\nt 0\\n"\n');
  assert.equal(await desktop.readIdle(), 0);
  writeFileSync(bin, '#!/bin/sh\nexit 1\n');
  assert.ok(Number.isNaN(await desktop.readIdle()));
});

test('a secret goes in on stdin, comes out on stdout, and is in no argument', async ctx => {
  const dir = tmpDir('peix-secret-');

  setEnv(ctx, 'SECRET_DIR', dir);

  const bin = fake(
    ctx,
    'SECRET_TOOL_BIN',
    [
      'echo "$@" >> "$SECRET_DIR/argv"',
      'case "$1" in store) cat > "$SECRET_DIR/kept";; clear) rm "$SECRET_DIR/kept" 2>/dev/null;;',
      'lookup) cat "$SECRET_DIR/kept" 2>/dev/null;; esac',
    ].join('\n'),
  );

  assert.deepEqual(await readSecret('jira', 'me'), { secret: null }, 'none: exit 1, no word');
  await keepSecret('jira', 'me', 't0ken');
  assert.deepEqual(await readSecret('jira', 'me'), { secret: 't0ken' });
  await keepSecret('jira', 'me', '');
  await keepSecret('jira', 'me', ''); // none to forget is no failure
  assert.deepEqual(await readSecret('jira', 'me'), { secret: null });
  assert.ok(!readFileSync(join(dir, 'argv'), 'utf8').includes('t0ken'));
  writeFileSync(bin, '#!/bin/sh\necho "the keyring is locked" >&2; exit 1\n');
  assert.deepEqual(await readSecret('jira', 'me'), { secret: null, why: 'the keyring is locked' });
  await assert.rejects(keepSecret('jira', 'me', 'x'), /the keyring is locked/);
});

test('powerNow: the charger, the battery, neither; a mouse’s battery is not the machine’s', () => {
  const dir = tmpDir('peix-power-');

  const supply = (name, files) => {
    mkdirSync(join(dir, name), { recursive: true });
    for (const [file, value] of Object.entries(files)) writeFileSync(join(dir, name, file), `${value}\n`);
  };

  assert.equal(powerNow(join(dir, 'none')), null);
  assert.equal(powerNow(dir), 'ac', 'a desktop');
  supply('hidpp_battery_0', { type: 'Battery', scope: 'Device' });
  assert.equal(powerNow(dir), 'ac');
  supply('BAT0', { type: 'Battery', status: 'Discharging' });
  supply('AC', { type: 'Mains', online: 0 });
  assert.equal(powerNow(dir), 'battery');
  supply('AC', { type: 'Mains', online: 1 });
  assert.equal(powerNow(dir), 'ac');
});

test('idleSleepOn: GNOME’s own setting, in minutes; another desktop’s is not read', async ctx => {
  fake(
    ctx,
    'GSETTINGS_BIN',
    'case "$3" in *ac-type) echo "\'nothing\'";; *-type) echo "\'suspend\'";; *) echo 900;; esac',
  );

  setEnv(ctx, 'XDG_CURRENT_DESKTOP', 'KDE');
  assert.equal(await idleSleepOn('battery'), null);
  process.env.XDG_CURRENT_DESKTOP = 'ubuntu:GNOME';
  assert.equal(await idleSleepOn('battery'), 15);
  assert.equal(await idleSleepOn('ac'), 0);
  assert.equal(await idleSleepOn(null), null);
});

test('inhibitArgs: idle or the lid, and GNOME’s own for awake alone', () => {
  assert.ok(inhibitArgs('awake', 42).includes('--what=idle'));
  assert.ok(inhibitArgs('lid', 42, '/bin/gsi').includes('--what=handle-lid-switch'));
  assert.ok(!inhibitArgs('lid', 42, '/bin/gsi').includes('/bin/gsi'));
  const args = inhibitArgs('awake', 42, '/bin/gsi');

  assert.deepEqual(args.slice(args.indexOf('--inhibit'), args.indexOf('--inhibit') + 2), ['--inhibit', 'suspend']);
  assert.equal(args.at(-1), '42');
});

test(
  'awake and the lid: held while on, again after a restart, let go when off; one refused is said',
  { ...ON_LINUX, timeout: 40_000 },
  async () => {
    const srv = await startTestServer();
    const pids = join(srv.dir, 'inhibitors');
    const headers = { 'content-type': 'application/json' };
    const put = body => srv.api('api/awake', { method: 'PUT', headers, body: JSON.stringify(body) });
    const lines = () => (existsSync(pids) ? readFileSync(pids, 'utf8').trim().split('\n') : []);
    const saved = () => JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8'));

    srv.env.FAKE_CAFFEINATE_PIDS = pids;

    try {
      await srv.restart();
      assert.deepEqual((await srv.api('api/awake')).body, { awake: false, lid: false, idleSleep: null, power: 'ac' });
      assert.equal((await put({ awake: true })).body.awake, true);
      assert.equal((await put({ lid: true })).body.lid, true);
      await waitFor(() => lines().length === 2, { what: 'both held' });
      assert.match(lines()[0], /--what=idle /);
      assert.match(lines()[1], /--what=handle-lid-switch /);
      assert.deepEqual([saved().awake, saved().lid], [true, true]);
      const first = lines().map(line => Number(line.split(' ')[0]));

      await srv.restart();
      await waitFor(() => lines().length === 4, { what: 'both held again' });
      await waitFor(() => !first.some(alive), { what: 'the old server’s gone with it' });

      const second = lines()
        .slice(2)
        .map(line => Number(line.split(' ')[0]));

      await Promise.all([put({ awake: false }), put({ lid: false })]);
      await waitFor(() => !second.some(alive), { what: 'both let go' });
      assert.deepEqual([saved().awake, saved().lid], [false, undefined]);

      await Promise.all([true, false, true, false, true].map(lid => put({ lid }))); // pressed in a hurry

      await waitFor(async () => (await srv.api('api/awake')).body.lid && saved().lid, {
        what: 'the last press standing',
      });

      // the last one's own line, which it writes once it runs: those before it are ended
      const last = await waitFor(
        () =>
          lines()
            .map(line => Number(line.split(' ')[0]))
            .slice(4)
            .find(alive),
        {
          what: 'the one that holds it',
        },
      );

      process.kill(-last, 'SIGKILL'); // ended by another: the switch says so
      await waitFor(async () => (await srv.api('api/awake')).body.lid === false, { what: 'the switch off with it' });
      assert.match(srv.logText(), /the lid inhibitor ended on its own/);

      srv.env.FAKE_INHIBIT_FAIL = 'Access denied';
      await srv.restart();
      const fail = await put({ lid: true });

      assert.deepEqual([fail.status, fail.body.error, fail.body.lid], [500, 'Access denied', false]);
    } finally {
      await srv.stop();
    }
  },
);

test('the terminals’ module over an update: kept by version, put back, compiled only when there is none', async () => {
  const [dir, state] = [tmpDir('peix-pty-'), tmpDir('peix-pty-state-')];
  const npm = join(tmpDir('peix-npm-'), 'npm');
  const built = join(dir, 'node_modules/node-pty/build/Release/pty.node');

  const packageAt = version => {
    mkdirSync(join(dir, 'node_modules/node-pty'), { recursive: true });
    writeFileSync(join(dir, 'node_modules/node-pty/package.json'), JSON.stringify({ version }));
  };

  const wipe = async () => (await import('node:fs')).rmSync(join(dir, 'node_modules'), { recursive: true });

  writeFileSync(
    npm,
    '#!/bin/sh\n[ "$*" = "rebuild node-pty" ] || exit 9\nmkdir -p node_modules/node-pty/build/Release\nprintf compiled > node_modules/node-pty/build/Release/pty.node\n',
    { mode: 0o755 },
  );

  packageAt('1.1.0');
  keepPty(dir, state); // none built yet: nothing to keep
  mkdirSync(dirname(built), { recursive: true });
  writeFileSync(built, 'the old one');
  keepPty(dir, state);
  assert.equal(await givePty(dir, npm, process.env, state), 'there');
  await wipe();
  packageAt('1.1.0');
  assert.equal(await givePty(dir, '/nowhere/npm', process.env, state), 'kept');
  assert.equal(readFileSync(built, 'utf8'), 'the old one');
  await wipe();
  packageAt('1.2.0');
  assert.equal(await givePty(dir, npm, process.env, state), 'built');
  assert.equal(readFileSync(built, 'utf8'), 'compiled');
  await wipe();
  packageAt('1.3.0');
  await assert.rejects(givePty(dir, '/usr/bin/false', process.env, state));
  packageAt('../../x');
  await assert.rejects(givePty(dir, npm, process.env, state), /version is not one/);
});

test('a drawer’s scope: only as the service, only where systemd makes one, the command whole after `--`', async ctx => {
  const command = ['/usr/bin/node', 'holder.mjs', '--x', 'a b'];
  const args = scopeArgs('t1-abc', command);

  assert.deepEqual(args.slice(args.indexOf('--') + 1), command);
  assert.ok(args.includes('--scope') && args.includes('--unit=peixairada-drawer-t1-abc'));
  assert.deepEqual(await inScope('t1-abc', command), command, 'not the service: as it is');

  if (process.platform !== 'linux') return;
  const bin = fake(ctx, 'SYSTEMD_RUN_BIN', 'echo "no bus" >&2; exit 1');

  setEnv(ctx, 'PEIXAIRADA_UNIT', '1');
  assert.deepEqual(await inScope('t1-abc', command), command, `refused by ${bin}: as it is, and it still opens`);
  assert.ok(args.includes('--property=OOMPolicy=continue')); // and asked for in the probe: a systemd before 253 refuses it

  assert.match(
    readFileSync(new URL('../server/linux/scope.mjs', import.meta.url), 'utf8'),
    /\.\.\.FLAGS, KEPT, '--', '\/bin\/true'/,
  );
});

test('an icon picked in the settings goes on the launcher', ON_LINUX, async ctx => {
  const data = tmpDir('peix-data-');
  const srv = await startTestServer({ env: { XDG_DATA_HOME: data } });

  ctx.after(() => srv.stop());

  const env = { ...process.env, XDG_DATA_HOME: data, PORT: String(srv.port), CONFIG_FILE: join(data, 'none.json') };
  const icon = join(data, 'icons/hicolor/256x256/apps/peixairada.png');

  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/desktop-entry.mjs', import.meta.url)), 'install'], { env }); // prettier-ignore

  const was = readFileSync(icon);

  await srv.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ icon: 'spinnaker' }),
  });

  await waitFor(() => !readFileSync(icon).equals(was), { what: 'the launcher’s new icon' });
});

test('Awake with nothing to hold it awake is a failure the press hears, not only the log', ON_LINUX, async ctx => {
  const srv = await startTestServer({ env: { SYSTEMD_INHIBIT_BIN: '/usr/bin/false' } });

  ctx.after(() => srv.stop());

  const { status, body } = await srv.api('api/awake', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ awake: true }),
  });

  assert.equal(status, 500);
  assert.match(body.error, /systemd-inhibit/);
  assert.equal(body.awake, false);
});
