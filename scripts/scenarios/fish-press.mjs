// What a press in the fish's box reaches (2026-12-28), on the made-up GitHub of scripts/pr-desk.mjs. What this checks:
// with the pointer on it, a row that comes waits till it leaves, and is said meanwhile, so that a press goes to the chat
// it was aimed at; the next chat takes the place of one that went, the others where they were; ⏎ on a Yes, twice, is one
// chat told; a word that did not go says why, may be said again once the box was shut, at once where no server answered,
// and with the box shut by then the bar says it. The last one answered, it goes home by itself, unless you are writing. A
// question the chat's own task has it say more under stays, with Open for Yes, and shows what was said.
import { appendFileSync, readFileSync } from 'node:fs';
import { makeFixture, replyLines, taskNoteLine } from '../fixture.mjs';
import { deskBoard } from '../pr-desk.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const desk = deskBoard({ env: { DESK_MS: '1000', FISH_WAITED_MS: '0', FISH_TICK_MS: '300', REGISTRY_POLL_MS: '500' } });
const ago = minutes => new Date(Date.now() - minutes * 60_000);

// GitHub asks no review of you yet, before the server first looks
const reviews = desk.read();

desk.write(prs => {
  for (const key of Object.keys(prs)) if (prs[key].author?.login !== 'me') delete prs[key];
});

