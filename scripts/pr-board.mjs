// A made-up board for the scenarios about many PRs (2026-12-14): three chats and sixteen PRs of four acme repos, GitHub
// the fake gh answering from a file the scenario may rewrite.
//   · `ledger` — "Split the ledger out of billing": opened fifteen PRs over two days (`gh pr create`), a stack of five
//     in billing-api (#101 merged, #102 approved and green, #103 changes asked, #104 failing, #105 a draft), four in
//     billing-web, two in the sdk, reviewed kenji's infra#91 and opened infra#93, then pushed to #103. By next step:
//     reply #57 and #103 (a comment after your last word, two threads waiting each), fix #104 and #108 (checks), review
//     infra#91 (pushed since yours), merge #102 and sdk#12, a draft #105, seven done.
//   · `emails` — "Invoice emails": named billing-web#57 and billing-api#103 in one prompt, opened billing-web#60.
//   · `status` — "Monday status for the team": Claude's report listing nine of the ledger chat's PRs.
// `prBoard()` writes the chats and the PRs and hands back the scenario's `meta`, the chats' ids and folders, `url`
// and `write(change)`, which rewrites the PRs' file as GitHub moving. Stand-in names throughout.
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../lib/testserver.mjs';
import { slugOf } from './fixture.mjs';

export const prUrl = (repo, number) => `https://github.com/acme/${repo}/pull/${number}`;

const face = (login, fill) => ({
  login,
  __typename: 'User',
  avatarUrl: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16" fill="${fill}"/></svg>`)}`,
});

export const PEOPLE = {
  me: face('me', '#c96442'),
  mara: face('mara', '#d14d72'),
  joel: face('joel', '#2e9e6a'),
  priya: face('priya', '#8a5cf6'),
  kenji: face('kenji', '#e5892a'),
};

