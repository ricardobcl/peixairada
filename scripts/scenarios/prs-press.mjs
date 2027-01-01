// What you press on a PR (2026-12-22, js/prs/acts.js), on the made-up GitHub of scripts/pr-desk.mjs: each thing is done
// there, once, and what came of it is said there. What this checks: an answer goes under the comment it is for, what you
// were writing outlives news of the PR and another PR in between; an approval names its PR, and one pressed on a PR that
// moved meanwhile sends nothing, shows what came in and nothing else, and goes through at the next press; a failed check's
// last lines, and Run it again; a repo that takes only signed commits has no merge here, and says what to do instead; a
// merge says how and where at a second press, a held ⏎ being no second press, Esc being a no; GitHub's own no is said in
// its words, and nothing is lost; what is done says so, with the way to the next.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

const MINE = 'acme/widgets#61';
const THEIRS = 'acme/widgets#72';

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const { assert } = ctx;
  const pick = key => run(`document.querySelector('.pprow[data-url="${prUrl(key)}"]').click()`);
  const click = selector => run(`document.querySelector('${selector}').click()`);
  const lead = () => run(`document.querySelector('#ppbody .pplead')?.textContent || ''`);
  const foot = () => run(`[...document.querySelectorAll('#ppfoot button')].map(b => b.textContent).join(' | ')`);
  const calls = () => desk.posted().map(call => [call.method, call.path]);

  const said = (text, what) =>
    ctx.waitFor(`document.querySelector('#ppbody .pplead')?.textContent.startsWith('${text}')`, {
      what,
      timeout: 15_000,
    });

  await ctx.key('KeyY');

  await ctx.waitFor(`document.querySelectorAll('#ppbody textarea').length === 2`, {
    what: 'the two comments',
    timeout: 20_000,
  });

  assert.equal(await lead(), 'mara asked for changes. Two comments wait on you.');
  assert.equal(await foot(), 'Have Claude fix both | Not now');

  // ---- an answer: it survives the PR moving and another one opened, and goes under its comment
  await run(`document.querySelector('#ppbody textarea').focus()`);
  await ctx.fill('#ppbody textarea', 'Right, five is what we want.');
  desk.write(prs => (prs[MINE].updatedAt = desk.iso(0)));
  await pick(THEIRS);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="approve"]')`, { what: 'the other one' });
  await pick(MINE);
  await ctx.waitFor(`document.querySelectorAll('#ppbody textarea').length === 2`, { what: 'back' });
  assert.equal(await run(`document.querySelector('#ppbody textarea').value`), 'Right, five is what we want.');

  // ⌥⌘⏎ and ⇧⌘⏎ are the board's keys, and no send of an answer half written
  for (const chord of ['altKey', 'shiftKey']) {
    await run(
      `document.querySelector('#ppbody textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', metaKey: true, ${chord}: true, bubbles: true, cancelable: true }))`,
    );
  }

  await ctx.sleep(400);
  assert.deepEqual(calls(), [], 'neither sent it');
  assert.equal(await run(`document.querySelector('#ppbody textarea').value`), 'Right, five is what we want.');
  await click('#ppbody [data-pp="answer"]');
  await ctx.waitFor(`document.querySelectorAll('#ppbody textarea').length === 1`, { what: 'one left to answer' });
  assert.deepEqual(calls(), [['POST', 'repos/acme/widgets/pulls/61/comments/7001/replies']]);
  assert.equal(desk.posted()[0].body.body, 'Right, five is what we want.');

  // ---- an approval on a PR that moved: nothing sent, what came in shown, the next press goes
  await pick(THEIRS);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="approve"]')`, { what: 'the one joel asked for' });
  assert.equal(await foot(), 'Review with Claude | Approve widgets#72 | Not now');
  const old = desk.head(THEIRS);

  desk.write(prs => {
    prs[THEIRS].headRefOid = desk.oid('beef');

    prs[THEIRS].look.compare = {
      [old]: {
        status: 'ahead',
        files: [
          {
            filename: 'src/pages.js',
            status: 'modified',
            additions: 1,
            deletions: 1,
            patch: '@@ -21 +21 @@\n-size\n+size + 1',
          },
        ],
      },
    };
  });

  await click('#ppfoot [data-pp="approve"]');
  await said('This is what joel changed while you were reading:', 'what came in');

  assert.equal(
    await run(`document.querySelector('.ppwrong').textContent`),
    'joel pushed while you were reading, so nothing was sent.',
  );

  await ctx.waitFor(`document.querySelectorAll('.ppfile .add').length === 1`, { what: 'that alone' });
  assert.equal(desk.posted().length, 1, 'nothing sent');
  await ctx.shot('moved');
  await click('#ppfoot [data-pp="approve"]');
  await said('Approved. joel can merge it.', 'approved');
  const approval = desk.posted().at(-1);

  assert.deepEqual(
    [approval.path, approval.body.event, approval.body.commit_id],
    ['repos/acme/widgets/pulls/72/reviews', 'APPROVE', desk.oid('beef')],
  );

  assert.match(await foot(), /^Next: /);
  await click('#ppfoot [data-pp="next"]');

  assert.equal(
    await run(`document.querySelector('#pphead h2').textContent`),
    'Let the cache expire by itself',
    'the one under it',
  );

  // ---- a failed check
  await pick('acme/alpha#40');

  await ctx.waitFor(`document.querySelector('.pplog')?.textContent.includes('AssertionError: 10.01 == 10.02')`, {
    what: 'its last lines',
  });

  assert.equal(await lead(), 'One check fails: unit tests.');
  await click('#ppfoot [data-pp="rerun"]');
  await said('The failed checks are running again.', 'run again');
  assert.deepEqual(calls().at(-1), ['POST', 'repos/acme/alpha/actions/runs/311/rerun-failed-jobs']);

  // ---- a repo that takes only signed commits: no button, and what to do instead where it would be
  desk.write(prs => {
    prs['acme/alpha#44'].look.signed = 'file';
    prs['acme/alpha#44'].updatedAt = desk.iso(0);
  });

  await pick('acme/alpha#44');

  await ctx.waitFor(`/from your (Mac|computer), signed/.test(document.querySelector('#ppfoot .ppsure')?.textContent)`, {
    what: 'why not',
  });

  assert.equal(await run(`document.querySelector('#ppfoot .btn.main')`), null);

  assert.equal(
    await run(`document.querySelector('#ppbody .pplead').textContent`),
    'priya approved it, and its checks pass.',
  );

  await run(
    `document.querySelector('#pplist').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))`,
  );

  assert.equal(await run(`document.querySelector('#ppfoot [data-pp="merge"]')`), null, 'nor by the keys');
  await ctx.shot('signed');

  desk.write(prs => delete prs['acme/alpha#44'].look.signed);
  await ctx.sleep(3100);
  await click('#ppfootl [data-again]'); // reads the open PR again too

  // ---- a merge: how, then where, at two presses; GitHub's no, then its yes
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="sure"]')`, { what: 'the merge' });
  assert.equal(await run(`document.querySelector('#ppfoot .btn.main').textContent`), 'Rebase and merge');
  const before = desk.posted().length;

  await click('#ppfoot [data-pp="sure"]');
  assert.equal(await run(`document.querySelector('.ppsure').textContent`), 'Rebase and merge acme/alpha#44 into main?');
  assert.equal(await run(`document.activeElement.dataset.pp`), 'merge', 'the keys are on it');
  await click('#ppfoot [data-pp="merge"]');
  await ctx.sleep(150);
  assert.equal(desk.posted().length, before, 'the first press held on is no second one');

  await run(
    `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))`,
  );

  assert.equal(await run(`!!document.querySelector('.ppsure')`), false, 'esc: no');
  assert.equal(await run(`document.querySelector('#prs').hidden`), false, 'and the place stays');

  const refuse = join(desk.root, 'post-fail');

  writeFileSync(refuse, 'At least 1 approving review is required by reviewers with write access. (HTTP 405)');
  await click('#ppfoot [data-pp="sure"]');
  await ctx.sleep(600);
  await click('#ppfoot [data-pp="merge"]');
  await ctx.waitFor(`document.querySelector('.ppwrong')`, { what: 'GitHub’s no' });
  assert.match(await run(`document.querySelector('.ppwrong').textContent`), /At least 1 approving review is required/);
  await ctx.shot('refused');
  rmSync(refuse);
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="sure"]')`, { what: 'to be pressed again' });
  await click('#ppfoot [data-pp="sure"]');
  await ctx.sleep(600);
  await ctx.shot('sure');
  await click('#ppfoot [data-pp="merge"]');
  await said('Merged into main.', 'merged');
  const merge = desk.posted().at(-1);

  assert.deepEqual(
    [merge.method, merge.path, merge.body.merge_method, merge.body.sha],
    ['PUT', 'repos/acme/alpha/pulls/44/merge', 'rebase', desk.head('acme/alpha#44')],
  );

  await ctx.shot('merged');

  // ---- all of it is what you pressed for, and no more
  assert.deepEqual(
    calls().map(([, path]) => path),
    [
      'repos/acme/widgets/pulls/61/comments/7001/replies',
      'repos/acme/widgets/pulls/72/reviews',
      'repos/acme/alpha/actions/runs/311/rerun-failed-jobs',
      'repos/acme/alpha/pulls/44/merge',
    ],
  );
}
