// Cutting a release (2026-11-27, scripts/release.mjs) against a throwaway repo signed by its own key: what the notes are
// drafted from, the release commit and its signed tag — the notes at the top of CHANGELOG.md as the board reads them —,
// and the push and GitHub release that publish it, refused for a release no trusted key signed; and both the cut and the
// publish refused for code ci has not found green, unless told to go on without.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { changelogSections } from '../lib/changelog.mjs';
import { tmpDir } from '../lib/testserver.mjs';
import { ROOT } from './update-project.mjs';

const SCRIPT = join(ROOT, 'scripts', 'release.mjs');

test(
  'release.mjs: the draft, the cut, the publish — and an unsigned release kept back',
  { timeout: 60_000 },
  async () => {
    const root = tmpDir('peix-rel-');
    const repo = join(root, 'repo');
    const origin = join(root, 'origin.git');
    const key = join(root, 'signer');
    const ghLog = join(root, 'gh.log');
    const gh = join(root, 'gh');

    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'test', '-f', key]);

    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: 'test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GH_BIN: gh,
    };

    const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env }).trim();

    const run = (...args) =>
      new Promise(res =>
        execFile(process.execPath, [SCRIPT, ...args], { cwd: repo, env, timeout: 30_000 }, (error, out, err) =>
          res({ code: error ? error.code : 0, out: out + err }),
        ),
      );

    const write = files => {
      for (const [file, body] of Object.entries(files)) {
        mkdirSync(join(repo, file, '..'), { recursive: true });
        writeFileSync(join(repo, file), body);
      }
    };

    const commit = (files, msg) => {
      write(files);
      git(repo, 'add', '-A');
      git(repo, 'commit', '-q', '-m', msg);
    };

    // GitHub's CLI: ci's runs of a commit as `ci` left them, and what else it is asked in its log
    writeFileSync(
      gh,
      `#!/bin/sh\nif [ "$1 $2 $3 $4 $5" = "run list --workflow ci.yml --commit" ]; then cat "${root}/ci-$6" 2>/dev/null || echo "[]"; exit; fi\n` +
        `echo "$@" >> "${ghLog}"\ncat "$(eval echo \\$$#)" >> "${ghLog}"\n`,
    );

    chmodSync(gh, 0o755);

    /** ci's runs of HEAD, newest first: [event, status, conclusion] each. */
    const ci = (...runs) =>
      writeFileSync(
        join(root, `ci-${git(repo, 'rev-parse', 'HEAD')}`),
        JSON.stringify(
          runs.map(([event, status, conclusion]) => ({
            event,
            status,
            conclusion,
            url: `https://ci.example/${event}`,
          })),
        ),
      );

    mkdirSync(repo);
    git(repo, 'init', '-q', '-b', 'main');

    for (const [setting, value] of [
      ['gpg.format', 'ssh'],
      ['user.signingkey', `${key}.pub`],
      ['commit.gpgsign', 'true'],
      ['core.hooksPath', '/dev/null'],
    ]) {
      git(repo, 'config', setting, value);
    }

    commit(
      {
        'package.json': '{\n  "name": "tiny",\n  "version": "0.1.0"\n}\n',
        'package-lock.json':
          '{\n  "name": "tiny",\n  "version": "0.1.0",\n  "lockfileVersion": 3,\n  "packages": {\n    "": {\n      "name": "tiny",\n      "version": "0.1.0"\n    }\n  }\n}\n',
        '.github/allowed_signers': `test@example.com namespaces="git" ${readFileSync(`${key}.pub`, 'utf8').trim().split(' ').slice(0, 2).join(' ')}\n`,
        'docs/DECISIONS.md':
          '# Decisions\n\n## Standing decisions\n\n- (2026-11-26) Space\n  and more words\n- (2020-01-01) old\n',
      },
      'the first',
    );

    git(root, 'init', '-q', '--bare', '-b', 'main', origin);
    git(repo, 'remote', 'add', 'origin', origin);
    git(repo, 'push', '-q', '-u', 'origin', 'main');
    commit({ 'public/index.html': '<p>space</p>\n' }, 'Space on the page');
    commit({ 'README.md': 'tiny\n' }, 'the readme');

    // the draft's inputs
    let result = await run('--since', '2026-01-01');

    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /^peixAIrada: the last release 0\.1 \([0-9a-f]{7}, \d{4}-\d{2}-\d{2}\); the next 0\.2$/m);
    assert.match(result.out, /^3 commits since 2026-01-01 — 2 touch the page, the server or the app$/m);
    assert.match(result.out, /^DECISIONS\.md, 1 entry since 2026-01-01:\n {2}2026-11-26 {2}Space$/m);
    assert.match(result.out, /^ {2}\d{4}-\d{2}-\d{2} [0-9a-f]{7} \[page\] Space on the page$/m);
    assert.match(result.out, /\[notes\] the readme$/m);

    // the cut: the notes at the top of a new CHANGELOG.md, the version in both files, one commit, a signed tag
    const notes = join(root, 'notes.md');

    writeFileSync(notes, `- ${'long '.repeat(2500)}`);
    result = await run('cut', notes);
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /12501 characters — boards show 12000/);

    writeFileSync(notes, '### New\n\n- **Space** shows every chat as a node.\n');
    write({ 'scratch.txt': 'not mine to commit\n' });

    // code ci has not found green is not cut: the night's run and a pull request's are not the ones asked about
    const before = git(repo, 'rev-parse', 'HEAD');

    for (const { runs, why } of [
      { runs: [], why: /^not cut: ci has not looked at [0-9a-f]{7} — push it/ },
      {
        runs: [
          ['schedule', 'completed', 'success'],
          ['pull_request', 'completed', 'success'],
          ['push', 'completed', 'cancelled'],
        ],
        why: /ci has not looked at/,
      },
      { runs: [['push', 'in_progress', '']], why: /^not cut: ci is still at [0-9a-f]{7}, https:\/\/ci\.example\/push/ },
      {
        runs: [
          ['workflow_dispatch', 'completed', 'failure'],
          ['push', 'completed', 'success'],
        ],
        why: /ended in failure, https:/,
      },
    ]) {
      ci(...runs);
      result = await run('cut', notes);
      assert.equal(result.code, 1, result.out);
      assert.match(result.out, why);
      assert.match(result.out, /--without-ci$/m, 'the way past it is said');
    }

    writeFileSync(join(root, `ci-${before}`), 'no JSON');
    assert.match((await run('cut', notes)).out, /^not cut: GitHub was not asked/);
    assert.equal(git(repo, 'status', '--porcelain', '--untracked-files=no'), '', 'nothing written');
    ci(['push', 'queued', ''], ['schedule', 'completed', 'failure'], ['push', 'completed', 'success']);
    result = await run('cut', notes, '--date', '27 November 2026');
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /^cut 0\.2: [0-9a-f]{7} Release 0\.2, tagged v0\.2\.0$/m);
    assert.equal(git(repo, 'log', '-1', '--format=%s'), 'Release 0.2');

    assert.deepEqual(
      git(repo, 'show', '--name-only', '--format=', 'HEAD').split('\n').sort(),
      ['CHANGELOG.md', 'package-lock.json', 'package.json'],
      'the release alone',
    );

    const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
    const lock = JSON.parse(readFileSync(join(repo, 'package-lock.json'), 'utf8'));

    assert.deepEqual([pkg.version, lock.version, lock.packages[''].version], ['0.2.0', '0.2.0', '0.2.0']);
    const log = readFileSync(join(repo, 'CHANGELOG.md'), 'utf8');

    assert.match(log, /^# Changelog\n/);

    assert.deepEqual(changelogSections(log), [
      { version: '0.2', title: '27 November 2026', md: '### New\n\n- **Space** shows every chat as a node.' },
    ]);

    assert.equal(git(repo, 'rev-parse', 'v0.2.0^{commit}'), git(repo, 'rev-parse', 'HEAD'));

    // signed by the repo's key: verify-tag throws on anything else
    execFileSync(
      'git',
      ['-C', repo, '-c', `gpg.ssh.allowedSignersFile=${join(repo, '.github/allowed_signers')}`, 'verify-tag', 'v0.2.0'],
      { env, stdio: 'ignore' },
    );

    write({ 'package.json': '{ "name": "tiny", "version": "0.2.0", "private": true }\n' });
    result = await run('cut', notes);
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /^not cut: 1 of package\.json, package-lock\.json, CHANGELOG\.md changed here$/m);
    git(repo, 'checkout', '--', 'package.json');

    // publish: main and the tag on origin, the release made from the same notes, once the commit under it is green
    const green = readFileSync(join(root, `ci-${before}`), 'utf8');

    writeFileSync(join(root, `ci-${before}`), '[]');
    result = await run('publish');
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, new RegExp(`^not published: ci has not looked at ${before.slice(0, 7)}`));
    assert.notEqual(git(origin, 'rev-parse', 'main'), git(repo, 'rev-parse', 'HEAD'), 'nothing pushed');
    writeFileSync(join(root, `ci-${before}`), green);
    result = await run('publish');
    assert.equal(result.code, 0, result.out);
    assert.equal(git(origin, 'rev-parse', 'main'), git(repo, 'rev-parse', 'HEAD'));
    assert.equal(git(origin, 'rev-parse', 'v0.2.0^{commit}'), git(repo, 'rev-parse', 'HEAD'));
    const asked = readFileSync(ghLog, 'utf8');

    assert.match(asked, /^release create v0\.2\.0 --verify-tag --title peixAIrada 0\.2 --notes-file \S+notes\.md\n/);
    assert.match(asked, /\n### New\n\n- \*\*Space\*\* shows every chat as a node\.\n$/);

    // a major, asked for by its flag; a version given any other way is refused, not passed over for the next minor
    const head = git(repo, 'rev-parse', 'HEAD');

    writeFileSync(notes, '- one point oh\n');

    for (const words of [
      ['cut', notes, '1.0.0'],
      ['cut', '--version', '1.0.0', notes],
      ['cut', notes, '--date'],
      ['publish', '--major'],
      ['1.0'],
    ]) {
      result = await run(...words);
      assert.equal(result.code, 1, `${words.join(' ')}: ${result.out}`);
      assert.match(result.out, /^node scripts\/release\.mjs \[--since/m, 'how it is asked');
    }

    assert.equal(git(repo, 'rev-parse', 'HEAD'), head, 'nothing cut');
    result = await run('--major');
    assert.match(result.out, /^peixAIrada: the last release 0\.2 .*; the next 1\.0$/m);
    assert.match(result.out, /cut <notes\.md> --major$/m);
    ci(['push', 'completed', 'success']);
    result = await run('cut', notes, '--major');
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /^cut 1\.0: [0-9a-f]{7} Release 1\.0, tagged v1\.0\.0$/m);
    assert.equal(JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).version, '1.0.0');

    assert.deepEqual(
      changelogSections(readFileSync(join(repo, 'CHANGELOG.md'), 'utf8')).map(section => section.version),
      ['1.0', '0.2'],
    );

    result = await run('publish');
    assert.equal(result.code, 0, result.out);
    assert.equal(git(origin, 'rev-parse', 'v1.0.0^{commit}'), git(repo, 'rev-parse', 'HEAD'));

    // a release no trusted key signed is not pushed: no board would take it
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(notes, '- three\n');
    result = await run('cut', notes, '--without-ci');
    assert.equal(result.code, 0, result.out);
    assert.match(result.out, /release\.mjs publish --without-ci /, 'publish asks too, and is told so');
    result = await run('publish', '--without-ci');
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /^not published: [0-9a-f]{7} is not signed by a key in \.github\/allowed_signers/m);
    assert.notEqual(git(origin, 'rev-parse', 'main'), git(repo, 'rev-parse', 'HEAD'), 'nothing pushed');
  },
);
