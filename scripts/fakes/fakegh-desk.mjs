// The calls the PRs place makes of gh (2026-12-22), for the fake gh: a GraphQL document on stdin with its variables — the
// searches, one PR read whole, one looked at before something is done to it —, a job's log, a comparison of two commits,
// and what changes something: a review, an answer, failed jobs run again, a merge. Every one of those is a line in
// FAKEGH_POSTED, `{ method, path, body }`, and moves the PR's entry in the file as GitHub would.
// A PR's entry has what only this place reads under `look`:
//   { body, additions, deletions, changedFiles, repo: { rebaseMergeAllowed, … }, canBeRebased,
//     talk: [{ id, by, at, body }],
//     words: [{ id, by, at, state, body, oid, answers }] the reviews: the commit it was on, only answers in threads
//     threads: [{ id, path, line, hunk, resolved, outdated, words: [{ by, at, body }] }],
//     checks: [{ id, name, conclusion, run, log, title }],
//     signed: 'file' | 'rule' } what keeps the repo for signed commits: its list of signers, or a rule of the branch
// and what the other looks ask of the same things (comments, reviews, threads) comes out of it: said once.
// FAKEGH_SLOW: how long a search takes, in ms. FAKEGH_DESK_LOG: a line for each search and look, what a test counts.
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { isAbsolute } from 'node:path';

const viewer = process.env.FAKEGH_VIEWER || 'me';
const face = login => (login ? { login, __typename: /\[bot\]$/.test(login) ? 'Bot' : 'User', avatarUrl: null } : null);
const nowIso = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const readPrs = () => readJson(process.env.FAKEGH_PRS);
const log = line => process.env.FAKEGH_DESK_LOG && appendFileSync(process.env.FAKEGH_DESK_LOG, `${line}\n`);

/** What a test's file says; nothing of one there is none of. One that does not parse is being written at this moment, and
 *  is read again: taken for a GitHub with no PR in it, a PR was not asked about for an hour, and its test timed out. */
