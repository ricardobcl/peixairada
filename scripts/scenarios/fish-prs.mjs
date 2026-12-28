// The stuck PRs in the fish's box (2026-12-28), on the made-up GitHub of scripts/pr-desk.mjs. What this checks: with more
// chats asking than there are places, one place is the newest stuck PR's, and once its chat is told, the next one's; the
// word on it says what stands, somebody's push and what they wrote there one thing; a chat that has something running, a
// wake-up or keeps going has none. And one told: its chat answered and the PR where it was, it is not offered the same
// again but said so, over a reload too, after the others, till the PR moves. A chat with three stuck is one row and
// three PRs, and one word mends them all; in front of you itself, it is what else waits.
import { spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { makeFixture, prLinkLine, toolLines } from '../fixture.mjs';
import { deskBoard, prUrl } from '../pr-desk.mjs';
import { tmpDir } from '../../lib/testserver.mjs';

const desk = deskBoard({
  env: { DESK_MS: '1000', REGISTRY_POLL_MS: '500', PR_WATCH_MS: '1500', PR_TTL_MS: '500' },
});

const ago = minutes => new Date(Date.now() - minutes * 60_000);

export const meta = { ...desk.meta, fixture: 'auto', fake: true, size: [1440, 900] };

export default async function (ctx) {
  const claude = spawn('sleep', ['120'], { stdio: 'ignore' }); // …of a chat with something running

  try {
    return await check(ctx, claude.pid);
  } finally {
    claude.kill();
  }
}

async function check(ctx, pid) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const click = selector => run(`document.querySelector(${JSON.stringify(selector)}).click()`);

  /** Its rows of chats: whose, what it says, its button. */
  const rows = () =>
    run(
      `JSON.stringify([...document.querySelectorAll('#fishBox .fbrow[data-id]')].map(row => [row.querySelector(row.dataset.id ? '.fbwho' : '.fbq').textContent, row.querySelector('.fbq').textContent, row.querySelector('.btn')?.textContent]))`,
    ).then(JSON.parse);

  const cwd = tmpDir('peix-acme-');
  const asks = (title, minutes) => ({ title, reply: `It is in.\n\nWant me to push ${title}?`, at: ago(minutes) });

  const stuck = (title, key, minutes) => ({
    title,
    reply: 'It is up.',
    at: ago(minutes),
    lines: id => [prLinkLine({ id, url: prUrl(key), at: ago(minutes + 200) })],
  });

  const lead = structuredClone(desk.read()['acme/alpha#40']);
  const by = login => ({ login, __typename: 'User' });

  desk.write(prs => {
    for (const key of Object.keys(prs)) if (prs[key].author?.login !== 'me') delete prs[key];

    for (const [at, number] of [300, 301, 302, 303, 304].entries()) {
      prs[`acme/alpha#${number}`] = {
        ...structuredClone(lead),
        title: `Stuck ${number}`,
        updatedAt: ago(100 + at).toISOString(),
      };
    }
  });

  const [front, alpha, bravo, charlie, newer, older, busy] = makeFixture(
    ctx.fixture.dir,
    [
      { title: 'Front', reply: 'Done.', at: ago(1) },
      asks('Alpha', 30),
      asks('Bravo', 31),
      asks('Charlie', 32),
      stuck('Newer', 'acme/alpha#300', 4000),
      stuck('Older', 'acme/alpha#301', 4001),
      { ...stuck('Busy', 'acme/alpha#40', 25), live: { pid, startedAt: Date.now() - 3_600_000 } },
    ].map(chat => ({ cwd, prompt: chat.title.toLowerCase(), ...chat })),
  ).chats;

  // it waits on the checks by itself
  appendFileSync(
    busy.file,
    toolLines({
      id: busy.id,
      cwd,
      name: 'Bash',
      input: { command: 'gh pr checks 40 --watch', run_in_background: true, description: 'Wait for the checks' },
      result: 'Command running in background with ID: bwatch1. Output is being written to: /tmp/none',
      toolUseResult: { backgroundTaskId: 'bwatch1' },
      at: ago(24),
    })
      .map(line => `${JSON.stringify(line)}\n`)
      .join(''),
  );

  for (const chat of ctx.fixture.chats) await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: { prs: true, back: true } }),
  });

  await ctx.waitFor(
    `${JSON.stringify([newer.id, older.id, busy.id])}.every(id => peix.session(id)?.prs?.[0]?.step) && peix.session('${busy.id}').tasks?.length && document.querySelector('.fhit')`,
    { what: 'the PRs read', timeout: 25_000 },
  );

  await ctx.openChat(front.id);
  await click('.fhit');
  await ctx.settle();

  // ---- one place is the newest stuck PR's, though three chats ask
  assert.deepEqual(
    (await rows()).map(([title, , btn]) => [title, btn]),
    [
      ['Alpha', 'Yes'],
      ['Bravo', 'Yes'],
      ['Stuck 300', 'Fix it'],
    ],
  );

  assert.match(await text('#fishFirst'), /all only need a yes · 2 PRs need you$/);
  await ctx.shot('kept');

  // …told, the next one's
  await ctx.sleep(400);
  await click(`#fishBox [data-key="pr:${newer.id}"] .btn`);

  await ctx.waitFor(`document.querySelector('#fishBox [data-key="pr:${older.id}"]')`, {
    what: 'the next stuck one',
    timeout: 25_000,
  });

  assert.deepEqual(
    (await rows()).map(([title]) => title),
    ['Alpha', 'Bravo', 'Stuck 301'],
  );

  // ---- somebody pushed to it, and another asked for changes: that is what there is to do
  const second = `#fishBox [data-key="pr:${older.id}"]`;
  const { reviews, reviewDecision } = desk.read()['acme/alpha#301'];

  desk.write(prs => {
    Object.assign(prs['acme/alpha#301'], {
      updatedAt: ago(2).toISOString(),
      reviewDecision: 'CHANGES_REQUESTED',
      reviews: { nodes: [{ author: by('ana'), state: 'CHANGES_REQUESTED', submittedAt: ago(3).toISOString() }] },
      pushes: {
        nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: ago(2).toISOString(), actor: by('joel') }],
      },
    });
  });

  await ctx.waitFor(`/ana.* · joel pushed/.test(document.querySelector('${second} .fbq')?.textContent)`, {
    what: 'the changes asked for',
    timeout: 25_000,
  });

  assert.equal(await text(`${second} .btn`), 'Address it');

  // ---- …pushed to it, and wrote there: one thing to look at
  desk.write(prs => {
    Object.assign(prs['acme/alpha#301'], {
      reviews,
      reviewDecision,
      updatedAt: ago(1).toISOString(),
      pushes: {
        nodes: [{ __typename: 'HeadRefForcePushedEvent', createdAt: ago(1).toISOString(), actor: by('joel') }],
      },
      comments: { nodes: [{ author: by('joel'), createdAt: ago(1).toISOString() }] },
    });
  });

  await ctx.waitFor(`document.querySelector('${second} .btn')?.textContent === 'Look at it'`, {
    what: 'the push',
    timeout: 25_000,
  });

  assert.equal(await text(`${second} .fbq`), 'alpha#301: 1 comment from joel · joel pushed');

  assert.equal(
    await run(`document.querySelector('${second} .btn').dataset.words`),
    'Look at what joel pushed to alpha#301, and wrote there',
  );

  // ---- its chat answered and the PR where it was: not offered again, but said, after those not told; a reload keeps it
  const later = async () => {
    await run(`(real => { Date.now = () => real() + 11 * 60_000; })(Date.now)`);
    await click('.fhit');
    await ctx.settle();
  };

  const ready = `peix.session('${newer.id}')?.prs?.[0]?.step && peix.session('${newer.id}').status !== 'working' && peix.session('${older.id}')?.prs?.[0]?.step && document.querySelector('.fhit')`;

  await ctx.waitFor(ready, { what: 'its answer', timeout: 20_000 });
  await ctx.reload();
  await ctx.waitFor(ready, { what: 'the PRs again' });
  await later();

  assert.deepEqual(
    (await rows()).map(([title]) => title),
    ['Alpha', 'Bravo', 'Stuck 301'],
  );

  assert.match(await text('#fishFirst'), / · 1 PR needs you$/, 'one told is not counted');
  await click('#fishBox [data-fb="all"]');

  assert.deepEqual((await rows()).slice(3), [
    ['Charlie', 'Want me to push Charlie?', 'Yes'],
    ['Stuck 300', 'alpha#300: its chat answered you, and nothing moved since', 'Open'],
  ]);

  await click(`#fishBox [data-key="pr:${newer.id}"] .fbhead`);
  assert.equal(await text(`#fishBox [data-key="pr:${newer.id}"] .fbmore`), 'Where it stands: checks failing');
  await ctx.settle();
  await ctx.shot('told');

  // …with nothing else, it is what the box says
  await click('.fhit');

  for (const chat of [alpha, bravo, charlie, older, busy]) {
    await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });
  }

  await ctx.waitFor(
    `[${[alpha, bravo, charlie, older, busy].map(chat => `'${chat.id}'`)}].every(id => peix.session(id).done)`,
    {
      what: 'the others put away',
    },
  );

  await click('.fhit');
  await ctx.settle();
  assert.equal(await text('#fishFirst'), '1 PR still needs youits chat answered, and nothing moved');

  // …till it moves, and is no better for it
  desk.write(prs => {
    prs['acme/alpha#300'].updatedAt = new Date().toISOString();
  });

  await ctx.waitFor(`document.querySelector('#fishBox [data-key="pr:${newer.id}"] .btn')?.textContent === 'Fix it'`, {
    what: 'its word again',
    timeout: 25_000,
  });

  // ---- three stuck in one chat: one row, one word for them all, and nothing left of them after it
  const [many] = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Many',
      prompt: 'many',
      reply: 'They are up.',
      at: ago(12),
      lines: id => [302, 303, 304].map(at => prLinkLine({ id, url: prUrl(`acme/alpha#${at}`), at: ago(300) })),
    },
  ]).chats;

  await ctx.server.post(`api/sessions/${newer.id}/done`, { done: true });

  await ctx.waitFor(
    `peix.session('${newer.id}').done && peix.session('${many.id}')?.prs?.filter(pr => pr.step?.k === 'fix').length === 3`,
    { what: 'its three PRs read', timeout: 25_000 },
  );

  await ctx.waitFor(`document.querySelector('#fishFirst').textContent.startsWith('3 PRs')`, { what: 'the three' });
  assert.equal(await text('#fishFirst'), '3 PRs need youa word to their chat may do');
  assert.equal((await rows()).length, 1);
  assert.match((await rows())[0][1], /^alpha#30[234]: checks failing, and 2 more of its PRs$/);
  assert.equal((await rows())[0][2], 'Fix them');
  await ctx.settle();
  await ctx.shot('three');

  await click('.fhit');
  await ctx.openChat(many.id);
  await click('.fhit');
  await ctx.settle();
  assert.match(await text('#fishFirst'), /^Nothing else waits on you/, 'its own PRs, in front');
  await click('.fhit');
  await ctx.openChat(front.id);
  await run(`(later => { Date.now = () => later() - 11 * 60_000; })(Date.now)`); // its true time again
  await click('.fhit');
  await ctx.sleep(500);
  await click(`#fishBox [data-key="pr:${many.id}"] .btn`);

  await ctx.waitFor(`document.querySelector('#fishBox').hidden`, {
    what: 'it gone home, that being the last one',
    timeout: 25_000,
  });

  assert.match(
    readFileSync(many.file, 'utf8'),
    /The checks fail on alpha#30\d, alpha#30\d and alpha#30\d: see why, and fix them"/,
  );

  return { ok: true };
}
