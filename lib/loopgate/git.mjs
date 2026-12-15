// The git a goal loop's round finds (2026-12-14, bin/git): the real one for everything but a push, which goes only where
// the loop may push by itself (rules.mjs, pushWhy). A rebase, merge or cherry-pick that stops on a file no rule settles
// is kept by its branch in PEIX_CONFLICTS: that branch is not pushed till you have seen how it was resolved.
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { gitParts, judged, pushWhy } from './rules.mjs';
import { realEnv, refuseInside } from './real.mjs';

refuseInside('git');

const args = process.argv.slice(2);
const bin = process.env.PEIX_GIT || '/usr/bin/git';
const parts = gitParts(args);
const may = JSON.parse(Buffer.from(process.env.PEIX_MAY || 'e30=', 'base64').toString('utf8'));

/** What git says, asked beside the command: in the same folder and repository. */
const ask = (...more) => {
  const res = spawnSync(bin, [...parts.before, ...more], { env: realEnv(), encoding: 'utf8' });

  return res.status === 0 ? res.stdout.trim() : null;
};

/** The branch at work: the one checked out, or the one a rebase that stopped is on. */
const branchNow = () => {
  const head = ask('symbolic-ref', '--short', '-q', 'HEAD');

  if (head) return head;

  for (const kind of ['rebase-merge', 'rebase-apply']) {
    const file = ask('rev-parse', '--git-path', `${kind}/head-name`);

    try {
      if (file) return readFileSync(file, 'utf8').trim().replace('refs/heads/', '');
    } catch {
      // not that kind of rebase
    }
  }

  return null;
};

const conflicted = () => {
  try {
    return readFileSync(process.env.PEIX_CONFLICTS || '', 'utf8')
      .split('\n')
      .filter(Boolean);
  } catch {
    return []; // none stopped yet
  }
};

if (['send-pack', 'http-push', 'send-email', 'receive-pack'].includes(parts.sub)) {
  process.stderr.write(`git ${parts.sub} is not this round's\n`);
  process.exit(1);
}

if (parts.sub === 'push') {
  const to = ask('rev-parse', '--abbrev-ref', '@{push}')?.replace(/^[^/]+\//, '') || null;
  const why = pushWhy(parts, may, { at: branchNow(), to, conflicted: conflicted() });

  if (why) {
    process.stderr.write(`${why}\n`);
    process.exit(1);
  }
}

const res = spawnSync(bin, args, { env: realEnv(parts.sub === 'push'), stdio: 'inherit' });

if (res.error) process.stderr.write(`git: ${res.error.message}\n`);

if (res.status && may.push && /^(?:rebase|merge|cherry-pick|am|pull|revert)$/.test(parts.sub)) {
  const files = ask('diff', '--name-only', '--diff-filter=U')?.split('\n').filter(Boolean) || [];
  const branch = files.length && judged(files) ? branchNow() : null;

  if (branch && process.env.PEIX_CONFLICTS) appendFileSync(process.env.PEIX_CONFLICTS, `${branch}\n`);
}

process.exit(res.status ?? 1);
