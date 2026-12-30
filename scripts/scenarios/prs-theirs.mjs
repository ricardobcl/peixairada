// Someone else's PR in the PRs place (2026-12-30), on the made-up GitHub of scripts/pr-desk.mjs. What this checks: one whose
// author pushed and answered your review has the answer to give, all that changed since, and a review and an approval at
// its foot, never a fix by Claude.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

const ANSWERED = 'acme/widgets#58';

desk.write(prs => {
  const one = prs[ANSWERED];

  one.look.compare = {
    [one.headRefOid]: {
      status: 'ahead',
      files: [
        { filename: 'src/pages.js', status: 'modified', additions: 1, deletions: 1, patch: '@@ -1 +1 @@\n-old\n+kept' },
      ],
    },
  };

  one.headRefOid = desk.oid('f586');
  one.updatedAt = desk.iso(5);
  one.pushes = { nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: desk.iso(10), actor: one.author }] };
  one.look.talk = [{ id: 4, by: 'joel', at: desk.iso(5), body: 'Done, please look again.' }];
});

export default async function (ctx) {
  const run = js => ctx.evaluate(js);
  const text = selector => run(`document.querySelector('${selector}')?.textContent || ''`);
  const foot = () => run(`[...document.querySelectorAll('#ppfoot button')].map(b => b.textContent).join(' | ')`);
  const { assert } = ctx;

  const open = async (key, ready) => {
    const row = `document.querySelector('.pprow[data-url="${prUrl(key)}"]')`;

    await ctx.waitFor(row, { what: `${key} on the list`, timeout: 20_000 });
    await run(`${row}.click()`);
    await ctx.waitFor(ready, { what: `${key} read` });
    await ctx.settle();
  };

  await ctx.key('KeyY');

  // ---- he answered your review
  await open(
    ANSWERED,
    `document.querySelector('#ppbody [data-f^="answer:"]') && document.querySelector('#ppbody .ppcode')`,
  );

  assert.match(await text('#ppbody .pplead'), /One comment waits on you\.$/);
  assert.match(await text('#ppbody'), /All that changed since your review:/);
  assert.equal(await foot(), 'Review with Claude | Approve widgets#58 | Not now');
  await ctx.shot('answered');
}
