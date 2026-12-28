// The PRs place's reader (2026-12-22): every PR that may want you, whether a chat holds it or not — asked of you by name,
// reviewed by you, or your own — in the setup's GitHub owners (`roots`' orgs; none set, wherever you are asked).
//   · Four light searches, one after the other, fifty a page: a point each, and nothing in them GitHub has to work out,
//     since it gives up at ten seconds. Read all the way, so the numbers are the list's own.
//   · Then the board's own look (queuePr, status.mjs) only at a PR never looked at, or that GitHub updated since, or of
//     yours and near its merge: its base moves without a word of the PR's.
//   · On a clock of its own only while a page is there to see it or PRs are read early (DESK_MS), at the place's opening when the last is a
//     minute old, at a press of ↻. A read that fails changes nothing: it is said, with the time of the last good one, and
//     the next waits twice as long — a minute, with no network.
// What was read is kept in the database, so the place has its list as it opens after a restart. Rows are rows.mjs'.
import { dbOpen, migrate, stmt, tx } from '../db.mjs';
import { ghQuery } from './gh.mjs';
import { prKey } from './mentions.mjs';
import { deskRow, DONE_MS, OLD_MS, waits } from './rows.mjs';
import { shownPr } from './refs.mjs';
import { prAsked, prStatus, queuePr } from './status.mjs';
import { homeChats } from './ties.mjs';
import { setTurnsDirty, unwaiveTurn, waiveTurn } from './turn.mjs';
import { claudeOnAll, deskOver } from '../loops/goals/desk.mjs';
import { yesesOn } from '../loops/outbox.mjs';
import { offline, OFFLINE_MS, slept } from '../offline.mjs';
import { ghRepoOf } from '../repos.mjs';
import { cardTitle } from '../sessions.mjs';
import { boardConfig, boardCwds, setup } from '../setup.mjs';
import { autoOf } from '../auto.mjs';
import { earlyTick } from './early.mjs';
import { broadcast, sseClients } from '../sse.mjs';
import { forgotten, indexing, prTurns, saveState, sessions } from '../state.mjs';

const DESK_MS = Number(process.env.DESK_MS || 5 * 60_000); // 0: only when asked

export const DESK_TICK_MS = Math.min(30_000, DESK_MS || 30_000);
const FRESH_MS = 60_000; // the place opened: a read older than this is read again
const PRESS_MS = 3000;
const PAUSE_MAX_MS = 30 * 60_000;
const BASE_MS = 15 * 60_000; // your PR near its merge, looked at again though nothing of its own moved
const PAGE = 50; // with their checks, GitHub takes some four seconds for these, and gives up at ten
const PAGES = 6;
const KEEP_MS = 1000;
const TEAMS_MS = 10 * 60_000;
const TEAMS_MAX = 50;
const TEAM_REPOS = 30; // GitHub takes no longer a search

const LIGHT = checks =>
  `... on PullRequest { number title url isDraft createdAt updatedAt author { login __typename avatarUrl(size: 48) } repository { nameWithOwner }${checks ? ' commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }' : ''} }`;

const CHECKS = { SUCCESS: 'pass', FAILURE: 'fail', ERROR: 'fail', PENDING: 'pending', EXPECTED: 'pending' };

/** What is asked for: what waits on your review first, then what you reviewed, your own, and your drafts — whose checks
 *  nobody waits for. @type {[string, string][]} */
const SEARCHES = [
  ['asked', 'user-review-requested:@me'],
  ['reviewed', 'reviewed-by:@me -author:@me'],
  ['mine', 'author:@me draft:false'],
  ['drafts', 'author:@me draft:true'],
];

const DESK_STEPS = [
  `CREATE TABLE desk_prs (url TEXT PRIMARY KEY, light TEXT NOT NULL, info TEXT, at INTEGER NOT NULL);
   CREATE TABLE desk_away (url TEXT PRIMARY KEY, mark TEXT NOT NULL, at INTEGER NOT NULL)`,
];

/** @typedef {import('./rows.mjs').Light} Light */
/** @type {Map<string, Light>} */
const found = new Map(); // url -> what the searches said of it; one gone since stays while it is told
const away = new Map(); // url -> the mark it was put away under
const teams = { at: 0, rows: [], total: 0, reading: null, error: '' };

export const desk = { at: 0, triedAt: 0, reading: null, error: '', pause: 0, me: null, v: 0, waits: 0, any: 0 };

const owners = () => [
  ...new Set(
    boardConfig()
      .roots.map(root => root.org)
      .filter(Boolean),
  ),
];

