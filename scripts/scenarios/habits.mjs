// What you repeat, offered on Home (2026-12-24): “rebase” typed into chats all week is one line under what wants you; its
// last week played back, a mark a run; a yes makes the loop and says where it is; Never says that it stays. The same week
// in the box that makes a loop, by hand as a sentence of menus, and on the page of a loop that is off.
import { makeFixture, chatLines } from '../fixture.mjs';

export const meta = {
  server: true,
  fixture: 'auto',
  env: { HABITS_MS: '100', LOOPS_TICK_MS: '100' },
  prefs: { lanesShut: [], cards: 'compact' },
};

const DAY = 86_400_000;
const pr = number => `https://github.com/acme/widgets/pull/${number}`;

const when = (days, hour) => {
  const date = new Date(Date.now() - days * DAY);

  date.setHours(hour, 0, 0, 0);
  return new Date(date.getTime() + 60_000);
};

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.innerText.trim() || ''`);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const { cwd } = ctx.fixture.chats[0];

  const typed = [
    [5, 10, 11],
    [4, 11, 12],
    [2, 12, 11],
    [2, 15, 14],
    [1, 9, 13],
  ];

  makeFixture(
    ctx.fixture.dir,
    typed.slice(0, 1).map(([days, hour, number]) => ({
      cwd,
      title: 'Keep the export PRs going',
      prompt: `rebase ${pr(number)}`,
      reply: 'Rebased and pushed.',
      at: when(days, hour),

      lines: id =>
        typed
          .slice(1)
          .flatMap(([ago, at, which]) =>
            chatLines({ id, cwd, prompt: `now rebase ${pr(which)}`, reply: 'Rebased and pushed.', at: when(ago, at) }),
          ),
    })),
  );

  await ctx.key('Digit0');
  await ctx.waitFor(`!!document.querySelector('#home .habit h3')`, { what: 'the offer', timeout: 15_000 });
  assert.equal(await text('#home .habit h3'), 'You typed “rebase” 5 times in the last week, for 4 PRs');
  await ctx.settle();
  await ctx.shot('offer');

  await click('#home [data-hb="week"]');
  await ctx.waitFor(`document.querySelectorAll('#home .wk span[data-s="done"]').length === 5`, { what: 'the week' });
  assert.match(await text('#home .wkw > p'), /^It would have run 5 times: all asked for by hand\./);
  await ctx.settle();
  await ctx.shot('week');

  await click('#home [data-hb="yes"]');
  await ctx.waitFor(`/^On, from now/.test(document.querySelector('#home .habit')?.innerText)`, { what: 'on' });
  await ctx.settle();
  await ctx.shot('on');
  await click('#home [data-hb="open"]');
  await ctx.waitFor(`/My PRs, rebased/.test(document.querySelector('#lppage h2')?.innerText)`, { what: 'its page' });

  // off, its page has the week too
  assert.equal(await run(`!!document.querySelector('#lppage [data-wk]')`), false, 'on: no week to look at first');
  await click('#lppage [data-page-act="onoff"]');
  await ctx.waitFor(`!!document.querySelector('#lppage [data-wk]')`, { what: 'off' });
  await click('#lppage [data-wk]');
  await ctx.waitFor(`document.querySelectorAll('#lppage .wk span[data-s="done"]').length === 5`, { what: 'its week' });
  await ctx.settle();
  await ctx.shot('page');

  // the box that makes one: said, understood, played back before Start it
  await click('#lpNew');
  await ctx.waitFor(`!!document.getElementById('lgSay')`, { what: 'the box' });

  await run(
    `(box => { box.value = ${JSON.stringify(`Review ${pr(11)}`)}; box.dispatchEvent(new Event('input', { bubbles: true })); })(document.getElementById('lgSay'))`,
  );

  await ctx.waitFor(`!!document.querySelector('#lppage [data-wk="box"]')`, { what: 'understood', timeout: 15_000 });
  await click('#lppage [data-wk="box"]');
  await ctx.waitFor(`!!document.querySelector('#lppage .lgweek .wkw')`, { what: 'the week of what it says' });
  await ctx.settle();
  await ctx.shot('box');
}
