// Claude's hand in a PR (2026-12-22), in the PRs place, on the made-up GitHub of scripts/pr-desk.mjs with a claude that
// answers by a plan. What this checks: Review with Claude starts one and says so on the row, which is counted no longer;
// what it wrote is that PR's next step, there to edit, drop and give a verdict, and nothing is on GitHub before Post; what
// you edited stays through news of the PR; posted as you, its verdict yours; when the author pushes, the PR is back and
// Review is pressed again, the first one's words told apart; one that ends badly says why and can be tried again; a fix of
// your own PR shows its commit and its answers, and goes in one press; a loop's place lists none of it; the notification
// opens the PR; the skill a review runs is picked in Settings › PRs, among those this Mac has.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deskBoard, deskRepo, git, prUrl } from '../pr-desk.mjs';

const { root, cwd, commit, tip } = deskRepo();

git(cwd, 'checkout', '-q', '-b', 'retry-export');
commit({ 'retry.js': 'const LIMIT = 5;\n\nfor (let turn = 0; turn <= LIMIT; turn++) run();\n' }, 'Retry');
git(cwd, 'push', '-q', 'origin', 'retry-export');
git(cwd, 'checkout', '-q', 'main');

const desk = deskBoard({ env: { ORG_DIR: root } });
const THEIRS = 'acme/widgets#72';
const MINE = 'acme/widgets#61';

desk.write(prs => (prs[MINE].headRefOid = tip('retry-export')));

