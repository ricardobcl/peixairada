// The PRs that want a reply, in Home's sitting (2026-12-28), on the made-up GitHub of scripts/pr-desk.mjs: Home says how
// many after what asks, and its sitting goes on to them, the longest wait first. What this checks: a question comes before
// any PR; a PR has its comments and a box under each; ⏎ goes to the first box, J in it is a letter, ⌘⏎ sends it where it
// belongs; one of two answered stays in front, the last one goes while the next PR is up; one GitHub says no to comes back
// with why and your words; Not now puts it away as the PRs place does; a sitting opened elsewhere ends with the questions.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deskBoard, prUrl } from '../pr-desk.mjs';

const desk = deskBoard({ prefs: { lanesShut: [], cards: 'compact' } });
const [THEIRS, READY] = ['acme/widgets#58', 'acme/widgets#72'];

export const meta = { ...desk.meta, fixture: 'auto' };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.innerText.trim() || ''`);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const until = (test, what) => ctx.waitFor(test, { what, timeout: 20_000 });

  const key = async (name, { mods = 0, says = '' } = {}) => {
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, modifiers: mods, text: says });
    await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, modifiers: mods });
  };

  const head = () => text('#sit h2');
  const from = () => text('#sit .sitw');
  const offer = words => until(`document.querySelector('#home .sitgo')?.innerText === '${words}'`, words);

  // joel answered your review of a PR of theirs
  desk.write(prs => {
    prs[THEIRS].updatedAt = desk.iso(30);
    prs[THEIRS].look.words.push({ id: 932, by: 'joel', at: desk.iso(30), body: 'They stopped in March.' });
  });

  desk.plan([{ match: `^Review ${prUrl(READY)}`, answer: { state: 'done', said: 'Nothing held up.' } }]);

  // ---- Home: the chats have nothing, two PRs do
  await ctx.server.api('api/prs/desk?read=open');
  await ctx.key('Digit0');
  await offer('Answer the 2 PRs that want a reply');
  assert.equal(await text('#home .hhead'), 'Your chats are all caught up');

  // ---- and a review Claude has ready: that first
  assert.equal((await ctx.server.post('api/prs/review', { url: prUrl(READY), head: desk.head(READY) })).status, 200);
  await offer('Answer the one that asks you, then 2 PRs');
  await ctx.settle();
  await ctx.shot('home');
  await click('#home .sitgo');
  await until(`document.querySelector('#sit h2')?.innerText === '1 asks you, then 2 PRs'`, 'the question first');
  await key('j', { says: 'j' });

  // ---- the PR that waited longest: its two comments, a box under each
  await until(`document.querySelectorAll('#sit .ppcard textarea').length === 2`, 'mara’s two comments');
  assert.deepEqual([await head(), await from()], ['2 PRs want a reply', 'widgets#61']);
  assert.equal(await text('#sit .sitq'), 'mara asked for changes.');
  assert.match(await text('#sit .lgbs'), /Have Claude fix both\s+Open it in PRs\s+Not now/);
  await ctx.settle();
  await ctx.shot('pr');
  await key('Enter');
  assert.equal(await run(`document.activeElement === document.querySelector('#sit textarea')`), true, 'in the first');
  await ctx.send('Input.insertText', { text: 'jk, right: ' });
  await key('j', { says: 'j' });
  assert.deepEqual([await from(), await run(`document.activeElement.value`)], ['widgets#61', 'jk, right: j']);
  await key('Enter', { mods: 4 });
  await until(`document.querySelectorAll('#sit .ppcard textarea').length === 1`, 'one left, the PR still in front');

  assert.deepEqual(
    desk.posted().map(call => [call.path, call.body.body]),
    [['repos/acme/widgets/pulls/61/comments/7001/replies', 'jk, right: j']],
  );

  // ---- the last of it goes while the next is up; GitHub's no brings it back, the words kept
  const refuse = join(desk.root, 'post-fail');

  writeFileSync(refuse, 'Not Found (HTTP 404)');
  await key('Enter');
  await ctx.send('Input.insertText', { text: 'Only its name.' });
  await key('Enter', { mods: 4 });
  await until(`document.querySelector('#sit .sitone .lgerr')`, 'back with why');
  assert.equal(await from(), 'widgets#61');
  assert.equal(await run(`document.querySelector('#sit textarea').value`), 'Only its name.');
  rmSync(refuse);
  await click('#sit [data-pp="answer"]');
  await until(`document.querySelector('#sit .sitw')?.innerText === 'widgets#58'`, 'on to the next PR');

  await until(
    `document.querySelector('#sit .sitk [role="status"]')?.innerText.startsWith('widgets#61: “Only')`,
    'said',
  );

  assert.equal(desk.posted().at(-1).path, 'repos/acme/widgets/pulls/61/comments/7002/replies');
  assert.equal(await head(), '1 PR wants a reply');
  assert.match(await text('#sit .ppcard'), /They stopped in March\./);
  assert.doesNotMatch(await text('#sit .lgbs'), /Have Claude fix/, 'not a PR of yours');

  // ---- Not now: put away, as in the place; the question is what is left
  await click('#sit [data-sit="away"]');
  await until(`document.querySelector('#sit h2')?.innerText === '1 asks you'`, 'the question again');

  const away = async () => (await ctx.server.api('api/prs/desk')).body.rows.find(row => row.url === prUrl(THEIRS)).away;

  for (let tries = 0; tries < 50 && !(await away()); tries++) await ctx.sleep(100);
  assert.equal(await away(), true, 'put away');

  // ---- opened elsewhere it ends with the questions
  desk.write(prs => {
    prs[THEIRS].updatedAt = desk.iso(0);
    prs[THEIRS].look.words.push({ id: 933, by: 'joel', at: desk.iso(0), body: 'Shall I merge it?' });
  });

  await run(`document.querySelector('#sit').close()`);
  await ctx.sleep(3100); // a press just after a read is that read's
  await ctx.server.api('api/prs/desk?read=now');
  await offer('Answer the one that asks you, then a PR');
  await click('#home .hitem[data-sit-at]');
  await until(`document.querySelector('#sit h2')?.innerText === '1 asks you'`, 'that one alone');
}
