// A PR that moves while you read it, and that the board reads again by itself (2026-12-26), on the made-up GitHub of
// scripts/pr-desk.mjs. What this checks: the page says who pushed and shows what came in, on the Changes too, whose new
// lines are read at once; the first yes after it sends nothing and says why, the next goes for the commit now on the page;
// what its author wrote stays there to read; one you reviewed before shows all that changed since your review, not the
// last push alone; a merge at its second press is taken back by a push, one of yours from another chat too, and by its
// checks running again, and is asked from the start.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

const THEIRS = 'acme/widgets#72';
const AGAIN = 'acme/bravo#18';
const MINE = 'acme/alpha#44';
const person = login => ({ login, __typename: 'User', avatarUrl: null });

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const { assert } = ctx;
  const click = selector => run(`document.querySelector('${selector}').click()`);
  const text = selector => run(`document.querySelector('${selector}')?.textContent || ''`);
  const foot = () => run(`[...document.querySelectorAll('#ppfoot button')].map(b => b.textContent).join(' | ')`);
  const pick = key => run(`document.querySelector('.pprow[data-url="${prUrl(key)}"]').click()`);

  /** Someone pushes; the board reads the open PR again, with nothing of it pressed. */
  const push = (key, by, seed, line) => {
    const old = desk.head(key);

    desk.write(prs => {
      const pr = prs[key];
      const file = 'src/came.js';

      pr.headRefOid = desk.oid(seed);
      pr.updatedAt = desk.iso(0);
      pr.pushes = { nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: desk.iso(0), actor: person(by) }] };
      pr.diff += `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1 +1,2 @@\n one\n+${line}\n`;

      pr.look.compare = {
        ...pr.look.compare,
        [old]: {
          status: 'ahead',
          files: [
            { filename: file, status: 'modified', additions: 1, deletions: 0, patch: `@@ -1 +1,2 @@\n one\n+${line}` },
          ],
        },
      };
    });
  };

  /** The open PR read again, and the read waited for: `what` is on the page. */
  const again = async (js, what) => {
    await ctx.waitFor(`document.querySelector('#ppfootl [data-again]:not(:disabled)')`, { what: 'no read under way' });
    await click('#ppfootl [data-again]');
    await ctx.waitFor(js, { what, timeout: 15_000 });
  };

  const lead = () => text('#ppbody .pplead');
  const wrong = () => text('#ppbody .ppwrong');
  const says = words => `document.querySelector('#ppbody')?.textContent.includes(${JSON.stringify(words)})`;

  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length === 5`, { what: 'the rows', timeout: 20_000 });

  // ---- a review asked of you: read on its Changes, as its author pushes
  await pick(THEIRS);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="approve"]')`, { what: 'the approval' });
  await click('#pphead [data-view="diff"]');
  await ctx.waitFor(`document.querySelectorAll('.ppfile').length === 2`, { what: 'its two files' });
  push(THEIRS, 'joel', 'bad0', 'const cameIn = true;');
  await again(says('const cameIn = true;'), 'the new lines, with no press for them');
  assert.equal(await wrong(), 'joel pushed while you were reading.');
  await ctx.shot('changes');

  await click('#pphead [data-view="about"]');
  assert.equal(await lead(), 'This is what joel changed while you were reading:');
  await ctx.waitFor(`document.querySelectorAll('.ppfile').length === 1`, { what: 'that alone' });
  assert.match(await text('#ppbody'), /The list grew past a thousand rows/, 'what joel wrote of it is there still');
  await ctx.shot('review');

  await click('#ppfoot [data-pp="approve"]');
  assert.equal(await wrong(), 'joel pushed while you were reading, so nothing was sent.');
  await ctx.sleep(400);
  assert.equal(desk.posted().length, 0, 'the first yes after it goes nowhere');
  await click('#ppfoot [data-pp="approve"]');
  await ctx.waitFor(`document.querySelector('#ppbody .pplead')?.textContent.startsWith('Approved.')`, { what: 'yes' });

  assert.deepEqual(
    desk.posted().map(call => [call.path, call.body.event, call.body.commit_id]),
    [['repos/acme/widgets/pulls/72/reviews', 'APPROVE', desk.oid('bad0')]],
  );

  // ---- one you reviewed: what is shown stays all there is since that review
  await pick(AGAIN);

  await ctx.waitFor(says('This is all that changed since:'), {
    what: 'the one changed after your yes',
    timeout: 15_000,
  });

  await ctx.waitFor(`document.querySelector('.ppfile')`, { what: 'its changes' });
  push(AGAIN, 'priya', 'cafe', 'const another = 1;');
  await again(says('priya pushed while you were reading.'), 'who pushed');
  assert.match(await lead(), /^priya pushed after you approved, .*This is all that changed since:$/);

  // ---- a merge at its second press, and a push of yours from somewhere else
  const armed = () => run(`!!document.querySelector('#ppfoot [data-pp="merge"]')`);

  await pick(MINE);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="sure"]')`, { what: 'the merge', timeout: 15_000 });
  await click('#ppfoot [data-pp="sure"]');
  assert.equal(await armed(), true);
  push(MINE, 'me', 'dead', 'const mineToo = 1;');
  await again(says('This is what a push of yours changed while you were reading:'), 'that it moved');
  assert.equal(await armed(), false, 'the second press is taken back');
  await ctx.waitFor(says('const mineToo = 1;'), { what: 'what came in' });
  await ctx.shot('merge');

  await click('#ppfoot [data-pp="sure"]');
  assert.equal(await wrong(), 'A push of yours came in while you were reading, so nothing was sent.');
  assert.equal(await armed(), false, 'nor does the first press after it ask');
  await click('#ppfoot [data-pp="sure"]');
  assert.equal(await armed(), true);

  // ---- …and its checks, running again
  const checks = state =>
    desk.write(prs => {
      prs[MINE].updatedAt = desk.iso(-1);
      prs[MINE].commits = { nodes: [{ commit: { statusCheckRollup: { state } } }] };
    });

  checks('PENDING');

  await again(
    `document.querySelector('#ppfoot [data-pp="look"], #ppfoot:empty') || !document.querySelector('#ppfoot .btn.main')`,
    'no merge while they run',
  );

  checks('SUCCESS');
  await again(`document.querySelector('#ppfoot [data-pp="sure"]')`, 'the merge, from the start');
  assert.equal(await armed(), false);

  await click('#ppfoot [data-pp="sure"]');
  await ctx.sleep(600);
  await click('#ppfoot [data-pp="merge"]');

  await ctx.waitFor(`document.querySelector('#ppbody .pplead')?.textContent === 'Merged into main.'`, {
    what: 'merged',
  });

  assert.deepEqual([desk.posted().length, desk.posted().at(-1).body.sha], [2, desk.oid('dead')]);
  assert.equal(await foot().then(words => /Merge/.test(words)), false);
}
