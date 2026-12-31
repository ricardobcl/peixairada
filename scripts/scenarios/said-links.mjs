// The chat's links in its properties (2026-12-31): a long chat whose first replies name an artifact, a film, pages and the
// files of its repo lists each by its type, the last said first, four of a type till its fold is opened, the repo's folded.
// A file pressed opens beside the chat; a row's ⋯ has the rest, and Where it was said goes to that message, hours up and
// past what the page holds, over Claude's terminal too. Named while you look, one comes to the head of its type; said again, it is one row still.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeFixture, replyLines } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto', env: { MAX_ENTRIES: '60' } };

const PLAN = 'https://claude.ai/artifact/14C1mhJxkpfi84wQBVgh6x';

export default async function (ctx) {
  const { assert } = ctx;
  const root = realpathSync(ctx.fixture.dir);
  const cwd = join(root, 'storefront');
  const film = join(root, 'films', 'walkthrough.md');
  const ago = minutes => new Date(Date.now() - minutes * 60_000);

  mkdirSync(join(cwd, 'src'), { recursive: true });
  mkdirSync(join(root, 'films'));
  writeFileSync(film, '# The walkthrough\n\nEleven chapters.\n');
  writeFileSync(join(cwd, 'src', 'refunds.js'), 'export const refunds = [];\n');
  execFileSync('git', ['-C', cwd, 'init', '-q'], { stdio: 'pipe' });

  const said = [
    `The plan is laid: [The road to 1.0](${PLAN}).`,
    `The film's words are in \`${film}\`; the refunds are read in \`src/refunds.js:1\`.`,
    ...['charges', 'refunds', 'payouts', 'disputes', 'events', 'webhooks'].map(
      name => `How ${name} work: https://docs.stripe.com/${name}`,
    ),
    '[The refunds that come twice](https://github.com/acme/widgets/issues/7) is the one to read first.',
    ...Array.from({ length: 90 }, (_, index) => `Step ${index + 1} is done, and the next is under way.`),
  ];

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Release 1.0',
      prompt: 'plan the release',
      reply: 'One moment.',
      at: ago(300),
      lines: id => said.flatMap((text, index) => replyLines({ id, cwd, text, at: ago(290 - index * 2) })),
    },
  ]);

  const [chat] = chats;

  const read = () =>
    ctx.evaluate(`(() => {
      const box = document.querySelector('#gpLinks');
      if (!box) return null;
      const out = [];
      for (const el of box.children) {
        if (el.matches('.gpsec')) out.push([el.querySelector('b').textContent, el.querySelector('i').textContent]);
        else if (el.matches('.gpfold')) out.push(['fold', el.textContent.replace('›', '').trim()]);
        else out.push(el.querySelector('.gpln b').textContent);
      }
      return out;
    })()`);

  const row = name =>
    `[...document.querySelectorAll('#gpLinks .gprow')].find(el => el.querySelector('.gpln b').textContent === ${JSON.stringify(name)})`;

  await ctx.waitFor(`window.peix.session('${chat.id}')`, { what: 'the chat' });
  await ctx.openChat(chat.id);
  await ctx.waitFor(`document.querySelector('#gpLinks')`, { what: 'its links' });
  await ctx.settle();

  assert.deepEqual(await read(), [
    ['Artifacts', '1'],
    'The road to 1.0',
    ['Files', '1'],
    'walkthrough.md',
    ['fold', 'In the repo1'],
    ['GitHub', '1'],
    'The refunds that come twice',
    ['Web', '6'],
    'docs.stripe.com/webhooks',
    'docs.stripe.com/events',
    'docs.stripe.com/disputes',
    'docs.stripe.com/payouts',
    ['fold', '2 more'],
  ]);

  await ctx.shot('links');

  for (const kind of ['web', 'repo']) {
    await ctx.evaluate(`document.querySelector('#gpLinks .gpfold[data-kind="${kind}"]').click()`);
  }

  const open = await read();

  assert.ok(open.includes('docs.stripe.com/charges') && open.includes('refunds.js'), 'unfolded, all of them');
  assert.deepEqual(open.at(-1), ['fold', 'Fewer']);
  await ctx.settle();
  await ctx.shot('unfolded');

  // where it was said: older than the page holds
  const inSight = `[...document.querySelectorAll('#log a[href="${PLAN}"]')].some(el => { const box = el.getBoundingClientRect(), log = document.querySelector('#log').getBoundingClientRect(); return el.checkVisibility() && box.top >= log.top && box.bottom <= log.bottom; })`;

  const whereSaid = async shot => {
    await ctx.evaluate(`${row('The road to 1.0')}.querySelector('.gpdo').click()`);

    await ctx.waitFor(`document.querySelector('#ctxm').textContent.includes('Where it was said')`, {
      what: 'its menu',
    });

    await ctx.settle();

    await ctx.evaluate(
      `[...document.querySelectorAll('#ctxm button, #ctxm [role="menuitem"]')].find(el => el.textContent.includes('Where it was said')).click()`,
    );

    await ctx.waitFor(inSight, { what: `the message that said it, in sight (${shot})` });
    await ctx.settle();
    await ctx.shot(shot);
    await ctx.evaluate(`document.querySelector('.fbox .fx').click()`);
    await ctx.settle();
  };

  assert.equal(await ctx.evaluate(`document.querySelector('#log').textContent.includes('The road to 1.0')`), false);
  await whereSaid('said');

  // a file, beside the chat
  await ctx.evaluate(`${row('walkthrough.md')}.querySelector('.gpitem').click()`);
  await ctx.waitFor(`/Eleven chapters/.test(document.body.innerText)`, { what: 'the file, beside' });
  await ctx.settle();
  await ctx.shot('file');

  // one named now, and one named again
  appendFileSync(
    chat.file,
    `${replyLines({ id: chat.id, cwd, text: `Read [the notes](https://acme.dev/notes), then ${PLAN} again.` })
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  await ctx.waitFor(`${row('the notes')}`, { what: 'the one named now' });
  const now = await read();

  assert.equal(now[now.findIndex(one => one[0] === 'Web') + 1], 'the notes', 'at the head of its type');
  assert.equal(now.filter(one => one === 'The road to 1.0').length, 1, 'said again, by its words still');

  // with its Claude running here, the transcript comes over the terminal for it, and goes with the box
  await ctx.key('KeyC');

  await ctx.waitFor(`document.querySelector('#log').hidden || !document.querySelector('#log').checkVisibility()`, {
    what: 'its terminal',
  });

  await ctx.settle();
  await ctx.evaluate(`document.querySelector('#gpLinks').scrollIntoView()`);
  await whereSaid('over the terminal');
  assert.equal(await ctx.evaluate(`document.querySelector('#log').checkVisibility()`), false, 'the terminal again');
  return { now };
}
