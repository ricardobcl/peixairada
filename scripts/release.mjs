// A release of the board (2026-11-27): the signed commit that sets package.json's version — the next minor, 0.2, 0.3…, or
// with --major the next major, 1.0 — and puts its notes at the top of CHANGELOG.md, tagged v0.N.0 and published on GitHub
// from the same notes. Boards on Releases (Settings › Updates › Follow, the default) take the newest one and show its
// notes (server/update.mjs); the notes are written for the people who use the board, drafted by Claude from what this
// prints and edited by you — the /release skill (.claude/skills/release/SKILL.md) is the procedure.
//
//   node scripts/release.mjs [--since <date | ref>] [--major]        what the notes are drafted from: the last release, the
//                                                                    next, the DECISIONS.md entries, the commits since
//   node scripts/release.mjs cut <notes.md> [--date <d>] [--major]   the release commit and its tag, the notes the file's
//   node scripts/release.mjs publish                                 main and the tag to origin, the GitHub release made
//
// Both want a green ci run of the code that goes out (2026-12-31, `greenCi`): `cut` one of HEAD, which is pushed and waited
// for first, and `publish` one of the commit under the release's, the same but for the version and the notes. --without-ci,
// said to each, goes on with none.
// A word it does not know is refused: a version given to `cut` was passed over, and the next minor cut in its place.
// Run in the checkout, on main. `cut` takes nothing but the release: a staged change, or one to the three files it
// writes, is refused; `publish` only a release commit signed by a key in .github/allowed_signers — a board takes no
// other, so an unsigned one pushed would stop every board on Releases. GH_BIN is the tests' gh.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHANGELOG, changelogSections, NOTE_CHARS, relName, verParts } from '../lib/changelog.mjs';

const DIR = process.cwd();
const git = (...args) => execFileSync('git', ['-C', DIR, ...args], { encoding: 'utf8' }).trim();

const tryGit = (...args) => {
  try {
    return git(...args);
  } catch {
    return '';
  }
};

const die = line => {
  console.error(line);
  process.exit(1);
};

const many = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const writtenAt = ref => {
  try {
    return JSON.parse(git('show', `${ref}:package.json`)).version || null;
  } catch {
    return null;
  }
};

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const longDate = (date = new Date()) => `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

/** Ends it unless ci's newest finished run of `sha` is green: a push's or one started by hand. The night's is another
 *  look, every drawer on the GPU, and a pull request's is of a merge; a cancelled one, a newer push's doing, says nothing.
 *  @param {string} sha @param {string} not what is not done, `not cut` or `not published` */
function greenCi(sha, not) {
  const at = sha.slice(0, 7);
  const anyway = 'or go on without: --without-ci';
  let runs;

  try {
    runs = JSON.parse(
      execFileSync(
        process.env.GH_BIN || 'gh',
        ['run', 'list', '--workflow', 'ci.yml', '--commit', sha, '--json', 'status,conclusion,event,url'],
        { cwd: DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      ),
    );
  } catch (error) {
    return die(
      `${not}: GitHub was not asked for ci's run of ${at}, ${String(error.stderr || error.message).trim()} — ${anyway}`,
    );
  }

  const ours = runs.filter(run => run.event === 'push' || run.event === 'workflow_dispatch'); // newest first
  const ended = ours.find(run => run.status === 'completed' && run.conclusion !== 'cancelled');

  if (ended?.conclusion === 'success') return;
  if (ended) die(`${not}: ci's run of ${at} ended in ${ended.conclusion}, ${ended.url} — mend it, ${anyway}`);
  const going = ours.find(run => run.status !== 'completed');

  if (going) die(`${not}: ci is still at ${at}, ${going.url} — wait for it, ${anyway}`);
  die(`${not}: ci has not looked at ${at} — push it and wait for its run, ${anyway}`);
}

const HEAD_CHANGELOG = `# Changelog

What each release of peixAIrada brought, newest first. A board on *Releases* (Settings › Updates › Follow, the default)
takes the newest one and shows its notes; *Every commit* follows main.
`;

/** The commit that set the version HEAD is on, and when — the last release. */
function lastRelease() {
  const version = writtenAt('HEAD');

  if (!version) die('package.json has no version here');

  const sha = git(
    'log',
    '-1',
    '--format=%H',
    '--pickaxe-regex',
    '-S',
    `"version": *"${version.replace(/[.+]/g, '\\$&')}"`,
    '--',
    'package.json',
  );

  return { version, sha, date: sha ? git('show', '-s', '--format=%cs', sha) : null };
}

/** The next release: the next minor (2026-11-27, V1: a fix that cannot wait is a minor too), or the next major if asked. */
function nextVersion(version, major) {
  const parts = verParts(version);

  if (!parts) die(`package.json's version, ${version}, is no x.y.z`);
  return major ? `${parts[0] + 1}.0.0` : `${parts[0]}.${parts[1] + 1}.0`;
}

