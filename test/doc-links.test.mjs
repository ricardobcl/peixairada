// The docs' links to each other (2026-12-31): each goes to a file that is there, and to a heading of it by GitHub's own
// anchor, so a heading renamed takes its links along; and what a reader has to find is linked from the README.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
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

  for (const to of ['SECURITY.md', 'docs/GUIDE.md#what-1x-keeps']) assert.ok(links.includes(to), to);
});