export function prBoard({ prefs = {}, env = {}, fake = false } = {}) {
  const root = tmpDir('peix-prs-');
  const claudeDir = join(root, 'claude');
  const file = join(root, 'prs.json');
  const now = Date.now();
  const at = min => new Date(now - min * 60_000);

  const iso = min =>
    at(min)
      .toISOString()
      .replace(/\.\d+Z$/, 'Z');

  const { me, mara, joel, priya, kenji } = PEOPLE;

  mkdirSync(join(claudeDir, 'sessions'), { recursive: true });

  /** One chat's transcript, said through `kit`: you, Claude's words, a tool call with its result, its title. */
  function chat(cwd, build) {
    mkdirSync(cwd, { recursive: true });
    const id = randomUUID();

    const base = {
      isSidechain: false,
      userType: 'external',
      entrypoint: 'cli',
      cwd,
      sessionId: id,
      version: 'fixture',
      gitBranch: 'main',
    };

    const lines = [];

    const line = (min, role, content, stop, branch) => ({
      ...base,
      ...(branch && { gitBranch: branch }),
      parentUuid: null,
      type: role,
      uuid: randomUUID(),
      timestamp: at(min).toISOString(),
      message:
        role === 'user'
          ? { role, content }
          : {
              model: 'fixture-1',
              id: `msg_${randomUUID().slice(0, 8)}`,
              type: 'message',
              role,
              content,
              stop_reason: stop,
            },
    });

    build({
      you: (min, text, branch) => lines.push(line(min, 'user', [{ type: 'text', text }], null, branch)),
      said: (min, text, branch) => lines.push(line(min, 'assistant', [{ type: 'text', text }], 'end_turn', branch)),
      tool: (min, name, input, result, branch) => {
        const use = `toolu_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

        lines.push(line(min, 'assistant', [{ type: 'tool_use', id: use, name, input }], 'tool_use', branch));

        lines.push(
          line(min - 0.02, 'user', [{ type: 'tool_result', tool_use_id: use, content: result }], null, branch),
        );
      },
      title: text => lines.push({ type: 'ai-title', aiTitle: text, sessionId: id }),
    });

    const dir = join(claudeDir, 'projects', slugOf(cwd));

    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${id}.jsonl`), `${lines.map(entry => JSON.stringify(entry)).join('\n')}\n`);
    return { id, cwd };
  }

  /** A folder that reads as a checkout of acme/<name>: its origin in a git config, which is all the board reads. */
  const checkout = name => {
    const dir = join(root, name);

    mkdirSync(join(dir, '.git'), { recursive: true });
    writeFileSync(join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    writeFileSync(join(dir, '.git', 'config'), `[remote "origin"]\n\turl = https://github.com/acme/${name}.git\n`);
    return dir;
  };

  const api = checkout('billing-api');
  const web = checkout('billing-web');

  const ledger = chat(api, ({ you, said, tool, title }) => {
    const open = (min, repo, number, what) =>
      tool(min, 'Bash', { command: 'gh pr create --fill', description: what }, prUrl(repo, number));

    title('Split the ledger out of billing');

    you(
      2900,
      'Split the ledger out of billing-api: its own table, a backfill, then switch reads. Small stacked PRs please.',
    );

    open(2860, 'billing-api', 101, 'Open the first layer');
    open(2850, 'billing-api', 102, 'Open the write path');
    open(2840, 'billing-api', 103, 'Open the backfill');

    said(
      2835,
      `Stack is up: ${prUrl('billing-api', 101)} → ${prUrl('billing-api', 102)} → ${prUrl('billing-api', 103)}.`,
    );

    you(2400, 'Now the read path behind a flag, and the drop of the old table as a draft.');
    open(2390, 'billing-api', 104, 'Open the read switch');
    open(2380, 'billing-api', 105, 'Open the drop');
    said(2375, 'Opened #104 and #105 (draft) on top of the stack.');
    you(2000, 'The web side: entries on invoices, pagination, and the balance widget.');
    open(1990, 'billing-web', 55, 'Open entries on invoices');
    open(1985, 'billing-web', 56, 'Open pagination');
    open(1980, 'billing-web', 57, 'Open the balance widget');
    open(1975, 'billing-web', 58, 'Open the legacy flag');
    said(1970, 'Four PRs on billing-web: billing-web#55, billing-web#56, billing-web#57, billing-web#58.');
    you(1500, `review kenji's replica PR ${prUrl('infra', 91)} and open the alarms`);

    tool(
      1490,
      'Bash',
      {
        command: `gh pr review ${prUrl('infra', 91)} --request-changes -b "lag alarm first"`,
        description: 'Review it',
      },
      'Requested changes',
    );

    open(1480, 'infra', 93, 'Open the alarms');
    you(1100, 'The SDK needs a ledger client.');
    open(1090, 'sdk', 12, 'Open the client');
    open(1080, 'sdk', 13, 'Open the cursor');
    you(600, 'Fix the rounding bug mara found, and bump pg.');
    open(590, 'billing-api', 108, 'Open the rounding fix');
    open(580, 'billing-api', 109, 'Open the pg bump');
    said(575, 'Opened #108 and #109.');
    you(90, `mara asked for changes on #103, address them — the write path in \`#102\` stays as it is`);
    tool(80, 'Edit', { file_path: `${api}/jobs/backfill.ts` }, 'The file has been updated.');
    tool(70, 'Bash', { command: 'git push origin ledger-3', description: 'Push' }, 'pushed');

    said(
      68,
      'Pushed the batching fix to billing-api#103; two of her threads are still open — they need your call. Point #7 of her review is done.',
    );
  });

  const emails = chat(web, ({ you, said, tool, title }) => {
    title('Invoice emails');

    you(
      300,
      'Send an email when an invoice is issued. Use the balance from acme/billing-web#57 once it lands, like billing-api#103 does.',
    );

    tool(250, 'Bash', { command: 'gh pr create --fill', description: 'Open the PR' }, prUrl('billing-web', 60));
    said(245, `Opened ${prUrl('billing-web', 60)}; it reads the balance the way #57 will.`);
  });

  const status = chat(api, ({ you, said, title }) => {
    title('Monday status for the team');
    you(40, 'write my Monday status: what is open, what merged');

    said(
      35,
      [
        `Merged: ${[prUrl('billing-api', 101), prUrl('billing-web', 55), prUrl('billing-web', 56), prUrl('sdk', 13)].join(', ')}`,
        `Open: ${[prUrl('billing-api', 102), prUrl('billing-api', 103), prUrl('billing-api', 104), prUrl('billing-web', 57), prUrl('sdk', 12)].join(', ')}`,
      ].join('\n'),
    );
  });

  const ci = state => ({ commits: { nodes: [{ commit: { statusCheckRollup: { state } } }] } });

  // a PR's review threads, the fake gh's own way of saying them: who began each and who wrote last, resolved or not
  const thread = (first, last = first, more = {}) => ({ first, last, ...more });
  const done = first => thread(first, first, { resolved: true });

  // what stands between it and its merge, and its place in GitHub's own stack
  const merge = (mergeStateStatus, mergeable = 'MERGEABLE') => ({ mergeStateStatus, mergeable });
  const layer = position => ({ stack: { number: 102, size: 4 }, stackEntry: { position } });

  const push = (who, min) => ({
    __typename: 'PullRequestCommit',
    commit: { committedDate: iso(min), author: { user: { login: who.login } } },
  });

  const merged = (url, min) => ({
    marks: {
      nodes: [{ __typename: 'MergedEvent', createdAt: iso(min), url, actor: { login: 'me', __typename: 'User' } }],
    },
  });

  const review = (who, state, min) => ({ author: who, state, submittedAt: iso(min) });

  const pr = fields => ({
    isDraft: false,
    isCrossRepository: false,
    headRefOid: 'A',
    author: me,
    viewerLatestReview: null,
    reviewRequests: { nodes: [] },
    reviews: { nodes: [] },
    comments: { nodes: [] },
    pushes: { nodes: [] },
    asks: { nodes: [] },
    reviewThreads: { nodes: [] },
    ...fields,
  });

  const prs = {
    'acme/billing-api#101': pr({
      state: 'MERGED',
      title: 'Ledger: extract the entries table',
      baseRefName: 'main',
      headRefName: 'ledger-1',
      createdAt: iso(2860),
      updatedAt: iso(1500),
      reviews: { nodes: [review(mara, 'APPROVED', 1600)] },
      ...merged(prUrl('billing-api', 101), 1500),
    }),
    'acme/billing-api#102': pr({
      state: 'OPEN',
      title: 'Ledger: write path through the new table',
      baseRefName: 'main',
      headRefName: 'ledger-2',
      createdAt: iso(2850),
      updatedAt: iso(300),
      reviewDecision: 'APPROVED',
      ...ci('SUCCESS'),
      ...merge('CLEAN'),
      ...layer(1),
      threads: [done('mara'), done('mara'), done('mara')],
      pushes: { nodes: [push(me, 2851), push(me, 900)] },
      reviews: { nodes: [review(mara, 'COMMENTED', 1200), review(mara, 'APPROVED', 300)] },
      comments: { nodes: [{ author: me, createdAt: iso(800) }] },
    }),
    'acme/billing-api#103': pr({
      state: 'OPEN',
      title: 'Ledger: backfill job',
      baseRefName: 'ledger-2',
      headRefName: 'ledger-3',
      createdAt: iso(2840),
      updatedAt: iso(40),
      reviewDecision: 'CHANGES_REQUESTED',
      ...ci('SUCCESS'),
      ...merge('BLOCKED'),
      ...layer(2),
      threads: [thread('mara'), thread('mara'), thread('mara', 'me'), done('mara'), done('mara')],
      pushes: { nodes: [push(me, 2841), push(me, 70)] },
      reviews: { nodes: [review(mara, 'CHANGES_REQUESTED', 120), review(mara, 'COMMENTED', 40)] },
    }),
    'acme/billing-api#104': pr({
      state: 'OPEN',
      title: 'Ledger: read path behind a flag',
      baseRefName: 'ledger-3',
      headRefName: 'ledger-4',
      createdAt: iso(2390),
      updatedAt: iso(2000),
      reviewDecision: 'REVIEW_REQUIRED',
      ...ci('FAILURE'),
      ...merge('BLOCKED'),
      ...layer(3),
      reviewRequests: { nodes: [{ requestedReviewer: { login: 'priya' } }] },
      asks: { nodes: [{ createdAt: iso(2389), requestedReviewer: { __typename: 'User', login: 'priya' } }] },
      pushes: { nodes: [push(me, 2391)] },
    }),
    'acme/billing-api#105': pr({
      state: 'OPEN',
      isDraft: true,
      title: 'Ledger: drop the old table',
      baseRefName: 'ledger-4',
      headRefName: 'ledger-5',
      createdAt: iso(2380),
      updatedAt: iso(2370),
      ...ci('PENDING'),
      ...merge('DRAFT'),
      ...layer(4),
      pushes: { nodes: [push(me, 2381)] },
    }),
    'acme/billing-api#108': pr({
      state: 'OPEN',
      title: 'Fix rounding in currency conversion',
      baseRefName: 'main',
      headRefName: 'rounding',
      createdAt: iso(590),
      updatedAt: iso(200),
      reviewDecision: 'APPROVED',
      ...ci('FAILURE'),
      ...merge('UNSTABLE'),
      threads: [done('joel')],
      reviews: { nodes: [review(joel, 'APPROVED', 200)] },
      pushes: { nodes: [push(me, 591)] },
    }),
    'acme/billing-api#109': pr({
      state: 'MERGED',
      title: 'Bump the pg driver',
      baseRefName: 'main',
      headRefName: 'pg-bump',
      createdAt: iso(580),
      updatedAt: iso(400),
      reviews: { nodes: [review(joel, 'APPROVED', 450)] },
      ...merged(prUrl('billing-api', 109), 400),
    }),
    'acme/billing-web#55': pr({
      state: 'MERGED',
      title: 'Show ledger entries on invoices',
      baseRefName: 'main',
      headRefName: 'entries',
      createdAt: iso(1990),
      updatedAt: iso(1300),
      ...merged(prUrl('billing-web', 55), 1300),
    }),
    'acme/billing-web#56': pr({
      state: 'MERGED',
      title: 'Invoice table pagination',
      baseRefName: 'main',
      headRefName: 'paginate',
      createdAt: iso(1985),
      updatedAt: iso(1250),
      ...merged(prUrl('billing-web', 56), 1250),
    }),
    'acme/billing-web#57': pr({
      state: 'OPEN',
      title: 'Ledger balance widget',
      baseRefName: 'main',
      headRefName: 'balance',
      createdAt: iso(1980),
      updatedAt: iso(25),
      reviewDecision: 'REVIEW_REQUIRED',
      ...ci('SUCCESS'),
      ...merge('BLOCKED'),
      threads: [thread('joel'), thread('joel'), done('joel')],
      pushes: { nodes: [push(me, 1981)] },
      reviews: { nodes: [review(joel, 'COMMENTED', 700)] },
      comments: {
        nodes: [
          { author: me, createdAt: iso(600) },
          { author: joel, createdAt: iso(25) },
        ],
      },
    }),
    'acme/billing-web#58': pr({
      state: 'CLOSED',
      title: 'Hide the legacy balance behind a flag',
      baseRefName: 'main',
      headRefName: 'legacy-flag',
      createdAt: iso(1975),
      updatedAt: iso(1700),
    }),
    'acme/billing-web#60': pr({
      state: 'OPEN',
      title: 'Email the invoice when issued',
      baseRefName: 'main',
      headRefName: 'invoice-email',
      createdAt: iso(250),
      updatedAt: iso(240),
      reviewDecision: 'REVIEW_REQUIRED',
      ...ci('PENDING'),
      ...merge('BLOCKED'),
      pushes: { nodes: [push(me, 251)] },
    }),
    'acme/infra#91': pr({
      state: 'OPEN',
      title: 'Ledger DB: a read replica',
      author: kenji,
      baseRefName: 'main',
      headRefName: 'ledger-replica',
      createdAt: iso(1700),
      updatedAt: iso(150),
      headRefOid: 'B',
      reviewDecision: 'CHANGES_REQUESTED',
      ...ci('SUCCESS'),
      ...merge('BLOCKED'),
      threads: [thread('me', 'me'), done('me')],
      viewerLatestReview: { submittedAt: iso(1490), commit: { oid: 'A' } },
      reviews: { nodes: [review(me, 'CHANGES_REQUESTED', 1490), review(priya, 'APPROVED', 1400)] },
      pushes: { nodes: [push(kenji, 1650), push(kenji, 150)] },
    }),
    'acme/infra#93': pr({
      state: 'MERGED',
      title: 'Ledger DB alarms',
      baseRefName: 'main',
      headRefName: 'alarms',
      createdAt: iso(1480),
      updatedAt: iso(1000),
      ...merged(prUrl('infra', 93), 1000),
    }),
    'acme/sdk#12': pr({
      state: 'OPEN',
      title: 'Ledger client: list entries',
      baseRefName: 'main',
      headRefName: 'ledger-client',
      createdAt: iso(1090),
      updatedAt: iso(500),
      reviewDecision: 'APPROVED',
      ...ci('SUCCESS'),
      ...merge('CLEAN'),
      threads: [done('priya'), done('priya')],
      reviews: { nodes: [review(priya, 'APPROVED', 500)] },
      pushes: { nodes: [push(me, 1091)] },
    }),
    'acme/sdk#13': pr({
      state: 'MERGED',
      title: 'Ledger client: pagination cursor',
      baseRefName: 'main',
      headRefName: 'cursor',
      createdAt: iso(1080),
      updatedAt: iso(800),
      ...merged(prUrl('sdk', 13), 800),
    }),
  };

  /** The PRs as GitHub has them now: `change(prs, kit)` edits them first. */
  const write = change => {
    change?.(prs, { iso, review, push, ci, thread, merge, people: PEOPLE });
    writeFileSync(file, JSON.stringify(prs));
  };

  write();

  return {
    root,
    file,
    ledger,
    emails,
    status,
    write,
    iso,
    meta: {
      server: true,
      ...(fake && { fake: true }),
      fixture: claudeDir,
      env: {
        GH_BIN: fileURLToPath(new URL('./fakes/fakegh.mjs', import.meta.url)),
        FAKEGH_PRS: file,
        FAKEGH_VIEWER: 'me',
        PR_WATCH_MS: '500',
        ...env,
      },
      prefs: { tvSeen: true, ...prefs },
    },
  };
}
