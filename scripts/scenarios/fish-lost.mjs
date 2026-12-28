// What could get lost between a press in the fish's box and its chat (2026-12-28). What this checks: a Yes to a chat that
// went on while the word swam is said not to have gone, on the row it was pressed on or on what the chat asks by now, and
// nothing went; the page loaded again meanwhile, it goes all the same. Pressed by a key, Undo has the keys and then the
// field, never the chat behind, and a key held is one press. A row put off with only told ones left takes those along; the
// last one put off twice opens nothing under the box. A chat whose question you left at its own foot still has its PR's row.
import { appendFileSync, readFileSync } from 'node:fs';
import { makeFixture, prLinkLine, replyLines } from '../fixture.mjs';
import { deskBoard, prUrl } from '../pr-desk.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const desk = deskBoard({
  env: { DESK_MS: '1000', REGISTRY_POLL_MS: '500', PR_WATCH_MS: '1500', PR_TTL_MS: '500' },
});

const ago = minutes => new Date(Date.now() - minutes * 60_000);

export const meta = { ...desk.meta, fixture: 'auto', fake: true, size: [1440, 900] };

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);
  const text = selector => run(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`);
  const names = () => read(`[...document.querySelectorAll('#fishBox .fbwho')].map(one => one.textContent)`);
  const rowOf = chat => `#fishBox .fbrow[data-key="chat:${chat.id}"]`;
  const shut = () => run(`document.querySelector('#fishBox').hidden`);
  const btn = chat => text(`${rowOf(chat)} .fbend > :first-child`);
  const keysOn = () => read(`(at => at.id || at.dataset.fb || at.tagName)(document.activeElement)`);

  const mouse = (type, at) => ctx.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });

  const middle = selector =>
    read(
      `(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
    );

  const press = async (selector, times = 1) => {
    await ctx.sleep(450);
    const at = await middle(selector);

    for (let time = 0; time < times; time++) {
      await mouse('mousePressed', at);
      await mouse('mouseReleased', at);
      await ctx.sleep(120);
    }
  };

  const enter = async (more = {}) => {
    const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };

    await ctx.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r', ...more });
    if (!more.autoRepeat) await ctx.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  };

  const away = () => ctx.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 200 });

  const told = chat =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('"type":"user"')).length - 1;

  const cwd = tmpDir('peix-acme-');

  const goesOn = (chat, words) =>
    appendFileSync(
      chat.file,
      `${replyLines({ id: chat.id, cwd, text: words, at: new Date() })
        .map(line => JSON.stringify(line))
        .join('\n')}\n`,
    );

  const lead = structuredClone(desk.read()['acme/alpha#40']);

  desk.write(prs => {
    for (const key of Object.keys(prs)) if (prs[key].author?.login !== 'me') delete prs[key];
    prs['acme/alpha#300'] = { ...lead, title: 'Stuck 300', updatedAt: ago(100).toISOString() };
  });

  const [front, alpha, bravo, charlie, delta, echo] = makeFixture(
    ctx.fixture.dir,
    ['Front', 'Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'].map((title, at) => ({
      cwd,
      title,
      prompt: title.toLowerCase(),
      reply: title === 'Front' ? 'Done.' : `It is in.\n\nWant me to go on with ${title}?`,
      at: ago(10 + 2 * at),
      ...(title === 'Echo' && {
        lines: id => [prLinkLine({ id, url: prUrl('acme/alpha#300'), at: ago(300) })],
      }),
    })),
  ).chats;

  for (const chat of ctx.fixture.chats) await ctx.server.post(`api/sessions/${chat.id}/done`, { done: true });

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: { prs: true, back: true } }),
  });

  await ctx.waitFor(
    `${JSON.stringify([alpha, bravo, charlie, delta, echo].map(chat => chat.id))}.every(id => peix.session(id)?.foot?.ask) && peix.session('${echo.id}').prs?.[0]?.step && document.querySelector('.fhit')`,
    { what: 'who asks', timeout: 25_000 },
  );

  // ---- its question left at its own foot: what stands of its PR is a row yet
  await ctx.openChat(echo.id);

  const leaves = `[...document.querySelectorAll('#waitline button')].find(one => one.textContent === 'Not now')`;

  await ctx.waitFor(leaves, { what: 'its foot' });
  await run(`${leaves}.click()`);
  await ctx.openChat(front.id);
  await press('.fhit');
  await run(`document.querySelector('#fishBox [data-fb="all"]')?.click()`);
  await ctx.waitFor(`document.querySelector('#fishBox [data-key="pr:${echo.id}"]')`, { what: 'the row of its PR' });
  await ctx.server.post(`api/sessions/${echo.id}/done`, { done: true });
  await ctx.waitFor(`!document.querySelector('#fishBox [data-key="pr:${echo.id}"]')`, { what: 'it away' });
  await away();

  // ---- the chat went on as the word swam: it asks nothing by now, and then another thing
  const goneOn = async (chat, words) => {
    await press(`${rowOf(chat)} .btn`);
    assert.equal(await btn(chat), 'Undo');
    goesOn(chat, words);

    await ctx.waitFor(`document.querySelector('${rowOf(chat)} .fbq.no')`, {
      what: 'why it did not go',
      timeout: 15_000,
    });
  };

  await goneOn(alpha, 'All of it is merged.');
  await ctx.sleep(1200); // the board has its new reply too
  assert.match(await text(`${rowOf(alpha)} .fbq.no`), /^The chat went on since/);
  assert.equal(await btn(alpha), 'Open');
  await ctx.shot('went-on');
  await goneOn(bravo, 'The tests pass.\n\nShall I merge Bravo?');

  await ctx.waitFor(
    `document.querySelector('${rowOf(bravo)} .fbq').textContent === 'Shall I merge Bravo?' && /^Your answer did not go/.test(document.querySelector('${rowOf(bravo)} .fbq.no')?.textContent)`,
    { what: 'said over what it asks now', timeout: 15_000 },
  );

  assert.equal(await btn(bravo), 'Yes');
  await ctx.shot('asks-on');
  assert.deepEqual([alpha, bravo].map(told), [0, 0]);
  await press(`${rowOf(alpha)} .fbnot`);
  await ctx.waitFor(`!document.querySelector('${rowOf(alpha)}')`, { what: 'read, and put away' });

  // ---- by the keys: Undo has them, a held one is one press, and once it is eaten the field has
  await ctx.sleep(450);
  await run(`document.querySelector('${rowOf(charlie)} .btn').focus()`);
  await enter();
  assert.deepEqual([await btn(charlie), await keysOn()], ['Undo', 'undo']);
  await ctx.sleep(450);

  await enter({ autoRepeat: true });
  assert.deepEqual([await btn(charlie), await keysOn()], ['Undo', 'undo'], 'held, it takes nothing back');
  await enter();
  assert.deepEqual([await btn(charlie), await keysOn()], ['Yes', 'say'], 'taken back, the keys on it again');
  await ctx.sleep(450);
  await enter();
  await ctx.waitFor(`document.activeElement.id === 'fishAsk'`, { what: 'the keys in the field', timeout: 5000 });
  await waitFor(() => told(charlie) === 1, { what: 'the yes in Charlie', timeout: 20_000 });

  // ---- the others put off, the one told goes along though the pointer is there; the last put off twice opens nothing
  await away();
  await ctx.waitFor(`document.querySelector('${rowOf(charlie)}') === null`, { what: 'Charlie away', timeout: 10_000 });
  assert.deepEqual((await names()).sort(), ['Bravo', 'Delta']);
  await press(`${rowOf(delta)} .btn`);
  await ctx.waitFor(`document.querySelector('${rowOf(delta)} .fbsent')?.textContent === 'Sent'`, { timeout: 20_000 });
  const at = await run('location.href');

  await press(`${rowOf(bravo)} .fbnot`, 2);
  await ctx.waitFor(`/^That was the last one/.test(document.querySelector('#fishFirst').textContent)`);
  await ctx.waitFor(`document.querySelector('#fishBox').hidden`, { what: 'home', timeout: 10_000 });
  await ctx.sleep(400);
  assert.equal(await run('location.href'), at);

  // ---- the page loaded again as the word swims: it goes
  goesOn(alpha, 'The tests pass.\n\nShall I merge Alpha?');
  await away();
  await press('.fhit');
  await ctx.waitFor(`document.querySelector('${rowOf(alpha)} .btn')?.textContent === 'Yes'`, { timeout: 20_000 });
  await press(`${rowOf(alpha)} .btn`);
  assert.equal(told(alpha), 0);
  await ctx.reload();
  await waitFor(() => told(alpha) === 1, { what: 'the yes in Alpha', timeout: 20_000 });
  assert.equal(await shut(), true);
}
