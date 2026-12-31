// GitHub not read: the board says so. Its PRs stand as they last were, and Home read `All caught up` over a gh nobody had
// signed in. What this checks: with no login from the start, the status bar and Home say it and what to do, in place of
// all caught up; a press on the bar asks again, and the word goes with the first answer; the login gone later, both say
// since when, the PRs shown as they were; and a chat's own page keeps the bar's.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpDir } from '../../lib/testserver.mjs';
import { prBoard } from '../pr-board.mjs';

const board = prBoard({ fake: true });
const down = join(tmpDir('peix-blind-'), 'down');
const LOGIN = 'To get started with GitHub CLI, please run:  gh auth login';

writeFileSync(down, LOGIN);

export const meta = { ...board.meta, env: { ...board.meta.env, FAKEGH_FAIL: down, PR_TTL_MS: '1' } };

export default async function (ctx) {
  const { assert } = ctx;
  const seg = `document.querySelector('#sbRight .blind')`;
  const home = () => ctx.evaluate(`document.querySelector('#home .hbrief').innerText`);
  const steps = `(window.peix.session('${board.ledger.id}')?.prs || []).filter(pr => pr.step).length`;

  await ctx.waitFor(seg, { what: 'the word on the bar', timeout: 20_000 });
  assert.equal(await ctx.evaluate(`${seg}.textContent`), '!GitHub not read · gh auth login');

  await ctx.waitFor(`/^GitHub not read$/.test(document.querySelector('#home .hhead')?.textContent)`, {
    what: 'Home',
  });

  assert.match(
    await home(),
    /gh is not signed in: run gh auth login in a terminal\. Nothing here says how a PR stands\./,
  );

  await ctx.settle();
  await ctx.shot('1-never');

  rmSync(down);
  await ctx.evaluate(`${seg}.click()`);
  await ctx.waitFor(`!${seg} && ${steps} > 0`, { what: 'asked at the press, and answered', timeout: 20_000 });
  await ctx.waitFor(`!/GitHub/.test(document.querySelector('#home .hbrief').textContent)`, { what: 'off Home too' });

  writeFileSync(down, 'HTTP 401: Bad credentials (https://api.github.com/graphql)');
  const known = await ctx.evaluate(steps);

  await ctx.openChat(board.ledger.id); // opening a chat asks about its PRs
  await ctx.waitFor(seg, { what: 'said again', timeout: 20_000 });
  assert.match(await ctx.evaluate(`${seg}.textContent`), /^!GitHub not read since \d\d:\d\d · gh auth login$/);
  assert.equal(await ctx.evaluate(steps), known, 'what was known stands');
  await ctx.settle();
  await ctx.shot('2-chat');
  await ctx.key('Digit0');
  await ctx.waitFor(`/not read since/.test(document.querySelector('#home .hbrief')?.textContent)`, { what: 'on Home' });
  assert.match(await home(), /The PRs here stand as they were then\./);
  await ctx.settle();
  await ctx.shot('3-since');

  // read a day later: the day is a word within the sentence
  await ctx.evaluate(
    `(Real => { window.Date = class extends Real { constructor(...parts) { super(...(parts.length ? parts : [Real.now() + 864e5])); } static now() { return Real.now() + 864e5; } }; })(Date)`,
  );

  await ctx.evaluate(`${seg}.click()`);

  await ctx.waitFor(`/^!GitHub not read since yesterday \\d\\d:\\d\\d /.test(${seg}?.textContent)`, {
    what: 'since yesterday, in small letters',
  });
}