const within = list => list.map(owner => ` user:${owner}`).join('');

/** @returns {Light} */
function lightOf(node) {
  const [owner, name] = node.repository.nameWithOwner.split('/');

  return {
    url: prKey(owner, name, node.number),
    repo: node.repository.nameWithOwner,
    number: node.number,
    title: node.title,
    author: node.author?.login || 'someone',
    avatar: node.author?.avatarUrl || null,
    mine: false,
    asked: false,
    draft: !!node.isDraft,
    updated: node.updatedAt,
    created: node.createdAt,
    checks: CHECKS[node.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state] ?? null,
  };
}

/** Every PR a search has, a page after the other; a page GitHub did not answer is asked once more. */
async function searchAll(name, words) {
  const out = [];
  let after = null;

  for (let page = 0; page < PAGES; page++) {
    const ask = () =>
      ghQuery(
        `query($q: String!, $after: String) { viewer { login } ${name}: search(type: ISSUE, first: ${PAGE}, query: $q, after: $after) { issueCount pageInfo { hasNextPage endCursor } nodes { ${LIGHT(name !== 'drafts')} } } }`,
        { q: `is:pr is:open archived:false sort:updated-desc ${words}`, after },
      );

    const data = await ask().catch(error =>
      /\b50[0234]\b|in time/.test(error.message) ? ask() : Promise.reject(error),
    );

    desk.me = data.viewer.login;
    out.push(...data[name].nodes.filter(node => node?.number));
    if (!data[name].pageInfo.hasNextPage) break;
    after = data[name].pageInfo.endCursor;
  }

  return out;
}

/** Whether a PR is worth the board's own look now. */
function lookDue(light, now) {
  const known = prStatus.get(light.url);

  if (!known) return !light.draft; // a draft: what the search says of it will do
  if (known.missing || !known.facts) return true; // queuePr knows when one GitHub would not show may be asked again
  if (known.facts.bot === undefined) return true; // looked at before a look said it: a bot's would count as a person's
  if ((known.updated || '') < light.updated || (!light.draft && known.facts.checks !== light.checks)) return true;

  const near =
    known.facts.mine && (known.step?.k === 'merge' || known.step?.k === 'fix' || known.facts.decision === 'approved');

  return near && now - known.checkedAt > BASE_MS;
}

/** GitHub read: the searches, then the looks they ask for. One at a time; whoever asks meanwhile waits for it. */
export function readDesk() {
  desk.reading ??= read().finally(() => {
    desk.reading = null;
    deskSoon();
  });

  deskSoon();
  return desk.reading;
}

async function read() {
  desk.triedAt = Date.now();
  const scope = within(owners());
  /** @type {Map<string, Light>} */
  const next = new Map();

  try {
    for (const [name, words] of SEARCHES) {
      for (const node of await searchAll(name, `${words}${scope}`)) {
        const light = lightOf(node);
        const one = next.get(light.url) || light;

        one.asked ||= name === 'asked';
        one.mine ||= name === 'mine' || name === 'drafts';
        next.set(light.url, one);
        if (!desk.at) found.set(light.url, one); // the first read ever: shown as it comes
      }

      if (!desk.at) deskSoon();
    }
  } catch (error) {
    const noNet = offline(error.message);

    if (!noNet || desk.error !== error.message) console.error(`[peixairada] PRs: ${error.message}`);
    desk.error = error.message;
    desk.pause = noNet ? Math.min(OFFLINE_MS, DESK_MS) : Math.min(Math.max(desk.pause * 2, DESK_MS), PAUSE_MAX_MS);
    return;
  }

  const now = Date.now();

  // one no search has any more: a last look says whether it merged, or is just no longer yours
  for (const [url, light] of found) {
    if (next.has(url) || (light.goneAt && now - light.goneAt > DONE_MS)) continue;
    next.set(url, { ...light, asked: false, goneAt: light.goneAt || now });
    if (!light.goneAt) queuePr(url, 0);
  }

  found.clear();
  for (const [url, light] of next) found.set(url, light);
  Object.assign(desk, { at: now, error: '', pause: 0 });

  // what may be your turn first, what nobody touched in weeks last
  const order = light => (now - Date.parse(light.updated) > OLD_MS ? 3 : light.asked ? 0 : light.mine ? 1 : 2);

  for (const light of [...next.values()].sort((left, right) => order(left) - order(right))) {
    if (!light.goneAt && lookDue(light, now)) queuePr(light.url, 0);
  }

  keepDesk();
}

let tickedAt = 0;

