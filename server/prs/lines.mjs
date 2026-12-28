// How many lines each PR changes (2026-12-28), which only the pond of the PRs place draws (public/js/prs/pond.js). GitHub
// works the number out as it is asked, up to a second and a half more for twenty PRs, so the board's own look goes without
// it: it is asked here, by the page that shows the pond, once for each commit a PR's branch is at.
import { ghQuery } from './gh.mjs';
import { prMatch } from './mentions.mjs';
import { lastRows } from './desk.mjs';

const AT_A_TIME = 20;
const MOST = 120;

/** @type {Map<string, { mark: string, lines: number | null }>} */
const known = new Map(); // address -> its lines at a commit; null: GitHub would not say

/** What a PR's lines are good for: the commit it is at, or its last change where the board has not looked yet. */
const markOf = (rows, url) => {
  const row = rows.get(url);

  return row?.head || row?.updated || '';
};

let asking = Promise.resolve();

/** Twenty PRs asked at once: what GitHub would not show of them is null. */
async function ask(urls, rows) {
  const parts = urls.map((url, at) => {
    const [, owner, name, number] = prMatch(url);

    return `l${at}: repository(owner: "${owner}", name: "${name}") { pullRequest(number: ${number}) { additions deletions } }`;
  });

  const data = await ghQuery(`query { ${parts.join(' ')} }`, {}, { part: true });

  urls.forEach((url, at) => {
    const pr = data[`l${at}`]?.pullRequest;

    known.set(url, { mark: markOf(rows, url), lines: pr ? pr.additions + pr.deletions : null });
  });
}

/** `{ <address>: lines }` for these PRs, GitHub asked for those it is not known of; one caller at a time. */
export function linesOf(asked) {
  const urls = [...new Set(Array.isArray(asked) ? asked : [])]
    .filter(url => typeof url === 'string' && prMatch(url))
    .slice(0, MOST);

  const work = asking.then(async () => {
    const rows = new Map(lastRows().map(row => [row.url, row]));
    const due = urls.filter(url => known.get(url)?.mark !== markOf(rows, url));

    for (let at = 0; at < due.length; at += AT_A_TIME) await ask(due.slice(at, at + AT_A_TIME), rows);
    return Object.fromEntries(urls.map(url => [url, known.get(url).lines]));
  });

  asking = work.then(
    () => {},
    () => {}, // its own caller says it; the next one is not held by it
  );

  return work;
}
