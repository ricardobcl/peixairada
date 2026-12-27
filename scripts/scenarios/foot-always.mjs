// Always… at the chat's foot, and the standing yes it gives (2026-12-24, chat/foot.js, loops/outbox.js,
// server/standing.mjs). What this checks: the sentence unfolds in the row and Back folds it; given, this question gets its
// yes and the next one like it stands at the foot and over the list with the time it goes, calling nobody; Stop puts the
// question back and the yes off; its sentence in Loops says it is for chats.
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { replyLines } from '../fixture.mjs';

const prs = join(tmpDir('peix-foot-always-'), 'prs.json');
const hourAgo = new Date(Date.now() - 3_600_000).toISOString().replace(/\.\d{3}Z$/, 'Z');

writeFileSync(
  prs,
  JSON.stringify({
    'acme/repo-a#12': {
      state: 'OPEN',
      title: 'Retry declined refunds',
      author: { login: 'ana', __typename: 'User' },
      createdAt: hourAgo,
      updatedAt: hourAgo,
      headRefOid: 'aaa1',
      headRefName: 'retry',
    },
    'acme/repo-a#13': { state: 'MERGED' },
  }),
);

export const meta = {
  server: true,
  fake: true,
  fixture: 'auto',
  env: {
    OUTBOX_MINUTE_MS: '60000',
    REGISTRY_POLL_MS: '300',
    WAITS_TICK_MS: '200',
    FAKEGH_PRS: prs,
    PR_WATCH_MS: '300',
    PR_TTL_MS: '1',
  },
};

export default async function (ctx) {
  const [chat] = ctx.fixture.chats;
  const { assert } = ctx;

  const says = text =>
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd: chat.cwd, text, at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const row = `document.querySelector('#waitline')`;
  const press = sel => ctx.evaluate(`document.querySelector('${sel}').click()`);

  const shows = (what, test, box = row) =>
    ctx.waitFor(`!${box}.hidden && ${test}.test(${box}.innerText.replace(/\\s+/g, ' '))`, { what, timeout: 8000 });

  await ctx.openChat(chat.id);
  await ctx.key('KeyC');
  await ctx.waitPrompt();

  await ctx.waitFor(`window.peix.session('${chat.id}').prs.some(pr => pr.number === 12 && pr.state === 'open')`, {
    what: 'GitHub’s word on the PR',
  });

  await ctx.evaluate(`new Promise(res => {
    window.__alerts = [];
    const feed = new EventSource('/events?key=' + window.PEIX_KEY);
    feed.addEventListener('alert', event => window.__alerts.push(JSON.parse(event.data)));
    feed.onopen = () => res(true);
  })`);

  says('The review is ready.\n\nWant me to approve repo-a#12?');
  await shows('the question', '/Want me to approve repo-a#12\\? Yes Always… Not now/');
  await press('#waitline [data-foot="always"]');

  await shows(
    'the sentence',
    '/^Say yes for me in chats to .*in .*after .*in the outbox\\. Always, and yes to this one Back$/',
  );

  await ctx.settle();
  await ctx.shot('1-sentence');

  const blanks = await ctx.evaluate(
    `[...${row}.querySelectorAll('select')].map(pick => pick.selectedOptions[0].textContent).join(' · ')`,
  );

  assert.equal(blanks, 'approving · repo-a · 5 min', 'as the question at hand has them');

  const inside = await ctx.evaluate(
    `(() => { const box = ${row}.getBoundingClientRect(); return [...${row}.querySelectorAll('select, button')].every(el => { const at = el.getBoundingClientRect(); return at.left >= box.left && at.right <= box.right + 1 && at.top >= box.top && at.bottom <= box.bottom + 1; }); })()`,
  );

  assert.equal(inside, true, 'every blank and button inside the row');
  await press('#waitline [data-foot="alwaysno"]');
  await shows('folded back', '/Yes Always… Not now$/');

  await press('#waitline [data-foot="always"]');

  await ctx.evaluate(`(() => {
    const pick = document.querySelector('#waitline [data-f="always:hold"]');
    pick.value = '10';
    pick.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);

  await press('#waitline [data-foot="alwaysyes"]');
  await ctx.waitFor(`/You said: yes/.test(window.peix.screen())`, { what: 'this one’s yes' });

  // in the transcript, not only on its screen: the next reply is written after it
  await ctx.waitFor(
    `(one => one.status === 'idle' && one.lastReply.startsWith('You said: yes'))(window.peix.session('${chat.id}'))`,
    { what: 'its answer' },
  );

  await shows('the wait’s own line, back', '/^Waits on ana/');

  says('Another look.\n\nWant me to approve repo-a#12?');

  await shows(
    'the next one, on its way',
    '/^Yes goes in (?:10:00|9:\\d\\d) Want me to approve repo-a#12\\? Stop Send now$/',
  );

  await shows(
    'the outbox’s line',
    '/Yes, repo-a#12 approves, goes in (?:10:00|9:\\d\\d)/',
    `document.querySelector('#outbox')`,
  );

  // its own: the answer to the yes before it may still be on its way, and that one rings
  const its = `window.__alerts.find(one => one.snippet.startsWith('Another look'))`;

  await ctx.waitFor(`!!${its}`, { what: 'its alert' });
  assert.equal(await ctx.evaluate(`${its}.quiet`), true, 'it calls nobody');
  await ctx.settle();
  await ctx.shot('2-goes');

  await press('#waitline [data-out-act="stop"]');
  await shows('yours again', '/^It asks you Want me to approve repo-a#12\\? Yes Always… Not now/');
  await ctx.waitFor(`document.querySelector('#outbox').hidden`, { what: 'an empty outbox' });

  await ctx.evaluate('window.peix.loops()');
  const sentence = `[...document.querySelectorAll('#lppage .lps.off .alsent')].find(el => /in chats/.test(el.innerText))`;

  await ctx.waitFor(sentence, { what: 'its sentence in Loops' });
  await ctx.settle();
  await ctx.shot('3-loops');

  return ctx.evaluate(`${sentence}.innerText.replace(/\\s+/g, ' ')`);
}