export const meta = { ...desk.meta, fixture: 'auto', fake: true, size: [1440, 900] };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const mouse = (type, at) => ctx.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  const away = () => ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 200 });

  const middle = selector =>
    read(
      `(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

  const pressAt = async at => {
    await mouse('mousePressed', at);
    await mouse('mouseReleased', at);
  };

  const enter = async () => {
    for (const type of ['keyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', {
        type,
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 13,
        ...(type === 'keyDown' && { text: '\r' }),
      });
    }
  };

  const titles = () =>
    read(
      `[...document.querySelectorAll('#fishBox .fbrow')].map(row => row.querySelector(row.dataset.id ? '.fbwho' : '.fbq').textContent)`,
    );

  const tops = () =>
    read(`[...document.querySelectorAll('#fishBox .fbrow')].map(row => Math.round(row.getBoundingClientRect().top))`);

  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const yesOf = chat => `#fishBox .fbrow[data-key="chat:${chat.id}"] .btn`;

  const told = chat =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('"type":"user"'))
      .map(line => JSON.parse(line).message.content)
      .map(words => (typeof words === 'string' ? words : words.map(block => block.text).join('')))
      .slice(1);

  const cwd = tmpDir('peix-acme-');

  const chats = makeFixture(
    ctx.fixture.dir,
    ['Front', 'Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'].map((title, at) => ({
      cwd,
      title,
      prompt: title.toLowerCase(),
      reply: `It is in.\n\nWant me to go on with ${title}?`,
      at: ago(1 + 2 * at),
    })),
  ).chats;

  const [front, alpha, bravo, charlie, delta, echo] = chats;

  for (const chat of ctx.fixture.chats) await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: { prs: true, back: true } }),
  });

  await ctx.waitFor(
    `${JSON.stringify(chats.map(chat => chat.id))}.every(id => peix.session(id)?.foot?.ask) && document.querySelector('.fhit')`,
    { what: 'who asks', timeout: 20_000 },
  );

  for (const chat of [charlie, delta, echo]) await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });
  await ctx.openChat(front.id);
  await ctx.waitFor(`peix.session('${charlie.id}').done`, { what: 'three put away' });
  await pressAt(await middle('.fhit'));
  await ctx.settle();
  assert.deepEqual(await titles(), ['Alpha', 'Bravo']);

  // ---- on its way to a Yes: a chat that comes, and the reviews, wait till the pointer has gone
  await ctx.sleep(400);
  const aimed = await middle(yesOf(alpha));
  const stood = await tops();

  await ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...aimed });
  await ctx.server.post(`api/sessions/${charlie.id}/done`, { done: false });
  desk.write(prs => Object.assign(prs, reviews));

  await ctx.waitFor(`document.querySelector('#sbSwim .fishseg')?.textContent.includes('2')`, {
    what: 'the reviews',
    timeout: 20_000,
  });

  await ctx.waitFor(`/1 more came just now/.test(document.querySelector('#fishFirst').textContent)`, { what: 'said' });
  assert.deepEqual([await titles(), await tops()], [['Alpha', 'Bravo'], stood], 'nothing moved');
  await ctx.shot('held');

  // …and the press goes where it was aimed; once the pointer has gone the one that waited takes the place
  await pressAt(aimed);
  await waitFor(() => told(alpha)[0] === 'yes', { what: 'the yes in Alpha', timeout: 20_000 });
  await ctx.waitFor(`document.querySelector('#fishBox .fbsent')?.textContent === 'Sent'`, { what: 'said' });
  assert.deepEqual([await titles(), await tops()], [['Alpha', 'Bravo'], stood], 'nothing moved');
  await away();
  await ctx.waitFor(`!document.querySelector('#fishBox [data-key="chat:${alpha.id}"]')`, { what: 'its row gone' });
  assert.deepEqual([told(bravo), told(charlie)], [[], []]);

  await ctx.waitFor(`document.querySelector('#fishBox [data-key="reviews"]')`, {
    what: 'the reviews, the pointer gone',
  });

  assert.deepEqual(await titles(), ['Charlie', 'Bravo', '2 reviews wait'], 'the next in its place');

  // ---- ⏎ on a Yes, and again at once: one chat
  await ctx.settle();
  await ctx.sleep(400);
  await run(`document.querySelector('${yesOf(charlie)}').focus()`);
  await Promise.all([enter(), enter()]);
  await waitFor(() => told(charlie)[0] === 'yes', { what: 'the yes in Charlie', timeout: 20_000 });
  await ctx.sleep(600);
  assert.deepEqual([told(charlie), told(bravo)], [['yes'], []]);

  // ---- the server away for a moment: why, and the word still there
  const fails = how =>
    run(
      `(real => { window.fetch = (url, more) => { if (!String(url).endsWith('/say')) return real(url, more); window.fetch = real; ${how} }; })(window.fetch)`,
    );

  await fails(`return Promise.reject(new TypeError('Failed to fetch'));`);
  await run(`document.querySelector('${yesOf(bravo)}').click()`);
  await ctx.waitFor(`document.querySelector('#fishBox .fbq.no')`, { what: 'why it did not go' });
  assert.equal(await text(yesOf(bravo)), 'Yes', 'to be pressed again');

  // …a chat that refuses: only Open, till the box is opened again
  const refused = `Promise.resolve(new Response(JSON.stringify({ error: 'not sent: a draft of yours is in it' }), { status: 409, headers: { 'content-type': 'application/json' } }))`;

  await ctx.sleep(400);
  await fails(`return ${refused};`);
  await run(`document.querySelector('${yesOf(bravo)}').click()`);
  await ctx.waitFor(`document.querySelector('${yesOf(bravo)}')?.textContent === 'Open'`, { what: 'the refusal' });
  assert.equal(await text('#fishBox .fbq.no'), 'Not sent: a draft of yours is in it');
  await run(`document.querySelector('.fhit').click()`);
  await run(`document.querySelector('.fhit').click()`);
  assert.equal(await text(yesOf(bravo)), 'Yes', 'the box opened again');

  // …refused with the box shut by then: the bar says it, and the row why
  await ctx.sleep(400);
  await fails(`return new Promise(done => setTimeout(done, 700)).then(() => ${refused});`);
  await run(`document.querySelector('${yesOf(bravo)}').click()`);
  await run(`document.querySelector('.fhit').click()`);

  await ctx.waitFor(`/your word did not go/.test(document.querySelector('#sbSwim').textContent)`, {
    what: 'the bar saying so',
  });

  await run(`document.querySelector('.fhit').click()`);
  assert.equal(await text('#fishBox .fbq.no'), 'Not sent: a draft of yours is in it');
  assert.equal(await run(`/did not go/.test(document.querySelector('#sbSwim').textContent)`), false, 'read');

  // ---- the last of all there was: it says so, and goes home by itself, the keys back where they were
  desk.write(prs => {
    for (const key of Object.keys(prs)) if (prs[key].author?.login !== 'me') delete prs[key];
  });

  await ctx.waitFor(
    `!document.querySelector('#fishBox [data-key="reviews"]') && document.querySelectorAll('#fishBox .fbrow').length === 1`,
    { what: 'Bravo alone', timeout: 20_000 },
  );

  await run(`document.querySelector('.fhit').click()`);
  await run(`document.querySelector('.fhit').focus()`);
  await run(`document.querySelector('.fhit').click()`);
  await ctx.sleep(400);

  await run(
    `new MutationObserver(() => { window.said ||= /^Nothing else waits on you/.test(document.querySelector('#fishFirst').textContent); }).observe(document.querySelector('#fishFirst'), { childList: true, subtree: true, characterData: true })`,
  );

  await run(`document.querySelector('${yesOf(bravo)}').click()`);
  await ctx.waitFor(`document.querySelector('#fishBox').hidden`, { what: 'home after the last one', timeout: 20_000 });
  assert.equal(await run(`!!window.said`), true, 'but the one in front');
  assert.equal(told(bravo).at(-1), 'yes');
  assert.equal(await run(`document.activeElement.className`), 'fhit', 'the keys back');

  // …but it stays while you are about to write
  await ctx.server.post(`api/sessions/${front.id}/done`, { done: true });
  await ctx.server.post(`api/sessions/${delta.id}/done`, { done: false });

  await ctx.waitFor(`!peix.session('${delta.id}').done && peix.session('${front.id}').done`, {
    what: 'one more, and none in front',
  });

  await run(`document.querySelector('.fhit').click()`);
  await ctx.sleep(400);
  await run(`document.querySelector('${yesOf(delta)}').click()`);

  await ctx.waitFor(`/last one/.test(document.querySelector('#fishFirst').textContent)`, {
    what: 'the last',
    timeout: 20_000,
  });

  await ctx.send('Input.insertText', { text: 'And' });
  await ctx.sleep(2500);
  assert.equal(await run(`document.querySelector('#fishBox').hidden`), false, 'you are writing');

  // ---- the server gone: a word on its way says so, and goes when it is back
  await ctx.server.post(`api/sessions/${echo.id}/done`, { done: false });
  await ctx.waitFor(`document.querySelector('${yesOf(echo)}')`, { what: 'one more' });
  await ctx.sleep(400);

  await ctx.server.restart(async () => {
    await ctx.waitFor(`document.querySelector('#rail [data-link="off"]')`, { what: 'the drop seen' });
    assert.doesNotMatch(await text('#fishFirst'), /away/, 'nothing of yours waits for it');
    await run(`document.querySelector('${yesOf(echo)}').click()`);
    await ctx.waitFor(`/server is away/.test(document.querySelector('#fishFirst').textContent)`, { what: 'said' });
  });

  await waitFor(() => told(echo)[0] === 'yes', { what: 'the yes in Echo', timeout: 30_000 });
  assert.doesNotMatch(await text('#fishFirst'), /away/);

  // …and what you were writing is there after a reload, the box shut
  await run(`document.querySelector('.fhit').click()`);
  await ctx.reload();
  await ctx.waitFor(`document.querySelector('.fhit')`, { what: 'the fish' });
  await run(`document.querySelector('.fhit').click()`);
  assert.equal(await run(`document.querySelector('#fishAsk').value`), 'And');

  // ---- a chat's own background task has it say more under its question: still listed, and no yes answers it now
  const [golf] = makeFixture(ctx.fixture.dir, [
    { cwd, title: 'Golf', prompt: 'golf', reply: 'It is in.\n\nShall I merge it?', at: ago(3) },
  ]).chats;

  await ctx.waitFor(`document.querySelector('${yesOf(golf)}')?.textContent === 'Yes'`, {
    what: 'a yes for it',
    timeout: 20_000,
  });

  appendFileSync(
    golf.file,
    `${[
      taskNoteLine({ id: golf.id, cwd, taskId: 'b1', summary: 'The checks completed', status: 'completed' }),
      ...replyLines({ id: golf.id, cwd, text: 'One check failed: `lint`.', at: new Date() }),
    ]
      .map(line => JSON.stringify(line))
      .join('\n')}\n`,
  );

  const row = `#fishBox [data-key="chat:${golf.id}"]`;

  await ctx.waitFor(`document.querySelector('${yesOf(golf)}')?.textContent === 'Open'`, {
    what: 'Open in its place',
    timeout: 20_000,
  });

  assert.equal(await text(`${row} .fbq`), 'Shall I merge it?');
  await ctx.settle();
  await run(`document.querySelector('${row} .fbhead').click()`);
  await ctx.waitFor(`document.querySelector('${row} .fbmore p')`, { what: 'what it said since' });

  assert.deepEqual(await read(`[...document.querySelectorAll('${row} .fbmore p > *')].map(part => part.textContent)`), [
    'It has said more since:',
    'One check failed: lint.',
  ]);

  await ctx.settle();
  await ctx.shot('since');

  return { ok: true };
}
