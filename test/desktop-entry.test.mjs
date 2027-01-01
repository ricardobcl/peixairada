// The launcher on a Linux desktop (scripts/desktop-entry.mjs): the entry's escapes, the icon taken out of the page's, and
// both where XDG has them, in a data folder of the test's own.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';
import { atLogin, loginEntry } from '../linux/app/rules.mjs';
import { ID, entry, execWord, icoImages } from '../scripts/desktop-entry.mjs';

const SCRIPT = fileURLToPath(new URL('../scripts/desktop-entry.mjs', import.meta.url));

test('execWord: whatever the folder is called, one word of the line; a newline is refused', () => {
  assert.equal(execWord('/home/a b/x'), '"/home/a b/x"');
  assert.equal(execWord('/a%f'), '"/a%%f"');
  assert.equal(execWord('/a$(id)`id`"'), '"/a\\\\$(id)\\\\`id\\\\`\\\\""');
  assert.equal(execWord('/a\\b'), '"/a\\\\\\\\b"');
  assert.throws(() => execWord('/a\nExec=evil'), /newline/);

  const lines = entry('/src/peix', 7331).split('\n');

  assert.deepEqual(
    lines.filter(line => line.startsWith('Exec=')),
    ['app', 'open'].map(what => `Exec=env PORT=7331 "/src/peix/scripts/systemd.sh" ${what}`),
  );
});

test('at login: the launcher’s own words, begun in the tray, with nothing else to press', () => {
  const made = loginEntry(entry('/a b/peix', 7332));

  assert.match(made, /^Exec=env PEIX_START=tray PORT=7332 "\/a b\/peix\/scripts\/systemd\.sh" app$/m);
  assert.match(made, /^StartupNotify=false$/m);
  assert.doesNotMatch(made, /Actions|Desktop Action| open$/m);
  assert.ok(atLogin(made));
  assert.ok(!atLogin(''));
  assert.ok(!atLogin(`${made}Hidden=true\n`));
  assert.ok(!atLogin(`${made}X-GNOME-Autostart-enabled=false\n`));
  assert.equal(loginEntry(''), '');
  assert.equal(loginEntry('[Desktop Entry]\nExec=something else\n'), '', 'another’s launcher makes none');
});

test('the launcher has the window’s own name: by another, the dock would not know the window', () => {
  const app = readFileSync(new URL('../linux/app/app.mjs', import.meta.url), 'utf8');

  assert.equal(/^const ID = '([\w.]+)'/m.exec(app)?.[1], ID);
});

test('installed and removed: the entry, the picked icon’s images, nothing else', () => {
  const dir = tmpDir('peix-entry-');
  const config = join(dir, 'config.json');

  const run = (what, env = {}) =>
    execFileSync(process.execPath, [SCRIPT, what], {
      env: {
        ...process.env,
        XDG_DATA_HOME: dir,
        XDG_CONFIG_HOME: join(dir, 'config'),
        CONFIG_FILE: config,
        PORT: '7331',
        ...env,
      },
    });

  const icon = join(dir, 'icons/hicolor/256x256/apps/peixairada.png');

  // another program's icons, listed in a cache that knows nothing of this one: believed while the folder is no newer
  const theme = join(dir, 'icons/hicolor');
  const listed = new Date('2026-01-02T03:04:05Z');

  for (const size of [128, 256]) mkdirSync(join(theme, `${size}x${size}/apps`), { recursive: true });
  utimesSync(theme, listed, listed);
  run('install');
  assert.ok(statSync(theme).mtimeMs > listed.getTime(), 'the old list is not believed');
  assert.deepEqual(readdirSync(join(dir, 'applications')), [`${ID}.desktop`]);
  const image = readFileSync(icon);

  assert.equal(image.toString('latin1', 1, 4), 'PNG');
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [256, 256], 'the size its folder says');
  assert.deepEqual(image, icoImages(readFileSync(new URL('../public/icon/thinking.ico', import.meta.url))).get(256));

  // the window's start at login: moved with the launcher, not made here, and one turned off left as it is
  const login = join(dir, 'config', 'autostart', `${ID}.desktop`);

  assert.ok(!existsSync(login), 'nobody asked for it');
  mkdirSync(join(dir, 'config', 'autostart'), { recursive: true });
  writeFileSync(login, loginEntry(entry('/moved/away', 7331)));
  run('install');
  assert.match(readFileSync(login, 'utf8'), /^Exec=env PEIX_START=tray PORT=7331 .*\/scripts\/systemd\.sh" app$/m);
  assert.doesNotMatch(readFileSync(login, 'utf8'), /moved/);
  writeFileSync(login, '[Desktop Entry]\nHidden=true\n');
  run('install');
  assert.equal(readFileSync(login, 'utf8'), '[Desktop Entry]\nHidden=true\n');

  // another picked: worn by a launcher of this checkout's on this port, and by no other
  const picked = name => icoImages(readFileSync(new URL(`../public/icon/${name}.ico`, import.meta.url))).get(256);

  writeFileSync(config, '{"icon":"surface"}');
  run('icon', { PORT: '7332' });
  assert.deepEqual(readFileSync(icon), image, 'another port’s launcher is left alone');
  run('icon');
  assert.deepEqual(readFileSync(icon), picked('surface'));
  run('uninstall');
  run('icon');
  assert.ok(!existsSync(login), 'nor started at login');
  assert.ok(!existsSync(icon) && !readdirSync(join(dir, 'applications')).length);
  run('uninstall'); // and again: nothing to say
});
