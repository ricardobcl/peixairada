// A throwaway repo of plugins for the tests of what comes from GitHub (PLUGIN_GITHUB: a folder of bare repos).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

/** A server part that answers `word` and its pid. */
export const SERVER = word =>
  `export const start = ctx => ctx.route(() => ({ body: { word: ${JSON.stringify(word)}, pid: process.pid } }));\n`;

/** A throwaway repo of plugins: its bare origin under `github/<owner>/<repo>.git`, and a clone that commits and pushes. */
export function repoOf(github, name, files) {
  const dev = tmpDir('peix-plugdev-');
  const key = join(dev, '.key');
  const origin = join(github, `${name}.git`);

  const git = (signed, ...args) =>
    execFileSync(
      'git',
      [
        ...(signed
          ? ['-c', 'gpg.format=ssh', '-c', `user.signingkey=${key}`, '-c', 'commit.gpgsign=true']
          : ['-c', 'commit.gpgsign=false']),
        '-c',
        'core.hooksPath=/dev/null',
        '-C',
        dev,
        ...args,
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 't',
          GIT_AUTHOR_EMAIL: 't@example.com',
          GIT_COMMITTER_NAME: 't',
          GIT_COMMITTER_EMAIL: 't@example.com',
        },
      },
    ).trim();

  const put = more => {
    for (const [file, body] of Object.entries(more)) {
      mkdirSync(dirname(join(dev, file)), { recursive: true });
      writeFileSync(join(dev, file), body);
    }
  };

  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 't', '-f', key]);
  writeFileSync(join(dev, '.gitignore'), '.key*\n');
  git(false, 'init', '-q', '-b', 'main');
  put(files);
  git(false, 'add', '-A');
  git(false, 'commit', '-q', '-m', 'first');
  mkdirSync(dirname(origin), { recursive: true });
  execFileSync('git', ['clone', '-q', '--bare', dev, origin]);
  git(false, 'remote', 'add', 'origin', origin);

  return {
    signers: () =>
      `t@example.com namespaces="git" ${readFileSync(`${key}.pub`, 'utf8').trim().split(' ').slice(0, 2).join(' ')}\n`,
    push: (more, subject, { signed = false } = {}) => {
      put(more);
      git(false, 'add', '-A');
      git(signed, 'commit', '-q', '-m', subject);
      git(false, 'push', '-q', 'origin', 'main');
      return git(false, 'rev-parse', 'HEAD');
    },
  };
}
