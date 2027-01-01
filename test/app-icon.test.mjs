// The app's icon (2026-12-21): the setup's `icon`, which build.sh reads and Settings › Appearance picks — a pick goes on
// the installed app by `build.sh icon`, one made meanwhile after it, and the browser's tab wears it too; the page draws
// each as mac/icon has it; and build.sh's own part, on an app, a Dock and an /Applications that are not this Mac's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ICONS } from '../lib/app-icon.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const plistOf = (keys = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n${Object.entries(keys)
    .map(([key, value]) => `  <key>${key}</key><string>${value}</string>\n`)
    .join('')}</dict></plist>\n`;

test('the icon build.sh asks for: the setup’s, else the first', () => {
  const file = join(tmpDir('peix-icon-'), 'config.json');

  const asked = (...args) =>
    spawnSync(process.execPath, [join(ROOT, 'lib/app-icon.mjs'), ...args], {
      env: { ...process.env, CONFIG_FILE: file },
      encoding: 'utf8',
    }).stdout.trim();

  assert.equal(asked(), 'thinking', 'no setup');
  writeFileSync(file, '{ "icon": "surface" }');
  assert.equal(asked(), 'surface');
  writeFileSync(file, '{ "icon": "../../elsewhere" }');
  assert.equal(asked(), 'thinking', 'a name this board does not have is no path');
  writeFileSync(file, '{ "icon": ');
  assert.equal(asked(), 'thinking', 'a setup that does not parse stops no build');
  assert.deepEqual(asked('--all').split('\n'), APP_ICONS);
});

test('the page draws each icon by the numbers of its source', () => {
  const page = readFileSync(join(ROOT, 'public/js/settings/app-icon.js'), 'utf8');

  for (const name of APP_ICONS) {
    const assets = join(ROOT, 'mac/icon', name, 'AppIcon.icon/Assets');

    assert.match(page, new RegExp(`\\n  ${name}: \\{`), `${name} is drawn`);

    for (const file of readdirSync(assets)) {
      const svg = readFileSync(join(assets, file), 'utf8');

      for (const [shape] of svg.matchAll(/ (?:d="[^"]+"|cx="[^"]+" cy="[^"]+" r="[^"]+")/g)) {
        assert.ok(page.includes(shape.slice(1).replace(/^d="|"$/g, '')), `${name}/${file}: ${shape.slice(0, 60)}`);
      }
    }
  }
});

test('a pick goes on the installed app, the tab and the setup file; one made meanwhile goes on after', async () => {
  const root = tmpDir('peix-icon-');
  const app = join(root, 'peixAIrada.app');
  const plist = join(app, 'Contents/Info.plist');
  const marks = join(root, 'marks');
  const build = join(root, 'build');
  const setup = join(root, 'config.json');

  mkdirSync(join(app, 'Contents'), { recursive: true });
  writeFileSync(plist, plistOf()); // from before there were others

  // build.sh's part: the setup's icon stamped on the app; held, or failing, while a file says so
  writeFileSync(
    build,
    `#!/bin/sh\nicon=$("${process.execPath}" "${ROOT}/lib/app-icon.mjs")\necho "$* $icon" >> "${marks}"\n` +
      `n=0; while [ -f "${root}/held" ] && [ $n -lt 300 ]; do sleep 0.1; n=$((n + 1)); done\n` +
      `[ -f "${root}/fails" ] && { echo "peixAIrada is still running after 5 s"; exit 1; }\n` +
      `printf '<key>PeixIcon</key><string>%s</string>\\n' "$icon" > "${plist}"\necho "installed → it"\n`,
    { mode: 0o755 },
  );

  const srv = await startTestServer({
    env: { UPDATE_DIR: root, UPDATE_BUILD_BIN: build, BOARD_APP: app, CONFIG_FILE: setup },
  });

  const asked = () => (existsSync(marks) ? readFileSync(marks, 'utf8').trim().split('\n') : []);
  const now = async () => (await srv.api('api/update')).body;
  const tab = async () => Buffer.from(await (await fetch(new URL('/favicon.ico', srv.url))).arrayBuffer());
  const file = name => readFileSync(join(ROOT, 'public/icon', `${name}.ico`));

  const put = body =>
    srv.api('api/config', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  const worn = icon =>
    waitFor(
      async () => {
        const update = await now();

        return !update.building && update.icon.worn === icon && update;
      },
      { what: `the app in ${icon}` },
    );

  try {
    assert.equal((await srv.api('api/config')).body.icon, 'thinking', 'the default');
    assert.deepEqual((await now()).icon, { worn: '', can: true });
    assert.ok((await tab()).equals(file('thinking')));

    const bad = await put({ icon: 'solid' });

    assert.deepEqual([bad.status, bad.body.error], [400, `icon: one of ${APP_ICONS.join(', ')}`]);
    await put({ quick: 'widgets' });
    assert.deepEqual(asked(), [], 'another key of the setup is no pick');

    writeFileSync(join(root, 'held'), '');
    assert.equal((await put({ icon: 'surface' })).body.config.icon, 'surface');
    assert.equal(JSON.parse(readFileSync(setup, 'utf8')).icon, 'surface');
    assert.ok((await tab()).equals(file('surface')), 'the tab’s at once');
    await waitFor(() => asked().length === 1, { what: 'build.sh started' });
    const during = await now();

    assert.deepEqual([during.building, during.build.what, during.build.source], [true, 'icon', null]);
    await put({ icon: 'spinnaker' }); // while the other goes on
    assert.deepEqual(asked(), ['icon --detached surface'], 'one at a time');
    execFileSync('rm', [join(root, 'held')]);
    await worn('spinnaker');
    assert.deepEqual(asked().slice(1), ['icon --detached spinnaker'], 'then the one picked meanwhile');
    await put({ icon: 'spinnaker' });
    assert.equal(asked().length, 2, 'the one it wears asks for nothing');

    // a failure is said and not tried again by itself; the same pick tries again
    writeFileSync(join(root, 'fails'), '');
    await put({ icon: 'surface' });
    const failed = await waitFor(async () => (update => update.build?.done && !update.building && update.build.ok === false && update)(await now()), { what: 'the failure' }); // prettier-ignore

    assert.deepEqual([failed.icon.worn, failed.build.why], ['spinnaker', 'peixAIrada is still running after 5 s']);
    execFileSync('rm', [join(root, 'fails')]);
    assert.equal(asked().length, 3);
    await put({ icon: 'surface' });
    await worn('surface');

    // the setup edited by hand is a pick too; none is the default
    writeFileSync(setup, '{}');
    await worn('thinking');
    assert.ok((await tab()).equals(file('thinking')));
  } finally {
    await srv.stop();
  }
});