/** The parts of the board a commit's files are (server/update.mjs' updateParts), or `notes` for none of them. */
function partsOf(files) {
  const has = new Set();

  for (const file of files) {
    if (/^package(-lock)?\.json$/.test(file)) has.add('deps');
    else if (file === 'server.mjs' || /^(server|lib)\//.test(file)) has.add('server');
    else if (file.startsWith('public/')) has.add('page');
    else if (file.startsWith('mac/') && !file.endsWith('.md')) has.add('app');
  }

  return has.size ? [...has].join('+') : 'notes';
}

/** DECISIONS.md's bullets dated on or after `since` (YYYY-MM-DD): the date and the bullet's first line. */
function decisionsSince(since) {
  let text = '';

  try {
    text = readFileSync(join(DIR, 'docs', 'DECISIONS.md'), 'utf8');
  } catch {
    // no DECISIONS.md: no entries to list
  }

  return [...text.matchAll(/^- \((\d{4}-\d{2}-\d{2})\) ([^\n]*)$/gm)]
    .filter(match => !since || match[1] >= since)
    .map(match => ({ date: match[1], title: match[2].trim() }));
}

/** @param {Flags} opts */
function draft({ since: sinceArg, major }) {
  const last = lastRelease();
  const next = nextVersion(last.version, major);

  const dated = /^\d{4}-\d{2}-\d{2}$/.test(sinceArg || '');
  const from = sinceArg && !dated ? tryGit('rev-parse', '--verify', `${sinceArg}^{commit}`) : last.sha;

  if (sinceArg && !dated && !from) die(`--since ${sinceArg}: no such commit or date`);
  const sinceDate = dated ? sinceArg : from ? git('show', '-s', '--format=%cs', from) : null;
  const range = dated ? ['--since', `${sinceArg}T00:00`, 'HEAD'] : from ? [`${from}..HEAD`] : ['HEAD'];

  const log = tryGit('log', '--format=%x1e%h%x1f%cs%x1f%s', '--name-only', ...range)
    .split('\x1e')
    .filter(Boolean)
    .map(block => {
      const [head, ...files] = block.trim().split('\n');
      const [hash, date, subject] = head.split('\x1f');

      return { h: hash, d: date, s: subject, part: partsOf(files.filter(Boolean)) };
    });

  const facing = log.filter(commit => commit.part !== 'notes').length;

  console.log(
    `peixAIrada: the last release ${relName(last.version)} (${last.sha.slice(0, 7)}, ${last.date}); the next ${relName(next)}`,
  );

  console.log(
    `${many(log.length, 'commit')} since ${sinceDate || 'the start'} — ${facing} touch the page, the server or the app`,
  );

  const dec = decisionsSince(sinceDate);

  console.log(`\nDECISIONS.md, ${dec.length} ${dec.length === 1 ? 'entry' : 'entries'} since ${sinceDate}:`);
  for (const entry of dec) console.log(`  ${entry.date}  ${entry.title}`);
  console.log('\nThe commits, newest first:');
  for (const commit of log) console.log(`  ${commit.d} ${commit.h} [${commit.part}] ${commit.s}`);

  console.log(`\nThe notes: markdown, ### New / ### Changed / ### Security / ### Fixed; then
  node scripts/release.mjs cut <notes.md>${major ? ' --major' : ''}`);
}

/** @param {string} file @param {Flags} opts */
function cut(file, { date, major, 'without-ci': withoutCi }) {
  if (!file || !existsSync(file)) die('cut <notes.md>: the notes, as a markdown file');
  const notes = readFileSync(file, 'utf8').trim();

  if (!notes) die(`${file} is empty`);
  if (/^## /m.test(notes)) die(`${file}: no "## " heading in the notes — the release's own heading is written for you`);

  if (notes.length > NOTE_CHARS) {
    die(`${file}: ${notes.length} characters — boards show ${NOTE_CHARS} of a release's notes, and no more`);
  }

  const touched = tryGit('status', '--porcelain', '--', 'package.json', 'package-lock.json', CHANGELOG);

  if (touched) {
    die(`not cut: ${touched.split('\n').length} of package.json, package-lock.json, ${CHANGELOG} changed here`);
  }

  if (tryGit('diff', '--cached', '--name-only')) {
    die('not cut: something is staged — the release commit holds the release alone');
  }

  const branch = tryGit('symbolic-ref', '--quiet', '--short', 'HEAD');

  if (branch !== 'main') console.warn(`(on ${branch || 'no branch'}, not main: boards follow origin's main)`);

  const last = lastRelease();
  const next = nextVersion(last.version, major);
  const name = relName(next);
  const tag = `v${next}`;

  if (tryGit('rev-parse', '--verify', '--quiet', `refs/tags/${tag}`)) die(`not cut: the tag ${tag} is here already`);
  if (!withoutCi) greenCi(git('rev-parse', 'HEAD'), 'not cut');

  // the notes at the top: under the file's own head, before the newest release
  const path = join(DIR, CHANGELOG);
  const was = existsSync(path) ? readFileSync(path, 'utf8') : HEAD_CHANGELOG;
  const section = `## ${name} — ${date || longDate()}\n\n${notes}\n\n`;
  const at = was.search(/^## /m);

  writeFileSync(path, at < 0 ? `${was.trimEnd()}\n\n${section}` : was.slice(0, at) + section + was.slice(at));
  if (changelogSections(readFileSync(path, 'utf8'))[0]?.version !== name) die(`${CHANGELOG} did not read back`);

  for (const manifest of ['package.json', 'package-lock.json']) {
    const manifestPath = join(DIR, manifest);

    if (!existsSync(manifestPath)) continue;
    const json = JSON.parse(readFileSync(manifestPath, 'utf8'));

    json.version = next;
    if (json.packages?.['']) json.packages[''].version = next;
    writeFileSync(manifestPath, `${JSON.stringify(json, null, 2)}\n`);
  }

  git(
    'add',
    '--',
    'package.json',
    CHANGELOG,
    ...(existsSync(join(DIR, 'package-lock.json')) ? ['package-lock.json'] : []),
  );

  git('commit', '-q', '-m', `Release ${name}`, '-m', `Its notes are ${CHANGELOG}'s, at the top.`);
  git('tag', '-s', tag, '-m', `peixAIrada ${name}`);

  console.log(`cut ${name}: ${git('rev-parse', '--short', 'HEAD')} Release ${name}, tagged ${tag}
  node scripts/release.mjs publish${withoutCi ? ' --without-ci' : ''}     pushes main and ${tag}, and makes the GitHub release`);
}

/** @param {Flags} opts */
function publish({ 'without-ci': withoutCi }) {
  const version = writtenAt('HEAD');
  const tag = `v${version}`;
  const name = relName(version);

  const at = tryGit('rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`);

  if (!at) die(`not published: no tag ${tag} here — node scripts/release.mjs cut first`);
  if (tryGit('symbolic-ref', '--quiet', '--short', 'HEAD') !== 'main') die('not published: not on main');
  if (writtenAt(`${at}^`) === version) die(`not published: ${tag} is not on the commit that set ${version}`);

  // a board takes only a release a key it trusts signed (server/update.mjs' signedBy): checked as they will
  try {
    execFileSync(
      'git',
      ['-C', DIR, '-c', `gpg.ssh.allowedSignersFile=${join(DIR, '.github', 'allowed_signers')}`, 'verify-commit', at],
      { stdio: 'pipe' },
    );
  } catch {
    die(`not published: ${at.slice(0, 7)} is not signed by a key in .github/allowed_signers — no board would take it`);
  }

  const notes = changelogSections(git('show', `${at}:${CHANGELOG}`)).find(section => section.version === name);

  if (!notes) die(`not published: ${CHANGELOG} has no ${name} at ${tag}`);
  if (!withoutCi) greenCi(git('rev-parse', `${at}^`), 'not published');
  git('push', '-q', 'origin', 'main');
  git('push', '-q', 'origin', `refs/tags/${tag}`);
  const tmp = mkdtempSync(join(tmpdir(), 'peixairada-release-'));

  try {
    writeFileSync(join(tmp, 'notes.md'), `${notes.md}\n`);

    execFileSync(
      process.env.GH_BIN || 'gh',
      [
        'release',
        'create',
        tag,
        '--verify-tag',
        '--title',
        `peixAIrada ${name}`,
        '--notes-file',
        join(tmp, 'notes.md'),
      ],
      { cwd: DIR, stdio: 'inherit' },
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  console.log(`published ${name}: main and ${tag} on origin, the GitHub release made`);
}

const USAGE =
  'node scripts/release.mjs [--since <date | ref>] [--major] | cut <notes.md> [--date <d>] [--major] [--without-ci] | publish [--without-ci]';

/** @typedef {{ since?: string, date?: string, major?: boolean, 'without-ci'?: boolean }} Flags */

/** The words after the command: its flags, and the rest by place. One it does not take, or a flag with no value, ends it.
 *  @returns {{ opts: Flags, rest: string[] }} */
function wordsOf(args, takes, places) {
  const opts = {};
  const rest = [];

  for (let index = 0; index < args.length; index++) {
    const word = args[index];
    const flag = word.startsWith('--') ? word.slice(2) : null;

    if (flag === null && rest.length < places) rest.push(word);
    else if (flag === null || !takes.includes(flag)) die(`${word}: not known here\n${USAGE}`);
    else if (flag === 'major' || flag === 'without-ci') opts[flag] = true;
    else {
      opts[flag] = args[++index];
      if (!opts[flag] || opts[flag].startsWith('--')) die(`${word}: with nothing after it\n${USAGE}`);
    }
  }

  return { opts, rest };
}

const args = process.argv.slice(2);
const cmd = args[0]?.startsWith('--') ? undefined : args.shift();

if (cmd === undefined) draft(wordsOf(args, ['since', 'major'], 0).opts);
else if (cmd === 'cut') {
  const { opts, rest } = wordsOf(args, ['date', 'major', 'without-ci'], 1);

  cut(rest[0], opts);
} else if (cmd === 'publish') {
  publish(wordsOf(args, ['without-ci'], 0).opts);
} else die(USAGE);