/** On a clock, while a page is there to see it. */
export function deskTick(now = Date.now()) {
  if (slept(tickedAt, now)) desk.pause = 0;
  tickedAt = now;
  deskOver();
  if (!DESK_MS || indexing || desk.reading) return;
  earlyTick(now);
  if (!sseClients.size && !autoOf(setup).early.on) return; // nobody to show it to, and nothing to read ahead
  if (now - desk.triedAt >= (desk.pause || DESK_MS)) void readDesk();
}

/** Asked for by the page: the place opened (`press` false), or ↻. A press after a read that failed always goes. */
export function askDesk(press) {
  if ((press && desk.error) || Date.now() - desk.triedAt > (press ? PRESS_MS : FRESH_MS)) void readDesk();
}

// ---- kept through a restart ----------------------------------------------------------------------------------------------

/** The tables, and what they kept: the list, and what the board knew of each PR in it, asked again as it ages. */
export function initDesk() {
  if (!migrate('desk', DESK_STEPS)) return;

  for (const row of stmt('SELECT url, mark FROM desk_away').all()) away.set(row.url, row.mark);

  for (const row of stmt('SELECT url, light, info, at FROM desk_prs').all()) {
    try {
      const info = row.info && JSON.parse(row.info);

      found.set(row.url, JSON.parse(row.light));
      if (info && !prStatus.has(row.url)) prStatus.set(row.url, info);
      desk.at = Math.max(desk.at, row.at);
    } catch {
      // a row that does not read: the next search has it again
    }
  }
}

function keepDesk() {
  clearTimeout(keeping);
  keeping = null;
  if (!dbOpen()) return;

  try {
    tx(() => {
      stmt('DELETE FROM desk_prs').run();

      for (const [url, light] of found) {
        const info = prStatus.get(url);

        stmt('INSERT INTO desk_prs (url, light, info, at) VALUES (?, ?, ?, ?)').run(
          url,
          JSON.stringify(light),
          info?.facts ? JSON.stringify(info) : null,
          desk.at,
        );
      }
    });
  } catch (error) {
    console.error(`[peixairada] PRs not kept — ${error.message}`);
  }
}

// ---- the rows ------------------------------------------------------------------------------------------------------------

/** A PR only a chat holds, as a search would have said it. */
function lightFrom(pr, info) {
  const [, owner, name, number] = /github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/.exec(pr.url) || [];

  return {
    url: pr.url,
    repo: info?.repo || `${owner}/${name}`,
    number: +number,
    title: pr.title || '',
    author: info?.facts?.author || '',
    avatar: (info?.people || []).find(person => person.login === info?.facts?.author)?.avatar || null,
    mine: !!info?.facts?.mine,
    asked: false,
    draft: pr.state === 'draft',
    updated: pr.updated || '',
    created: info?.created || '',
    checks: pr.checks,
  };
}

/** Every row of Your turn and Their turn, and what merged within the day: the searches' and the chats' own, once each. */
export function deskRows(now = Date.now()) {
  /** @type {Map<string, Light>} */
  const all = new Map(found);

  for (const session of sessions.values()) {
    if (forgotten(session)) continue;

    for (const pr of session.prs) {
      if (!all.has(pr.url) && pr.step?.yours && shownPr(pr)) all.set(pr.url, lightFrom(pr, prStatus.get(pr.url)));
    }
  }

  const rows = [];
  const homes = homeChats();
  const claudes = claudeOnAll();

  for (const [url, light] of all) {
    const info = prStatus.get(url) || null;
    const done = info?.state === 'merged' || info?.state === 'closed';
    const home = homes.get(url) || null;
    const claude = claudes.get(url) || null;

    if (light.goneAt && !done && !(info?.facts?.yours && home) && !claude) continue; // no longer yours, or not said yet
    if (done && now - (Date.parse(info.updated) || light.goneAt || 0) > DONE_MS) continue;

    const turn = prTurns[url];

    rows.push({
      ...deskRow(light, info, {
        now,
        turnKey: turn?.came ?? turn?.key ?? '',
        awayAs: away.get(url) ?? null,
        claude,
        chat: home && { id: home.id, title: cardTitle(home) || '' },
      }),
      ...yesesOn(url),
    });
  }

  return rows.sort((left, right) => right.at.localeCompare(left.at) || left.url.localeCompare(right.url));
}

let said = '';
let soon = null;
let keeping = null;

/** What the rail and an open place need to know: whether anything waits, and that the rows changed (`v`). */
export function deskState() {
  return {
    v: desk.v,
    at: desk.at,
    waits: desk.waits,
    any: desk.any,
    reading: !!desk.reading || [...found.keys()].some(url => !prStatus.has(url) && prAsked(url)), // the first looks count
    error: desk.error,
  };
}

