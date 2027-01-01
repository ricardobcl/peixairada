// A link pasted on the list (2026-12-24): ⌘V with the keys in no box sends a PR's link to a new chat in its folder, said
// in the outbox's line with the time it has left; Undo takes it back and nothing began; Send now begins it; pasted again,
// it names the chat that has it. In a box, in a dialog, or no link at all, a paste is what it always was.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { git } from '../pr-desk.mjs';

const root = realpathSync(tmpDir('peix-paste-scene-'));
const widgets = join(root, 'widgets');
const projects = join(root, 'claude', 'projects', 'p');
const PR = 'https://github.com/acme/widgets/pull/12';

mkdirSync(widgets, { recursive: true });
mkdirSync(projects, { recursive: true });
git(widgets, 'init', '-q');
git(widgets, 'remote', 'add', 'origin', 'https://github.com/acme/widgets.git');

const line = (type, content, more) => ({ type, message: { role: type, content, ...more } });

writeFileSync(
  join(projects, '11111111-aaaa-4aaa-8aaa-000000000001.jsonl'),
  `${[
    line('user', 'tidy the retry code'),
    line('assistant', [{ type: 'text', text: 'Tidied.' }], { stop_reason: 'end_turn' }),
  ]
    .map((each, index) =>
      JSON.stringify({
        ...each,
        uuid: `one-${index}`,
        sessionId: '11111111-aaaa-4aaa-8aaa-000000000001',
        cwd: widgets,
        timestamp: new Date(Date.now() - 3_600_000).toISOString(),
      }),
    )
    .join('\n')}\n`,
);

export const meta = { server: true, fake: true, fixture: join(root, 'claude'), env: { PASTE_HOLD_MS: '10000' } };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);

  const paste = (words, at = 'document.body') =>
    run(
      `(el => { const data = new DataTransfer(); data.setData('text/plain', ${JSON.stringify(words)}); return el.dispatchEvent(Object.defineProperty(new ClipboardEvent('paste', { bubbles: true, cancelable: true }), 'clipboardData', { value: data })); })(${at})`,
    );

  await ctx.waitFor(`document.querySelectorAll('#slist > .card').length === 1`, { what: 'the list' });
  assert.equal(await paste('good morning'), true, 'no link: left alone');

  // a thread's, in both forms a workspace's address has
  for (const workspace of ['acme', 'acme.enterprise']) {
    const thread = `https://${workspace}.slack.com/archives/C0RATES01/p1797334385083489`;

    assert.equal(await paste(thread), false, workspace);

    await ctx.waitFor(`document.querySelector('#outbox .outt b')?.textContent.includes('Slack thread')`, {
      what: thread,
    });

    await run(`document.querySelector('#outbox [data-out-act="stop"]').click()`);
    await ctx.waitFor(`document.querySelector('#outbox').hidden`, { what: 'undone' });
  }

  assert.equal(await paste(PR), false, 'taken');
  await ctx.waitFor(`document.querySelector('#outbox .outr')`, { what: 'in the outbox' });
  assert.equal(await text('#outbox .outt b'), 'Review: widgets#12');
  assert.match(await text('#outbox .outt small'), /^in a new chat in widgets, goes in 0:(?:10|0\d)$/);
  await ctx.settle();
  await ctx.shot('line');

  await run(`document.querySelector('#outbox [data-out-act="stop"]').click()`);
  await ctx.waitFor(`document.querySelector('#outbox').hidden`, { what: 'undone' });
  assert.equal((await ctx.server.terminals()).length, 0);

  await paste(PR);
  await ctx.waitFor(`document.querySelector('#outbox .outr')`, { what: 'in the outbox again' });
  await run(`document.querySelector('#outbox [data-out-act="send"]').click()`);

  await ctx.waitFor(
    `document.querySelectorAll('#slist > .card').length === 2 && document.querySelector('#outbox').hidden`,
    {
      what: 'a new chat, the line gone',
      timeout: 20_000,
    },
  );

  await ctx.waitFor(
    `[...document.querySelectorAll('#slist > .card')].some(card => peix.session(card.dataset.id)?.prs?.some(pr => pr.home))`,
    {
      what: 'the PR on it',
      timeout: 20_000,
    },
  );

  await paste(PR);

  await ctx.waitFor(`/^to .+, goes in/.test(document.querySelector('#outbox .outt small')?.textContent)`, {
    what: 'the chat that has it',
  });

  await run(`document.querySelector('#outbox [data-out-act="stop"]').click()`);

  // in a box it is the box's
  await ctx.waitFor(`document.querySelector('#outbox').hidden`, { what: 'undone too' });
  await ctx.key('KeyK');
  await ctx.waitFor(`document.querySelector('dialog[open] #pickq')`, { what: 'a box' });
  assert.equal(await paste(PR, `document.querySelector('#pickq')`), true);
  assert.equal((await ctx.server.api('api/loops')).body.outbox.length, 0);
}
