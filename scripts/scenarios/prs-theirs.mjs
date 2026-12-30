// Someone else's PR in the PRs place (2026-12-30), on the made-up GitHub of scripts/pr-desk.mjs. What this checks: one whose
// author pushed and answered your review has the answer to give, all that changed since, and a review and an approval at
// its foot, never a fix by Claude; one you were asked to review and said nothing on counts and holds every word others
// said on it, an objection and another reviewer's among them, and none of them as waiting on you.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard();

export const meta = desk.meta;

const ANSWERED = 'acme/widgets#58';
const ASKED = 'acme/widgets#72';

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

  prs[ASKED].look = {
    ...prs[ASKED].look,
    talk: [
      { id: 601, by: 'joel', at: desk.iso(60), body: 'Do not approve yet: this drops rows.' },
      { id: 602, by: 'ci[bot]', at: desk.iso(59), body: 'Coverage 91%' },
    ],
    words: [{ id: 603, by: 'kenji', at: desk.iso(58), state: 'CHANGES_REQUESTED', body: 'The last page is lost.' }],
    threads: [
      {
        id: 7100,
        path: 'src/pages.js',
        line: 3,
        hunk: '@@ -1 +1 @@\n+x',
        words: [{ by: 'kenji', at: desk.iso(57), body: 'The size can be 0 here.' }],
      },
    ],
  };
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

  // ---- asked of you, and others said a word before you
  await open(
    ASKED,
    `document.querySelector('#pphead h2')?.textContent.startsWith('Show a page') && document.querySelector('#ppbody .pprest')`,
  );

  assert.equal(await text('#ppbody .ppfold'), '›What was said: 4');
  await run(`document.querySelector('#ppbody [data-pp="rest"]').click()`);
  await ctx.settle();

  for (const words of ['Do not approve yet', 'The last page is lost.', 'The size can be 0 here.', 'Coverage 91%']) {
    assert.ok((await text('#ppbody')).includes(words), words);
  }

  assert.equal(await run(`document.querySelectorAll('#ppbody textarea').length`), 0, 'none waits on you');
  await ctx.shot('asked');
}