export function readJson(file) {
  for (let tries = 0; file && existsSync(file); tries++) {
    try {
      return JSON.parse(readFileSync(file, 'utf8'));
    } catch (error) {
      if (tries >= 100) throw new Error(`${file} does not parse: ${error.message}`, { cause: error });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }

  return {};
}

/** What `look` says of an entry, as the fields the other looks ask for: a test writes each thing once. */
export function spread(entry) {
  const { look, ...pr } = entry;

  if (!look) return pr;

  if (look.talk && !pr.comments) {
    pr.comments = { nodes: look.talk.map(word => ({ author: face(word.by), createdAt: word.at })) };
  }

  if (look.words && !pr.reviews) {
    pr.reviews = {
      nodes: look.words.map(word => ({ author: face(word.by), state: word.state, submittedAt: word.at })),
    };
  }

  if (look.threads && !pr.threads) {
    pr.threads = look.threads.map(thread => ({
      resolved: thread.resolved,
      outdated: thread.outdated,
      first: thread.words[0].by,
      last: thread.words.at(-1).by,
    }));
  }

  return pr;
}

/** Why the call fails as a whole, or null: FAKEGH_FAIL's, as the board's other look has it. */
export function failing() {
  const fail = process.env.FAKEGH_FAIL;

  if (!fail || (isAbsolute(fail) && !existsSync(fail))) return null;
  return (
    (isAbsolute(fail) ? readFileSync(fail, 'utf8').trim() : fail) ||
    'HTTP 502: Bad Gateway (https://api.github.com/graphql)'
  );
}

const requested = pr => (pr.reviewRequests?.nodes || []).map(request => request.requestedReviewer);

/** Whether a PR is in a search's answer, by the words of it the board uses. */
function inSearch(key, pr, words) {
  const has = word => words.split(/\s+/).includes(word);
  const owners = words.match(/(?<=\buser:)\S+/g);
  const repos = words.match(/(?<=\brepo:)\S+/g);
  const reviewed = pr.viewerLatestReview || (pr.reviews?.nodes || []).some(review => review.author?.login === viewer);

  if ((pr.state || 'OPEN') !== 'OPEN') return false;
  if (owners && !owners.includes(key.split('/')[0])) return false;
  if (repos && !repos.includes(key.split('#')[0])) return false;
  if (has('draft:false') && pr.isDraft) return false;
  if (has('draft:true') && !pr.isDraft) return false;
  if (has('author:@me') && pr.author?.login !== viewer) return false;
  if (has('-author:@me') && pr.author?.login === viewer) return false;
  if (has('user-review-requested:@me') && !requested(pr).some(who => who.login === viewer)) return false;
  if (has('review-requested:@me') && !requested(pr).some(who => who.slug)) return false;
  if (has('-user-review-requested:@me') && requested(pr).some(who => who.login === viewer)) return false;
  return !has('reviewed-by:@me') || !!reviewed;
}

const light = (key, pr) => ({
  number: Number(key.split('#')[1]),
  title: pr.title,
  url: `https://github.com/${key.replace('#', '/pull/')}`,
  isDraft: !!pr.isDraft,
  createdAt: pr.createdAt,
  updatedAt: pr.updatedAt,
  author: pr.author,
  repository: { nameWithOwner: key.split('#')[0] },
  commits: pr.commits || { nodes: [] },
});

/** What the entry's `look` adds to a PR read whole. */
function whole(key, pr) {
  const look = pr.look || {};

  const said = word => ({
    databaseId: word.id,
    body: word.body,
    createdAt: word.at,
    submittedAt: word.at,
    state: word.state,
    url: `https://github.com/${key.replace('#', '/pull/')}#c${word.id}`,
    author: face(word.by),
  });

  return {
    ...spread(pr),
    mergeable: pr.mergeable || 'MERGEABLE',
    mergeStateStatus: pr.mergeStateStatus || 'CLEAN',
    body: look.body || '',
    url: `https://github.com/${key.replace('#', '/pull/')}`,
    additions: look.additions || 0,
    deletions: look.deletions || 0,
    changedFiles: look.changedFiles || 0,
    canBeRebased: look.canBeRebased !== false,
    repository: {
      nameWithOwner: key.split('#')[0],
      rebaseMergeAllowed: true,
      squashMergeAllowed: true,
      mergeCommitAllowed: true,
      ...look.repo,
    },
    talk: { nodes: (look.talk || []).map(said) },
    words: { nodes: (look.words || []).map(said) },
    reads: {
      nodes: (look.words || []).map(word => ({
        ...said(word),
        commit: word.oid ? { oid: word.oid } : null,
        comments: { nodes: [{ replyTo: word.answers ? { id: 'a comment' } : null }] },
      })),
    },
    reviewThreads: {
      nodes: (look.threads || []).map(thread => ({ isResolved: !!thread.resolved, isOutdated: !!thread.outdated })),
    },
    threads: {
      nodes: (look.threads || []).map(thread => ({
        isResolved: !!thread.resolved,
        isOutdated: !!thread.outdated,
        path: thread.path,
        line: thread.line,
        originalLine: thread.line,
        comments: {
          nodes: thread.words.map((word, index) => ({
            ...said({ id: thread.id + index, ...word }),
            diffHunk: thread.hunk || '',
          })),
        },
      })),
    },
    head: {
      nodes: [
        {
          commit: {
            oid: pr.headRefOid,
            statusCheckRollup: {
              contexts: {
                nodes: (look.checks || []).map(check => ({
                  __typename: 'CheckRun',
                  databaseId: check.id,
                  name: check.name,
                  status: check.conclusion ? 'COMPLETED' : 'IN_PROGRESS',
                  conclusion: check.conclusion || null,
                  detailsUrl: `https://github.com/${key.split('#')[0]}/runs/${check.id}`,
                  title: check.title || null,
                  summary: null,
                  checkSuite: { workflowRun: check.run ? { databaseId: check.run } : null },
                })),
              },
            },
          },
        },
      ],
    },
  };
}

/** The document's answer: every search of it, or the one PR. `shape` cuts a value to what the query selects. */
export function answerDesk({ query, variables }, select, shape) {
  const prs = readPrs();
  const sel = select(query);
  const data = { viewer: { login: viewer } };

  for (const [, name] of query.matchAll(/(\w+): search\(/g)) {
    const words = variables[`q_${name}`] || variables.q;
    const found = Object.entries(prs).filter(([key, pr]) => inSearch(key, spread(pr), words));

    log(`search ${name} ${words}`);
    found.sort(([, left], [, right]) => String(right.updatedAt).localeCompare(String(left.updatedAt)));

    const nodes = found.map(([key, pr]) => light(key, pr));

    data[name] = {
      issueCount: Number(process.env.FAKEGH_COUNT || 0) || nodes.length,
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: shape(nodes, sel[name].sub.nodes.sub, name, []),
    };
  }

  const sized = [
    ...query.matchAll(/(l\d+): repository\(owner: "([^"]+)", name: "([^"]+)"\) \{ pullRequest\(number: (\d+)\)/g),
  ];

  if (sized.length) log(`lines ${sized.length}`);

  for (const [, alias, owner, name, number] of sized) {
    const look = prs[`${owner}/${name}#${number}`]?.look;

    data[alias] = { pullRequest: look ? { additions: look.additions, deletions: look.deletions } : null };
  }

  if (/pullRequest\(number: \$number\)/.test(query)) {
    const key = Object.keys(prs).find(
      one => one.toLowerCase() === `${variables.owner}/${variables.name}#${variables.number}`.toLowerCase(),
    );

    log(`look ${key}`);

    data.repository = {
      pullRequest: key ? shape(whole(key, prs[key]), sel.repository.sub.pullRequest.sub, key, []) : null,
    };
  }

  if (/allowed_signers/.test(variables.signers || '')) {
    const { signed } = Object.entries(prs).find(([key, pr]) => {
      return key.startsWith(`${variables.owner}/${variables.name}#`) && pr.look?.signed;
    })?.[1].look || { signed: '' };

    data.repository = {
      ref: {
        branchProtectionRule: null,
        refUpdateRule: null,
        rules: { nodes: signed === 'rule' ? [{ type: 'REQUIRED_SIGNATURES' }] : [] },
      },
      object: signed === 'file' ? { __typename: 'Blob' } : null,
    };
  }

  return data;
}

/** A REST call, `[method, path, body]`: what it answers, or a throw with GitHub's words. */
export function restDesk(method, path, body) {
  const prs = readPrs();
  const [, owner, name, rest] = /^repos\/([^/]+)\/([^/]+)\/(.+)$/.exec(path) || [];
  const find = number => Object.keys(prs).find(key => key.toLowerCase() === `${owner}/${name}#${number}`.toLowerCase());
  const all = Object.entries(prs).filter(([key]) => key.toLowerCase().startsWith(`${owner}/${name}#`.toLowerCase()));

  const said = /^(?:pulls|issues)\/(\d+)\//.exec(`${rest}/`);
  const key = said && find(said[1]);
  const pr = key && prs[key];

  // two may write at once, two PRs approved together: never a file cut short, nor the other's PR as it was
  const save = () => {
    const mine = `${process.env.FAKEGH_PRS}.${process.pid}`;

    writeFileSync(mine, JSON.stringify(key ? { ...readPrs(), [key]: pr } : prs));
    renameSync(mine, process.env.FAKEGH_PRS);
  };

  if (method === 'GET') {
    const job = /^actions\/jobs\/(\d+)\/logs$/.exec(rest)?.[1];

    if (job) {
      const check = all.flatMap(([, one]) => one.look?.checks || []).find(one => String(one.id) === job);

      if (!check?.log) throw new Error('HTTP 404: Not Found');
      return check.log;
    }

    const range = /^compare\/([0-9a-f]+)\.\.\.([0-9a-f]+)$/.exec(rest);
    const compared = range && all.map(([, one]) => one.look?.compare?.[range[1]]).find(Boolean);

    if (compared) return compared;
    throw new Error('HTTP 404: Not Found');
  }

  const refused = process.env.FAKEGH_POST_FAIL;

  if (refused && existsSync(refused)) {
    throw new Error(readFileSync(refused, 'utf8').trim() || 'HTTP 422: Unprocessable Entity');
  }

  appendFileSync(process.env.FAKEGH_POSTED, `${JSON.stringify({ method, path, body })}\n`);
  const at = nowIso();

  if (pr) pr.updatedAt = at;

  if (/^pulls\/\d+\/reviews$/.test(rest)) {
    if (!pr?.look) return { html_url: `https://github.com/${owner}/${name}/pull/${said[1]}#pullrequestreview-1` };
    const state = { APPROVE: 'APPROVED', REQUEST_CHANGES: 'CHANGES_REQUESTED' }[body.event] || 'COMMENTED';

    pr.viewerLatestReview = { submittedAt: at, state, commit: { oid: body.commit_id } };

    (pr.look.words ||= []).push({
      id: Date.now() % 1e9,
      by: viewer,
      at,
      state,
      body: body.body || '',
      oid: body.commit_id,
    });

    pr.reviewRequests = {
      nodes: (pr.reviewRequests?.nodes || []).filter(({ requestedReviewer: who }) => who.login !== viewer),
    };

    save();
    return { html_url: `https://github.com/${key.replace('#', '/pull/')}#pullrequestreview-1` };
  }

  const reply = /^pulls\/\d+\/comments\/(\d+)\/replies$/.exec(rest)?.[1];

  if (reply) {
    const thread = pr.look.threads.find(one => String(one.id) === reply);

    if (!thread) throw new Error('HTTP 404: Not Found');
    thread.words.push({ by: viewer, at, body: body.body });
    save();
    return { html_url: `https://github.com/${key.replace('#', '/pull/')}#discussion_r${reply}` };
  }

  if (/^issues\/\d+\/comments$/.test(rest)) {
    (pr.look.talk ||= []).push({ id: Date.now() % 1e9, by: viewer, at, body: body.body });
    save();
    return { html_url: `https://github.com/${key.replace('#', '/pull/')}#issuecomment-1` };
  }

  const run = /^actions\/runs\/(\d+)\/rerun-failed-jobs$/.exec(rest)?.[1];

  if (run) {
    for (const [, one] of all) {
      for (const check of one.look?.checks || []) {
        if (String(check.run) !== run || check.conclusion !== 'FAILURE') continue;
        check.conclusion = null;
        one.commits = { nodes: [{ commit: { statusCheckRollup: { state: 'PENDING' } } }] };
      }
    }

    save();
    return {};
  }

  if (/^pulls\/\d+\/merge$/.test(rest)) {
    if (body.sha !== pr.headRefOid) {
      throw new Error('Head branch was modified. Review and try the merge again. (HTTP 409)');
    }

    Object.assign(pr, { state: 'MERGED', mergeStateStatus: null });
    save();
    return { merged: true, message: 'Pull Request successfully merged' };
  }

  throw new Error(`fakegh: ${method} ${path} is not faked`);
}
