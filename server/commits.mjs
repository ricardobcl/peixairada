// The commits a chat's words name: which of a list of hashes git has in its folder, so that only those are links, and one
// of them read for the changes tab (changesOf, scope `commit`). Asked of the folder first, then of its project's repo,
// where a worktree's folder is gone. Nothing is fetched for the list, not even in a partial clone: a hash that is not
// here is no link. An answer is taken only when it begins with what was asked: git reads a short name as a branch's too.
import { existsSync } from 'node:fs';
import { findBin } from './bins.mjs';
import { EMPTY_TREE, gitOr, gitOut } from './changes.mjs';
import { execFileP } from './env.mjs';
import { projectDir } from './sessions.mjs';

const SHA = /^[0-9a-f]{7,40}$/i;
const SHAS_MAX = 200; // hashes one ask may bring
const BODY_MAX = 20_000; // characters of a message the page gets

/** The checkouts a chat's commits may be in: its folder's, its project's. */
async function rootsOf(session) {
  const cwd = session.live?.cwd || session.cwd;
  const roots = new Set();

  for (const dir of new Set([cwd, projectDir(cwd)])) {
    const root = dir && existsSync(dir) && (await gitOr(dir, ['rev-parse', '--show-toplevel']));

    if (root) roots.add(root);
  }

  return [...roots];
}

/** Which of `shas` are commits in `root`: asked → its whole hash. One process for all of them. */
async function commitsIn(root, shas) {
  const known = new Map();
  const bin = findBin('git', 'the commits a chat names are not links');

  if (!bin || !shas.length) return known;

  const asked = execFileP(
    bin,
    ['-C', root, '-c', 'core.disambiguate=commit', 'cat-file', '--batch-check=%(objectname) %(objecttype)'],
    { timeout: 10_000, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' } },
  );

  asked.child.stdin.on('error', () => {
    // git ended before it read them all: `asked` says why
  });

  asked.child.stdin.end(`${shas.join('\n')}\n`);
  const { stdout } = await asked;

  stdout.split('\n').forEach((line, index) => {
    const [oid, type] = line.split(' ');

    if (type === 'commit' && oid.startsWith(shas[index].toLowerCase())) known.set(shas[index], oid);
  });

  return known;
}

/** Which of the hashes git knows as commits, in the chat's folder or its project's repo.
 *  @returns {Promise<Record<string, string>>} as asked → the whole hash; one it does not know is left out */
export async function knownCommits(session, shas) {
  const known = {};
  let left = [...new Set(Array.isArray(shas) ? shas : [])].filter(sha => SHA.test(sha)).slice(0, SHAS_MAX);

  for (const root of left.length ? await rootsOf(session) : []) {
    for (const [sha, oid] of await commitsIn(root, left)) known[sha] = oid;
    left = left.filter(sha => !known[sha]);
    if (!left.length) break;
  }

  return known;
}

/** One commit: where it is, what it is against (its first parent, or nothing at all), its message and who wrote it. */
export async function commitOf(session, sha) {
  if (!SHA.test(sha || '')) return { error: 'which commit? — commit=<its hash>' };

  for (const root of await rootsOf(session)) {
    const oid = (await commitsIn(root, [sha])).get(sha);

    if (!oid) continue;

    const said = await gitOut(root, [
      'show',
      '--no-patch',
      '--no-show-signature',
      '--no-notes',
      '--format=%P%x00%an%x00%aI%x00%s%x00%b',
      oid,
    ]);

    const [parents, author, at, subject, body] = said.split('\0');
    const from = parents.split(' ').filter(Boolean);

    return {
      root,
      from: from[0] || EMPTY_TREE,
      said: { sha: oid, author, at, subject, body: body.trim().slice(0, BODY_MAX), merge: from.length > 1 },
    };
  }

  return { error: `git has no commit ${sha.slice(0, 12)} in this chat’s folder or its project’s` };
}
