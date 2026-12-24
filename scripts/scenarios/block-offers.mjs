// A reply's blocks and what can be done with each (chat/blocks.js), and a plugin's `blocks` (API 12). What this checks:
// each block of the newest reply as Claude wrote it, its language, its kind — by what it says where the fence names
// none — and the words above it; a turn that woke by itself with no block takes nothing away, your next word does once
// it is answered; a plugin's offer, given at once or as a promise, null for what it has no use for, one that throws left
// out; a press handing the plugin the block, its failure said in its words.
import { appendFileSync } from 'node:fs';
import { chatLines, makeFixture, replyLines } from '../fixture.mjs';

const cwd = '/Users/me/proj/orders';

const QUERY = `-- the stuck ones
select id, state
  from ledger.entries
 where state = 'pending'`;

const reply = `On production, the stuck entries are:

\`\`\`sql
${QUERY}
\`\`\`

1. Then look at one:

   \`\`\`
   SELECT * FROM ledger.entries WHERE id = '<id>' LIMIT 1;
   \`\`\`

Restart the worker:

\`\`\`bash
kubectl --context dev get pods \\
  -n orders
npm run migrate -- --dry-run
\`\`\`

It says:

\`\`\`
Select a pod from the list, then wait.
\`\`\`

\`\`\`json
{ "ok": true }
\`\`\`

\`\`\`
git status
\`\`\``;

export const meta = { server: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const at = seconds => new Date(Date.now() - seconds * 1000);

  const { chats } = makeFixture(ctx.fixture.dir, [{ cwd, title: 'Stuck entries', prompt: 'why?', reply, at: at(300) }]);

  const [{ id, file }] = chats;
  const add = lines => appendFileSync(file, `${lines.map(line => JSON.stringify(line)).join('\n')}\n`);

  await ctx.evaluate(`(() => {
    window.pressed = [];
    window.peix.ext.register('acme', {
      blocks: (block, chat) => {
        if (block.kind === 'sql') return Promise.resolve({ label: 'Run orders · dev', tone: 'production', fn: given => window.pressed.push({ chat: chat.id, ...given }) });
        return block.lang === 'json' ? { label: 'Open the form', fn: () => { throw new Error('no such method'); } } : null;
      },
    });
    window.peix.ext.register('broken', { blocks: () => { throw new Error('a hook that throws'); } });
  })()`);

  await ctx.waitFor(`!!document.querySelector('#slist > .card[data-id="${id}"]')`, { what: 'the card' });
  await ctx.openChat(id);
  await ctx.waitFor(`document.querySelectorAll('#log pre').length === 6`, { what: 'its blocks' });

  const blocks = () => ctx.evaluate(`window.peix.offers()`);
  const said = await blocks();

  out.kinds = said.map(block => [block.kind, block.lang]);

  ctx.assert.deepEqual(out.kinds, [
    ['sql', 'sql'],
    ['sql', ''],
    ['shell', 'bash'],
    ['other', ''],
    ['other', 'json'],
    ['shell', ''],
  ]);

  ctx.assert.equal(said[0].text, QUERY, 'as Claude wrote it');
  ctx.assert.equal(said[1].text, "SELECT * FROM ledger.entries WHERE id = '<id>' LIMIT 1;", 'out of its list');
  ctx.assert.equal(said[0].before, 'On production, the stuck entries are:');
  ctx.assert.match(said[2].before, /^On production[\s\S]*Then look at one:[\s\S]*Restart the worker:$/, 'words alone');
  ctx.assert.deepEqual([said[0].from, Date.parse(said[0].at) < Date.now()], ['reply', true]);

  out.offers = said.map(block => block.offers.map(offer => `${offer.label}${offer.tone ? ` (${offer.tone})` : ''}`));
  ctx.assert.deepEqual(out.offers[0], ['Run orders · dev (production)']);
  ctx.assert.deepEqual(out.offers[4], ['Open the form']);

  await ctx.evaluate(`window.peix.offerPress(0)`);
  out.pressed = await ctx.evaluate(`window.pressed`);
  ctx.assert.equal(out.pressed[0].text, QUERY);
  ctx.assert.equal(out.pressed[0].chat, id);
  await ctx.evaluate(`window.peix.offerPress(4)`);

  await ctx.waitFor(`document.querySelector('.note')?.textContent === 'Open the form: no such method'`, {
    what: 'why',
  });

  // a turn that woke by itself: the blocks before it stand
  add(replyLines({ id, cwd, text: 'Still running.', at: at(200) }));
  await ctx.waitFor(`document.querySelectorAll('#log .msg.assistant').length === 2`, { what: 'the turn after' });
  ctx.assert.equal((await blocks()).length, 6);

  // your next word, unanswered: they stand; answered with none: none; with one: that one
  add(chatLines({ id, cwd, prompt: 'and now?', reply: '', at: at(40) }).slice(0, 1)); // a minute before
  await ctx.waitFor(`document.querySelectorAll('#log .msg.user').length === 2`, { what: 'your word' });
  ctx.assert.equal((await blocks()).length, 6);
  add(replyLines({ id, cwd, text: 'All clear.', at: at(30) }));
  await ctx.waitFor(`document.querySelectorAll('#log .msg.assistant').length === 3`, { what: 'its answer' });
  ctx.assert.equal((await blocks()).length, 0);
  add(replyLines({ id, cwd, text: 'One more:\n\n```sh\n! npm test\n```', at: at(10) }));
  await ctx.waitFor(`document.querySelectorAll('#log .msg.assistant').length === 4`, { what: 'the last' });
  out.last = (await blocks()).map(block => [block.kind, block.text]);
  ctx.assert.deepEqual(out.last, [['shell', '! npm test']]);
  return out;
}