export const meta = desk.meta;

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const { assert } = ctx;
  const row = key => `document.querySelector('.pprow[data-url="${prUrl(key)}"]')`;
  const pick = key => run(`${row(key)}.click()`);
  const click = selector => run(`document.querySelector('${selector}').click()`);
  const main = () => run(`document.querySelector('#ppfoot .btn.main')?.textContent || ''`);

  const until = (text, what) =>
    ctx.waitFor(`document.querySelector('#ppbody .pplead')?.textContent.startsWith(${JSON.stringify(text)})`, {
      what,
      timeout: 20_000,
    });

  const review = (head, more = {}) => ({
    commit_id: head,
    event: 'REQUEST_CHANGES',
    body: '',
    comments: [
      { path: 'src/pages.js', line: 23, side: 'RIGHT', body: 'A size of `0` gives no page at all.' },
      { path: 'test/retry.test.js', line: 9, side: 'RIGHT', body: 'Rename this.' },
    ],
    ...more,
  });

  desk.plan([
    {
      match: '^Review https',
      ms: 1500,
      review: review(desk.head(THEIRS)),
      answer: { state: 'post', said: 'Two things.', dropped: ['The name is fine'] },
    },
  ]);

  await ctx.key('KeyY');

  await ctx.waitFor(
    `document.querySelectorAll('#pplist .pprow').length === 5 && document.querySelector('#ppbody textarea')`,
    { what: 'the list', timeout: 20_000 },
  );

  // ---- pressed: on its row at once, and nobody's turn
  await pick(THEIRS);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="review"]')`, { what: 'Review with Claude' });
  await click('#ppfoot [data-pp="review"]');
  await until('Claude is reviewing it.', 'at work');

  await ctx.waitFor(`${row(THEIRS)}.querySelector('small').textContent === 'widgets#72 · Claude is on it'`, {
    what: 'said on the row',
  });

  assert.equal(await run(`document.querySelector('#pptabs .n').textContent`), '4', 'not yours meanwhile');
  assert.equal(await run(`document.querySelector('#ppfoot').textContent`), 'Stop');

  const spins = () => run(`getComputedStyle(document.querySelector('.ppstep .ppspin')).animationName`);

  const less = value =>
    ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value }] });

  assert.equal(await spins(), 'ppspin');
  await less('reduce');
  assert.equal(await spins(), 'none', 'still, when less motion is asked for');
  await less('');

  // ---- ready: its next step, edited and dropped, still through news of the PR
  await until('Claude found two things worth saying. Nothing is posted on widgets#72 yet.', 'ready');
  assert.equal(await run(`${row(THEIRS)}.querySelector('small').textContent`), 'widgets#72 · Claude read it: 2 points');
  assert.equal(await main(), 'Post and ask for changes');
  await click('#ppbody [data-pp="edit"]');
  await ctx.fill('#ppbody textarea', 'A size of `0` gives no page: refuse it.');
  await run(`document.querySelectorAll('#ppbody [data-pp="drop"]')[1].click()`);
  await click('#ppfoot [data-arg="COMMENT"]');
  assert.equal(await main(), 'Post as a comment');
  desk.write(prs => (prs['acme/alpha#40'].updatedAt = desk.iso(0)));
  await pick('acme/bravo#18');
  await pick(THEIRS);

  assert.equal(
    await run(`document.querySelector('#ppbody textarea').value`),
    'A size of `0` gives no page: refuse it.',
  );

  await ctx.shot('ready');
  assert.deepEqual(desk.posted(), [], 'nothing on GitHub yet');

  // on no list of loops; the notification of it opens the PR
  await ctx.evaluate('window.peix.loops()');
  await ctx.waitFor(`document.querySelector('#main').classList.contains('loops')`, { what: 'Loops' });
  assert.doesNotMatch(await run(`document.querySelector('#lppage').textContent`), /widgets#72|Show a page at a time/);
  const { rows } = (await ctx.server.api('api/prs/desk')).body;
  const { loop, item } = rows.find(one => one.url === prUrl(THEIRS)).claude;

  await run(`window.peixLoop('loop:${loop}::${item}')`);

  await ctx.waitFor(`!document.querySelector('#prs').hidden && ${row(THEIRS)}?.classList.contains('sel')`, {
    what: 'its PR',
  });

  await click('#ppfoot [data-pp="post"]');
  await until('Posted. It’s joel’s turn now, and it comes back when they push or answer.', 'posted');

  assert.deepEqual(
    desk.posted().map(({ path, body }) => [path, body.event, body.comments.map(one => one.body)]),
    [['repos/acme/widgets/pulls/72/reviews', 'COMMENT', ['A size of `0` gives no page: refuse it.']]],
  );

  // ---- its author pushes: back, and Review is pressed again
  desk.write(prs => {
    prs[THEIRS].headRefOid = desk.oid('72b');
    prs[THEIRS].updatedAt = desk.iso(0);
    prs[THEIRS].look.compare = { [desk.posted()[0].body.commit_id]: { status: 'ahead', files: [] } };

    prs[THEIRS].pushes = {
      nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: desk.iso(-1), actor: { login: 'joel' } }],
    };
  });

  desk.plan([{ match: 'What is new: the author pushed', ms: 300, fail: true }]);
  await ctx.sleep(3100);
  await click('#ppfootl [data-again]');

  await ctx.waitFor(`${row(THEIRS)}?.querySelector('small').textContent === 'widgets#72 · changed since your review'`, {
    what: 'back',
    timeout: 20_000,
  });

  await pick(THEIRS);
  await until('joel pushed after your review.', 'what changed since');
  await click('#ppfoot [data-pp="review"]');

  // ---- one that ends badly
  await until('Claude’s review did not finish.', 'it failed');
  assert.equal(await main(), 'Try again');
  await ctx.shot('failed');

  desk.plan([
    {
      match: '',
      ms: 300,
      review: review(desk.oid('72b'), { event: 'APPROVE', comments: [] }),
      answer: { state: 'post', said: 'Both are fixed.' },
    },
  ]);

  await click('#ppfoot [data-arg="again"]');
  await until('Claude read it and found nothing left to say.', 'nothing left to say');
  assert.equal(await main(), 'Approve widgets#72');

  // ---- a fix of your own: its commit, its answers, one press
  desk.plan([
    {
      match: 'number 7001',
      ms: 300,
      sh: `perl -pi -e 's/<= LIMIT/< LIMIT/' retry.js && git add . && git commit -qm 'Try five times, not six'`,
      answer: {
        state: 'fixed',
        said: 'It tries five times now.',
        answers: [
          { to: 7001, body: 'Right: five tries.' },
          { to: 7002, body: 'The message alone.' },
        ],
      },
    },
  ]);

  const before = tip('retry-export');

  await pick(MINE);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="fix"]')`, { what: 'Have Claude fix both' });
  await click('#ppfoot [data-pp="fix"]');
  await until('Claude fixed it and wrote the answers. Nothing is pushed to retry-export or sent yet.', 'fixed');
  await click('#ppbody [data-pp="fixed"]');

  await ctx.waitFor(`document.querySelector('.ppfix .del')?.textContent.includes('turn <= LIMIT')`, {
    what: 'what it changed',
  });

  assert.equal(await main(), 'Push it and send both answers');
  await run(`document.querySelectorAll('#ppbody [data-pp="drop"]')[1].click()`);
  assert.equal(await main(), 'Push it and send the answer');
  assert.equal(tip('retry-export'), before, 'nothing pushed yet');
  await ctx.shot('fixed');
  await click('#ppfoot [data-pp="push"]');
  await until('Pushed, and the answer is sent. Its checks are running.', 'pushed');
  assert.notEqual(tip('retry-export'), before);
  assert.deepEqual([desk.posted().length, desk.posted()[1].body.body], [2, 'Right: five tries.']);

  // ---- which skill reviews: one of this Mac's, none at first
  const skill = join(ctx.server.dir, 'claude', 'skills', 'look-hard');

  mkdirSync(skill, { recursive: true });
  writeFileSync(join(skill, 'SKILL.md'), '---\nname: look-hard\ndescription: Reviews a PR.\n---\nLook hard.\n');
  await ctx.cmd('Comma');
  await click('#settings .stabs [data-tab="prs"]');
  await ctx.waitFor(`document.querySelector('#prReview option[value="look-hard"]')`, { what: 'the skill offered' });
  assert.equal(await run(`document.querySelector('#prReview').value`), '', 'none at first');

  await run(
    `(box => { box.value = 'look-hard'; box.dispatchEvent(new Event('change', { bubbles: true })); })(document.querySelector('#prReview'))`,
  );

  const config = join(ctx.server.dir, 'config.json');

  await ctx.waitFor(`document.querySelector('#prReview').value === 'look-hard'`, { what: 'kept' });

  for (let turn = 0; turn < 50 && !(existsSync(config) && /look-hard/.test(readFileSync(config, 'utf8'))); turn++) {
    await ctx.sleep(50);
  }

  assert.equal(JSON.parse(readFileSync(config, 'utf8')).prs.review, 'look-hard');
}