test(
  'build.sh icon: the installed app in another icon, signed, nothing else of it changed; the Dock told once',
  { skip: process.platform !== 'darwin' && 'macOS’s own tools' },
  () => {
    const root = tmpDir('peix-icon-');
    const bin = join(root, 'bin');
    const apps = join(root, 'Applications');
    const app = join(apps, 'peixAIrada.app');
    const resources = join(app, 'Contents/Resources');
    const marks = join(root, 'marks');
    const setup = join(root, 'config.json');

    for (const dir of [bin, resources, join(app, 'Contents/MacOS'), join(root, 'mac'), join(root, 'server'), join(root, 'lib')]) mkdirSync(dir, { recursive: true }); // prettier-ignore

    // the script as it is, but for this Mac's /Applications and LaunchServices
    writeFileSync(
      join(root, 'mac/build.sh'),
      readFileSync(join(ROOT, 'mac/build.sh'), 'utf8')
        .replaceAll('/Applications/', `${apps}/`)
        .replace(/\/System\/Library\/\S*lsregister/, 'lsregister'),
      { mode: 0o755 },
    );

    cpSync(join(ROOT, 'mac/icon'), join(root, 'mac/icon'), { recursive: true });
    for (const file of ['server/env.mjs', 'lib/app-icon.mjs', 'lib/platform.mjs', 'lib/version.mjs', 'package.json']) cpSync(join(ROOT, file), join(root, file)); // prettier-ignore

    const fake = (path, body = '') =>
      writeFileSync(path, `#!/bin/sh\necho "${path.split('/').pop()} $*" >> "${marks}"\n${body}\n`, { mode: 0o755 });

    for (const name of ['open', 'lsregister', 'security']) fake(join(bin, name));
    // it runs until it is asked to quit; the app in front is the one the file says
    const up = join(root, 'up');
    const front = join(root, 'front');

    fake(join(bin, 'pgrep'), `[ -e "${up}" ]`);
    fake(join(bin, 'osascript'), `rm -f "${up}"`);
    fake(join(bin, 'lsappinfo'), `[ "$1" = front ] && echo ASN:0x0-0x1: || cat "${front}"`);
    fake(join(root, 'mac/icon/dock.sh'));

    cpSync('/usr/bin/true', join(app, 'Contents/MacOS/peixAIrada'));
    writeFileSync(join(resources, 'server.mjs'), '// as installed\n');
    writeFileSync(join(resources, 'Assets.car'), 'an older icon');

    writeFileSync(
      join(app, 'Contents/Info.plist'),
      plistOf({
        CFBundleExecutable: 'peixAIrada',
        CFBundleIdentifier: 'net.peixairada.app',
        PeixSource: 'a'.repeat(40),
      }),
    );

    const run = (env = { CODESIGN_ID: '-' }, ...more) => {
      writeFileSync(marks, '');

      const ran = spawnSync(join(root, 'mac/build.sh'), ['icon', ...more], {
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, CONFIG_FILE: setup, __CFBundleIdentifier: '', CODESIGN_ID: '', ...env },
        encoding: 'utf8',
      }); // prettier-ignore

      assert.equal(ran.status, 0, ran.stdout + ran.stderr);
      return readFileSync(marks, 'utf8');
    };

    const wears = name =>
      readFileSync(join(resources, 'Assets.car')).equals(readFileSync(join(ROOT, 'mac/icon', name, 'Assets.car')));

    writeFileSync(setup, '{ "icon": "surface" }');
    const first = run();
    const plist = readFileSync(join(app, 'Contents/Info.plist'), 'utf8');

    assert.ok(wears('surface'));
    assert.match(plist, /<key>PeixIcon<\/key>\s*<string>surface</);
    assert.match(plist, /<key>CFBundleIconName<\/key>\s*<string>AppIcon</);
    assert.match(plist, /<key>PeixSource<\/key>\s*<string>a{40}</, 'the stamp of what it was built from stays');
    assert.equal(readFileSync(join(resources, 'server.mjs'), 'utf8'), '// as installed\n');
    execFileSync('codesign', ['--verify', '--deep', app]);
    assert.match(first, /osascript -e quit app[^\n]*\n[\s\S]*dock\.sh[\s\S]*open .*peixAIrada\.app/);
    assert.doesNotMatch(run(), /dock\.sh/, 'the same icon: the Dock is left alone');

    // the board's own rebuild puts it back as it was: closed, behind the app you are in, or in front
    const opened = (running, bundle) => {
      if (running) writeFileSync(up, '');
      writeFileSync(front, `    bundleID="${bundle}"\n`);
      return /^open (.*)$/m.exec(run(undefined, '--detached'))?.[1].replace(app, 'APP') ?? null;
    };

    assert.equal(opened(false, 'com.example.editor'), null, 'closed, it stays so');
    assert.equal(opened(true, 'com.example.editor'), '-g APP --args --behind');
    assert.equal(opened(true, 'net.peixairada.app'), 'APP');

    // signed by the one certificate there is, or of several the first Apple Development one, so it is the same app to macOS
    // after a build; by what CODESIGN_ID says before any; by none (`-`) with no other
    const [work, home, store] = ['A', 'B', 'C'].map(letter => letter.repeat(40));

    fake(join(bin, 'codesign'));

    const signedBy = (certificates, env) => {
      const list = certificates.map(([hash, name], index) => `  ${index + 1}) ${hash} "${name}"`).join('\n');

      fake(join(bin, 'security'), `cat <<'E'\n${list}\n     ${certificates.length} valid identities found\nE`);
      return /codesign --force .* -s (.+) \S+peixAIrada\.app$/m.exec(run(env))?.[1];
    };

    const developer = [work, 'Apple Development: Ana (ACME1)'];
    const id = [store, 'Developer ID Application: Acme (ACME2)'];

    assert.equal(signedBy([], {}), '-');
    assert.equal(signedBy([id], {}), store, 'the only one, whatever it is');
    assert.equal(signedBy([id, developer, [home, 'Apple Development: Ana (HOME1)']], {}), work);
    assert.equal(signedBy([id, [home, 'Apple Distribution: Acme (ACME2)']], {}), '-', 'several, none for development');
    assert.equal(signedBy([id, developer], { CODESIGN_ID: 'Developer ID' }), 'Developer ID');
  },
);
