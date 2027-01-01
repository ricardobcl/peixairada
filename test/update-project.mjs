// The update tests' throwaway project (2026-10-14, out of test/update.test.mjs, so its stories run as files of their own,
// side by side): a bare "origin", a clone the server updates (`co`) and one that commits and pushes (`dev`); its
// server.mjs a few lines that answer, its lib/testserver.mjs, check-page and page the real ones (the pre-flight runs
// them); the restart, the app's build and npm stand-ins that write down what they were asked; the installed app a folder
// with an Info.plist, stamped as build.sh does. Every commit is signed by the project's own key, which its
// .github/allowed_signers names (2026-11-06: the server takes only a signed tip); `push(…, { sign })` signs with another
// key, or `false` not at all. Its server follows every commit (UPDATE_CHANNEL main): the stories before releases (2026-11-27)
// are a tip's; `release(version)` cuts one, for test/update-release.test.mjs.
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPage } from '../lib/page.mjs';
import { tmpDir } from '../lib/testserver.mjs';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const TINY = `import { createServer } from 'node:http';\nconst s = createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); });\ns.listen(Number(process.env.PORT), '127.0.0.1', () => console.log('[tiny] listening on ' + process.env.PORT));\nprocess.on('SIGTERM', () => process.exit(0));\n`;
export const PAGE = readPage(); // put together: the tiny project's page is one file

/** origin.git, a clone the server updates (`co`) and one that commits and pushes (`dev`); the stand-ins write to `marks`;
 *  the installed app (`app`) built from the first commit's mac/, until a build stamps it again. */
export function project() {
  const root = tmpDir('peix-upd-');
  const origin = join(root, 'origin.git');
  const co = join(root, 'co');
  const dev = join(root, 'dev');
  const marks = join(root, 'marks');
  const app = join(root, 'peixAIrada.app');

  const keygen = name => {
    const keyFile = join(root, name);

    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', keyFile]);
    return keyFile;
  };

  const signer = keygen('signer');

  const signs = key =>
    key
      ? ['-c', 'gpg.format=ssh', '-c', `user.signingkey=${key}`, '-c', 'commit.gpgsign=true']
      : ['-c', 'commit.gpgsign=false'];

  const gitSigned = (key, cwd, ...args) =>
    execFileSync('git', [...signs(key), '-c', 'core.hooksPath=/dev/null', '-C', cwd, ...args], {
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    }).trim();

  const git = (cwd, ...args) => gitSigned(signer, cwd, ...args);

  const signers = (...keys) =>
    `${keys
      .map(
        key =>
          `test@example.com namespaces="git" ${readFileSync(`${key}.pub`, 'utf8').trim().split(' ').slice(0, 2).join(' ')}`,
      )
      .join('\n')}\n`;

  const write = (dir, files) => {
    for (const [file, body] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), body);
    }
  };

  mkdirSync(dev);
  git(dev, 'init', '-q', '-b', 'main');

  write(dev, {
    'server.mjs': TINY,
    'package.json': '{ "name": "tiny" }\n',
    'README.md': 'tiny\n',
    'public/index.html': PAGE,
    '.github/allowed_signers': signers(signer),
  });

  for (const file of [
    'lib/platform.mjs',
    'lib/testserver.mjs',
    'lib/page.mjs',
    'scripts/check-page.mjs',
    'mac/Sources/main.swift',
    'mac/Sources/Keys.swift',
  ]) {
    cpSync(join(ROOT, file), join(dev, file));
  }

  git(dev, 'add', '-A');
  git(dev, 'commit', '-q', '-m', 'the first');
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dev, 'remote', 'add', 'origin', origin);
  git(dev, 'push', '-q', '-u', 'origin', 'main');
  git(root, 'clone', '-q', origin, co);

  const plist = join(app, 'Contents', 'Info.plist');

  const stamp = tree => {
    mkdirSync(dirname(plist), { recursive: true });

    writeFileSync(
      plist,
      `<plist version="1.0"><dict>\n  <key>PeixSource</key><string>${tree}</string>\n</dict></plist>\n`,
    );
  };

  stamp(git(co, 'rev-parse', 'HEAD:mac'));

  const stand = (name, then = '') => {
    const script = join(root, name);

    writeFileSync(script, `#!/bin/sh\necho "${name} $*" >> "${marks}"\n${then}`);
    chmodSync(script, 0o755);
    return script;
  };

  // the app's build as build.sh ends: stamped with the checkout's mac/ and `installed →`, or a compiler's complaint; held
  // while a file says so (30 s at most), so a test lets it end when it has looked, not after a sleep a slow Mac outlasts
  const build = stand(
    'build',
    `n=0; while [ -f "${root}/build-held" ] && [ $n -lt 300 ]; do sleep 0.1; n=$((n + 1)); done\n[ -f "${root}/build-fails" ] && { echo "swiftc: error: no such module 'Cocoa'"; exit 1; }\nprintf '<plist><dict><key>PeixSource</key><string>%s</string></dict></plist>\\n' "$(git -C "${co}" rev-parse HEAD:mac)" > "${plist}"\necho "installed → /Applications/peixAIrada.app"\n`,
  );

  const env = {
    UPDATE_DIR: co,
    UPDATE_RESTART_BIN: stand('restart'),
    UPDATE_BUILD_BIN: build,
    NPM_BIN: stand('npm'),
    BOARD_APP: app,
    UPDATE_CHANNEL: 'main',
    TRYOUT_MS: '300',
  };

  /** a commit on origin, as from someone else's machine; its sha
   *  @param {Record<string, string>} files each file's path and text
   *  @param {string} [msg]
   *  @param {{ sign?: string | false }} [opts] the key it is signed with, or false for none */
  const push = (files, msg = 'a change', { sign = signer } = {}) => {
    write(dev, files);
    git(dev, 'add', '-A');
    gitSigned(sign, dev, 'commit', '-q', '-m', msg);
    git(dev, 'push', '-q');
    return git(dev, 'rev-parse', 'HEAD');
  };

  /** a release on origin (2026-11-27), as scripts/release.mjs cuts one: package.json's version set and its notes at the
   *  top of CHANGELOG.md, in one commit; its sha */
  const release = (version, notes = `### New\n\n- what ${version} brings\n`, opts) => {
    const log = join(dev, 'CHANGELOG.md');
    const older = existsSync(log) ? readFileSync(log, 'utf8').replace(/^# Changelog\n+/, '') : '';

    return push(
      {
        'package.json': `{ "name": "tiny", "version": "${version}" }\n`,
        'CHANGELOG.md': `# Changelog\n\n## ${version} — 27 November 2026\n\n${notes}\n${older}`,
      },
      `Release ${version}`,
      opts,
    );
  };

  const head = () => git(co, 'rev-parse', 'HEAD');
  const asked = () => (existsSync(marks) ? readFileSync(marks, 'utf8').trim().split('\n') : []);

  /** a commit made here, in the checkout the server runs from — never pushed, so no pull ever brings it */
  const commit = (files, msg = 'a change of mine') => {
    write(co, files);
    git(co, 'add', '-A');
    git(co, 'commit', '-q', '-m', msg);
    return git(co, 'rev-parse', 'HEAD');
  };

  const builds = () => asked().filter(line => line.startsWith('build ')).length;

  return {
    root,
    co,
    env,
    git,
    write,
    push,
    release,
    commit,
    head,
    asked,
    builds,
    stamp,
    keygen,
    signer,
    signers,
    flag: (name, on) => (on ? writeFileSync(join(root, name), '') : rmSync(join(root, name), { force: true })),
  };
}