/** @type {ReturnType<typeof deskRows>} */
let settled = [];

/** The rows as they were when something of them last changed: for what looks at them on a clock. */
export const lastRows = () => settled;

function settle() {
  const rows = (settled = deskRows());
  const now = JSON.stringify(rows);

  if (now !== said) {
    desk.v++;
    if (said) keeping ??= setTimeout(keepDesk, KEEP_MS); // what the looks said since, written once for many
  }

  said = now;
  desk.waits = rows.filter(waits).length;
  desk.any = rows.filter(row => row.tab !== 'done').length;
}

let told = '';

/** Something a row is read from changed: the rows read again a moment on, and the pages told, once for however many. */
export function deskSoon() {
  if (soon || indexing) return;

  soon = setTimeout(() => {
    soon = null;
    settle();
    const state = JSON.stringify(deskState());

    if (state === told) return;
    told = state;
    broadcast('desk', deskState());
  }, 150);
}

/** What the place draws. */
export function deskList() {
  settle();
  return { ...deskState(), me: desk.me, owners: owners(), rows: deskRows() };
}

export const rowOf = url => deskRows().find(row => row.url === url) || null;

// ---- put away till something new happens -----------------------------------------------------------------------------------

/** "Not now": off Your turn till something new comes, wherever the board says it is your move. */
export function putAway(url) {
  if (rowOf(url)?.tab !== 'yours') return false;
  if (prStatus.get(url)?.turn?.you && waiveTurn(url)) saveState();
  const row = rowOf(url); // what GitHub says of it besides may still be yours to do: that is put away too

  if (row?.tab === 'yours') {
    away.set(url, row.key);

    if (dbOpen()) {
      stmt(
        'INSERT INTO desk_away (url, mark, at) VALUES (?, ?, ?) ON CONFLICT (url) DO UPDATE SET mark = excluded.mark, at = excluded.at',
      ).run(url, row.key, Date.now());
    }
  }

  deskSoon();
  return true;
}

export function bringBack(url) {
  const had = away.delete(url);

  if (had && dbOpen()) stmt('DELETE FROM desk_away WHERE url = ?').run(url);
  const let_ = unwaiveTurn(url);

  if (let_) {
    setTurnsDirty(false);
    saveState();
  }

  deskSoon();
  return had || let_;
}

// ---- your teams' ---------------------------------------------------------------------------------------------------------
// Asked of a team you are in, not of you: often by the hundred, so read only when its tab is open, the newest of the
// repos your chats work in, and never a number that calls you.

const repoNames = () => {
  const out = new Set();

  for (const cwd of boardCwds()) {
    const repo = ghRepoOf(cwd);

    if (repo) out.add(`${repo.owner}/${repo.name}`);
  }

  return [...out].slice(0, TEAM_REPOS);
};

async function readTeams() {
  const repos = repoNames();
  const where = repos.length ? repos.map(repo => ` repo:${repo}`).join('') : within(owners());

  const words = `is:pr is:open archived:false draft:false sort:updated-desc review-requested:@me -user-review-requested:@me -author:@me${where}`;

  try {
    const data = await ghQuery(
      `query($q: String!) { teams: search(type: ISSUE, first: ${TEAMS_MAX}, query: $q) { issueCount nodes { ${LIGHT(true)} } } }`,
      { q: words },
    );

    Object.assign(teams, {
      at: Date.now(),
      rows: data.teams.nodes.filter(node => node?.number).map(lightOf),
      total: data.teams.issueCount,
      error: '',
    });
  } catch (error) {
    teams.error = error.message;
  }
}

/** The teams' tab: what was read, read again first when it is old or asked for. */
export async function teamList(press = false) {
  if (press || Date.now() - teams.at > TEAMS_MS) {
    teams.reading ??= readTeams().finally(() => {
      teams.reading = null;
    });

    if (press || !teams.at) await teams.reading;
  }

  const yours = new Set(deskRows().map(row => row.url));

  return {
    at: teams.at,
    error: teams.error,
    more: Math.max(0, teams.total - teams.rows.length),
    all: `https://github.com/pulls?q=${encodeURIComponent('is:pr is:open archived:false draft:false review-requested:@me sort:updated-desc')}`,
    rows: teams.rows
      .filter(light => !yours.has(light.url))
      .map(light => ({
        ...deskRow(light, prStatus.get(light.url) || null),
        tab: 'teams',
        group: light.repo,
        why: `by ${light.author}`,
        ...yesesOn(light.url),
      })),
  };
}
