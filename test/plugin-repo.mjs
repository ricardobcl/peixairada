// A throwaway repo of plugins for the tests of what comes from GitHub (PLUGIN_GITHUB: a folder of bare repos).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpDir } from '../lib/testserver.mjs';

/** A server part that answers `word` and its pid. */
export const SERVER = word =>
  `export const start = ctx => ctx.route(() => ({ body: { word: ${JSON.stringify(word)}, pid: process.pid } }));\n`;

/** A throwaway repo of plugins: its bare origin under `github/<owner>/<repo>.git`, and a clone that commits and pushes. */
export function repoOf(github, name, files) {
  const dev = tmpDir('peix-plugdev-');
  const origin = join(github, `${name}.git`);

  /** A key of its own, by name, made the first time it is asked for. */
  const keyOf = (who = 't') => {
    const key = join(dev, `.key-${who}`);

    if (!existsSync(key)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', who, '-f', key]);
    return key;
  };

  /** `signed`: true, the key of `t`; a name, that one's; false, not at all. */
  const git = (signed, ...args) =>
    execFileSync(
      'git',
      [
        ...(signed
          ? [
              '-c',
              'gpg.format=ssh',
              '-c',
              `user.signingkey=${keyOf(signed === true ? 't' : signed)}`,
              '-c',
              'commit.gpgsign=true',
            ]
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

  writeFileSync(join(dev, '.gitignore'), '.key*\n');
  git(false, 'init', '-q', '-b', 'main');
  put(files);
  git(false, 'add', '-A');
  git(false, 'commit', '-q', '-m', 'first');
  mkdirSync(dirname(origin), { recursive: true });
  execFileSync('git', ['clone', '-q', '--bare', dev, origin]);
  git(false, 'remote', 'add', 'origin', origin);

  return {
    /** The list of keys a repo names: these people's. */
    signers: (...who) =>
      (who.length ? who : ['t'])
        .map(
          name =>
            `${name}@example.com namespaces="git" ${readFileSync(`${keyOf(name)}.pub`, 'utf8')
              .trim()
              .split(' ')
              .slice(0, 2)
              .join(' ')}\n`,
        )
        .join(''),
    /** A commit pushed: files put (null: taken away), signed or not.
     *  @param {Record<string, string | null>} more
     *  @param {string} subject
     *  @param {{signed?: boolean | string}} [how] */
    push: (more, subject, { signed = false } = {}) => {
      for (const [file, body] of Object.entries(more)) if (body === null) rmSync(join(dev, file));
      put(Object.fromEntries(Object.entries(more).filter(([, body]) => body !== null)));
      git(false, 'add', '-A');
      git(signed, 'commit', '-q', '-m', subject);
      git(false, 'push', '-q', 'origin', 'main');
      return git(false, 'rev-parse', 'HEAD');
    },
  };
}
