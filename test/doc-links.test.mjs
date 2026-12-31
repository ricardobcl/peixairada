// The docs' links to each other (2026-12-31): each goes to a file that is there, and to a heading of it by GitHub's own
// anchor, so a heading renamed takes its links along; and what a reader has to find is linked from the README.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

const DOCS = ['README.md', 'SECURITY.md', 'CHANGELOG.md', 'docs/GUIDE.md', 'docs/PLUGINS.md', 'docs/DECISIONS.md'];

/** A file's text without its code, and the anchors GitHub gives its headings. */
const textOf = file => readFileSync(join(ROOT, file), 'utf8').replace(/^```[\s\S]*?^```/gm, '');

const anchorsOf = file =>
  [...textOf(file).matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) =>
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
      .replaceAll(' ', '-'),
  );

const linksOf = file =>
  [...textOf(file).matchAll(/\]\((?![a-z]+:)([^)\s]+)\)/g)].map(([, to]) => {
    const [path, anchor = ''] = to.split('#');

    return { to, file: path ? relative(ROOT, join(ROOT, dirname(file), path)) : file, anchor };
  });

test('every link from one doc to another goes to a file and a heading that are there', () => {
  const lost = [];
  let seen = 0;

  for (const doc of DOCS) {
    for (const { to, file, anchor } of linksOf(doc)) {
      seen++;
      if (!existsSync(join(ROOT, file))) lost.push(`${doc}: ${to}`);
      else if (anchor && !anchorsOf(file).includes(anchor)) lost.push(`${doc}: ${to}`);
    }
  }

  assert.ok(seen > 20, `${seen} read`);
  assert.deepEqual(lost, []);
});

test('the README links what a reader has to find', () => {
  const links = linksOf('README.md').map(link => link.to);

  for (const to of ['SECURITY.md', 'docs/GUIDE.md#what-1x-keeps', 'docs/GUIDE.md#what-leaves-your-machine']) {
    assert.ok(links.includes(to), to);
  }
});

test('both install sections name the Claude Code the board’s plugin needs, and neither says there is no plugin', () => {
  const needs = /const OLDEST = \[(\d+), (\d+), (\d+)\]/.exec(
    readFileSync(join(ROOT, 'server/slack/inchat.mjs'), 'utf8'),
  );

  const version = needs.slice(1).join('.');

  for (const [doc, heading] of [
    ['README.md', '🚀 Install'],
    ['docs/GUIDE.md', 'Install in full'],
  ]) {
    const text = readFileSync(join(ROOT, doc), 'utf8').replace(/\s+/g, ' ');

    assert.ok(text.split(`## ${heading}`)[1].slice(0, 1500).includes(`${version} or later`), `${doc}: ${version}`);
    assert.doesNotMatch(text, /no Claude Code plugin/);
    assert.match(text, /a hook/i, `${doc}: what a Claude it starts is given`);
  }
});

// Claude Code lets a chat go 30 days after its last word, and the board has only what is there.
test('the docs say how long a chat is there, where they speak of done and of finding', () => {
  const guide = readFileSync(join(ROOT, 'docs/GUIDE.md'), 'utf8');

  for (const heading of ['The board', 'Find']) {
    assert.match(guide.split(`\n## ${heading}\n`)[1].split('\n## ')[0], /`cleanupPeriodDays`/, heading);
  }

  assert.doesNotMatch(readFileSync(join(ROOT, 'README.md'), 'utf8'), /ever said/);
});

test('the page for a plugin’s author says what giving it to others takes', () => {
  const page = readFileSync(join(ROOT, 'docs/PLUGINS.md'), 'utf8');
  const others = page.split('\n## Giving it to others\n')[1]?.split('\n## ')[0] || '';

  for (const word of ['`node_modules`', '`.github/allowed_signers`', 'force-push', '`version`']) {
    assert.ok(others.includes(word), word);
  }

  for (const text of [page, readFileSync(join(ROOT, 'lib/plugin-api.d.ts'), 'utf8')]) {
    assert.doesNotMatch(text, /uses\s+(\/\/ )?all of it/, 'the example does not');
  }
});

// What the server asks the network for: each host its code names, by the guide's word for it. One that is not here is new:
// it goes in the guide's list first. The two at the end are no address of the server's, and nobody asks them anything.
const HOSTS = {
  'api.anthropic.com': '**Anthropic**',
  'api.github.com': '**GitHub**',
  'avatars.githubusercontent.com': 'faces',
  'en.wikipedia.org': '**Wikipedia**',
  'github.com': '**GitHub**',
  'media.giphy.com': 'Giphy',
  'update.code.visualstudio.com': '**VS Code**',
  'uploads.github.com': '**GitHub**',
  'www.instagram.com': '**Instagram**',
  'acme.atlassian.net': '**Jira**', // an example, in what Settings says of a site
  'release.files.ghostty.org': '', // where lib/vendor's file came from
};

test('the guide’s list of what leaves the Mac has every host and program the server asks', () => {
  const list = /^### What leaves your machine\n([\s\S]*?)^##/m.exec(
    readFileSync(join(ROOT, 'docs/GUIDE.md'), 'utf8'),
  )?.[1];

  assert.ok(list, 'under a heading of its own');

  const code = globSync(['server/**/*.mjs', 'lib/**/*.mjs'], { cwd: ROOT })
    .map(file => readFileSync(join(ROOT, file), 'utf8'))
    .join('\n');

  const named = new Set([...code.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/g)].map(([, host]) => host));

  assert.deepEqual([...named].sort(), Object.keys(HOSTS).sort());
  for (const [host, word] of Object.entries(HOSTS)) assert.ok(list.includes(word), `${host}: ${word}`);

  for (const program of ['`npm ci`', '`brew install --cask zed`', '`gh`', '`git`']) {
    assert.ok(list.includes(program), program);
  }

  assert.match(list, /a PR you have it review or fix/);
});
