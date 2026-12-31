// A yes that can be the last one, and the outbox (2026-12-23): Always beside a loop's question unfolds into a sentence,
// its blanks yours, and gives the yes with the answer at hand; the next of its kind asks nobody and stands over the list
// with the time it has left, going down by the second; pressed, it is read where it is; Stop makes it a question again and
// turns the yes off. In the PRs place what goes without a press is said before Review with Claude is pressed, then the same
// sentence under Claude's review, its row saying when it goes, Send now.
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard({ env: { OUTBOX_MINUTE_MS: '60000', LOOP_SETTLE_MS: '50' }, prefs: { lanesShut: [] } });
const [FIRST, SECOND, THIRD, FOURTH] = ['acme/widgets#72', 'acme/widgets#81', 'acme/bravo#18', 'acme/bravo#25'];

export const meta = { ...desk.meta, fixture: 'auto' };

const plan = (key, comments) => ({
  match: `^Review ${prUrl(key)}`,
  answer: { state: 'post', said: 'Two things held up.' },
  review: {
    commit_id: desk.head(key),
    event: 'REQUEST_CHANGES',
    body: '',
    comments: comments.map((body, index) => ({ path: 'src/pages.js', line: 21 + index, side: 'RIGHT', body })),
  },
});

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);

  // a hand's press, by where the thing is: what lies over it takes it
  const press = async selector => {
    const at = await run(
      `(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await ctx.send('Input.dispatchMouseEvent', {
        type,
        ...at,
        ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }),
      });
    }
  };

  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);
  const saved = async () => (await ctx.server.api('api/loops')).body.outbox;

  const loopOn = async key =>
    (await ctx.server.post('api/loops', { loop: { do: 'goal', goal: 'pr', args: { url: prUrl(key) } } })).body.loop.id;

  const pick = (selector, value) =>
    run(
      `(box => { box.value = ${JSON.stringify(value)}; box.dispatchEvent(new Event('input', { bubbles: true })); })(document.querySelector(${JSON.stringify(selector)}))`,
    );

  desk.plan([
    plan(FIRST, ['A size of `0` gives no page at all.', 'The last page is one short.']),
    plan(SECOND, ['The error is swallowed here.', 'Say which file it was.']),
    plan(THIRD, ['Read twice when two tabs open at once.']),
  ]);

  // ---- Always, beside a loop's question
  const first = await loopOn(FIRST);

  await ctx.waitFor(`document.querySelector('#lpasks .lgar[data-loop="${first}"]')`, {
    what: 'a question',
    timeout: 20_000,
  });

  assert.equal(await run(`document.querySelector('#outbox').hidden`), true, 'no outbox while it holds nothing');
  await press(`#lpasks .lgar`);
  await ctx.waitFor(`document.querySelector('#sit [data-lg="always"]')`, { what: 'Always…' });
  await ctx.settle();
  await ctx.shot('question');
  await click('#sit [data-lg="always"]');
  await ctx.settle();

  assert.equal(
    await run(
      `document.querySelector('#sit .alsent').innerText.replace(/\\s+/g, ' ').includes('without asking, after')`,
    ),
    true,
  );

  assert.equal(
    await run(`document.querySelector('#sit .alsent [data-f="always:what"]').value`),
    'changes',
    'as this one',
  );

  await pick('#sit .alsent [data-f="always:where"]', 'org');
  await ctx.shot('sentence');
  await click('#sit [data-lg="alwaysyes"]');
  await ctx.waitFor(`!document.querySelector('#sit').open`, { what: 'the last, posted' });
  assert.equal(desk.posted().length, 1);

  // ---- the next one asks nobody
  await ctx.evaluate('window.peix.loops()'); // back to the list
  const second = await loopOn(SECOND);

  await ctx.waitFor(`document.querySelector('#outbox .outr')`, { what: 'the outbox', timeout: 20_000 });
  assert.equal(await run(`document.querySelector('#lpasks').hidden`), true, 'and is no question');
  const [out] = await saved();

  assert.equal(out.loop, second);
  await run(`document.querySelector('#rail [data-place]')?.click()`);
  assert.match(await text('#outbox .outt small'), /^2 points, asks for changes, goes in [45]:\d\d$/);
  const was = await text('#outbox .outgo');

  await ctx.waitFor(`document.querySelector('#outbox .outgo').textContent !== ${JSON.stringify(was)}`, {
    what: 'the clock',
  });

  await ctx.settle();
  await ctx.shot('list');

  assert.deepEqual(
    await run(
      `[...document.querySelectorAll('#outbox .outr button')].map(button => { const box = button.getBoundingClientRect(); return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)); })`,
    ),
    [true, true, true],
    'its row, Stop and Send now take the pointer',
  );

  await press('#outbox .outt');
  await ctx.waitFor(`document.querySelector('#lppage .lgi[data-s="out"] .lgps')`, { what: 'read where it is' });
  await ctx.settle();
  await ctx.shot('outbox');

  await click('#lppage [data-out-act="stop"]');
  await ctx.evaluate('window.peix.loops()');

  await ctx.waitFor(`document.querySelector('#outbox').hidden && !document.querySelector('#lpasks').hidden`, {
    what: 'a question again',
  });

  assert.equal(desk.posted().length, 1, 'and nothing of it is on GitHub');

  // ---- in the PRs place, the same sentence, and Send now
  await ctx.server.post('api/always', { what: 'changes', where: 'acme/bravo', hold: 10 });
  await ctx.key('KeyY');
  await ctx.waitFor(`document.querySelectorAll('#pplist .pprow').length > 3`, { what: 'the PRs', timeout: 20_000 });
  const row = key => `#pplist .pprow[data-url="${prUrl(key)}"]`;

  await click(row(THIRD));
  await ctx.waitFor(`document.querySelector('#ppfoot [data-pp="review"]')`, { what: 'Review' });

  // what it promises before the press is what the yes lets go
  const goes = 'You said Always here: a review that asks for changes is posted by itself, after 10 min in the outbox';

  assert.equal(
    await run(`(button => button.dataset.tip ?? button.title)(document.querySelector('#ppfoot [data-pp="review"]'))`),
    `It writes the review here. ${goes}`,
  );

  await click('#pptabs [data-tab="teams"]');
  await ctx.waitFor(`document.querySelector(${JSON.stringify(row(FOURTH))})`, { what: 'the teams’' });
  await click(row(FOURTH));

  await ctx.waitFor(`/writes the review here/.test(document.querySelector('#ppbody')?.textContent)`, {
    what: 'a PR nobody read yet',
  });

  assert.ok((await text('#ppbody')).includes(`Claude reads it and writes the review here. ${goes}.`));
  await ctx.settle();
  await ctx.shot('prs-promise');
  await click('#pptabs [data-tab="yours"]');
  await ctx.waitFor(`document.querySelector(${JSON.stringify(row(THIRD))})`, { what: 'your turn again' });
  await click(row(THIRD));

  await ctx.waitFor(`/since/.test(document.querySelector('#ppbody .pplead')?.textContent)`, {
    what: 'the third again',
  });

  await click('#ppfoot [data-pp="review"]');

  await ctx.waitFor(
    `/^You said Always to ones like this. It goes in (?:10:00|9:\\d\\d).$/.test(document.querySelector('#ppbody .pplead')?.textContent)`,
    {
      what: 'in the outbox',
      timeout: 20_000,
    },
  );

  // the list hears of it by a message of its own, a moment after the PR that is open
  await ctx.waitFor(`/goes in/.test(document.querySelector(${JSON.stringify(`${row(THIRD)} small`)})?.textContent)`, {
    what: 'the row too',
  });

  await ctx.settle();
  await ctx.shot('prs-out');
  await click('#ppfoot [data-out-act="send"]');
  await ctx.waitFor(`document.querySelector('#outbox').hidden`, { what: 'sent' });
  assert.equal(desk.posted().length, 2);
  return { out };
}
