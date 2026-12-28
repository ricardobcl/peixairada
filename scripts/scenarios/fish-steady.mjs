// Rows of the fish's box that move by themselves (2026-12-28): a press aimed at one chat never reaches the one that came
// to stand there. What this checks: a taller question in the place of the answered one pushes up those above it, and with
// every row unfolded those under one that went come up, though the box is as tall as before; none of them takes a press
// for a moment, and each does after it. A row unfolded or folded moves none of those under it. A word that did not go keeps its row, with why, though fewer stand in the box for
// it, and as many as before once it is opened again.
import { readFileSync } from 'node:fs';
import { makeFixture } from '../fixture.mjs';
import { tmpDir, waitFor } from '../../lib/testserver.mjs';

const ago = minutes => new Date(Date.now() - minutes * 60_000);

export const meta = {
  fixture: 'auto',
  fake: true,
  size: [1440, 900],
  realMotion: true,
  env: { REGISTRY_POLL_MS: '500' },
};

export default async function (ctx) {
  const { assert } = ctx;
  const run = js => ctx.evaluate(js);
  const read = js => run(`JSON.stringify(${js})`).then(JSON.parse);

  const titles = () =>
    read(
      `[...document.querySelectorAll('#fishBox .fbrow')].map(row => row.querySelector(row.dataset.id ? '.fbwho' : '.fbq').textContent)`,
    );

  const yesOf = chat => `#fishBox .fbrow[data-key="chat:${chat.id}"] .btn`;
  const press = chat => run(`document.querySelector('${yesOf(chat)}').click()`);

  const told = chat =>
    readFileSync(chat.file, 'utf8')
      .split('\n')
      .filter(line => line.includes('"type":"user"')).length - 1;

  const cwd = tmpDir('peix-acme-');

  const which = ', which is the one where the tables are renamed and the old ones are kept beside them for a week?';

  const make = (names, from, long = []) =>
    makeFixture(
      ctx.fixture.dir,
      names.map((title, at) => ({
        cwd,
        title,
        prompt: title.toLowerCase(),
        reply: `It is in.\n\nWant me to go on with ${title}${title === 'Delta' ? which.replace('?', ', in case we go back to them, and then dropped by the job that runs at night?') : long.includes(title) ? which : '?'}`,
        at: ago(from + 2 * at),
      })),
    ).chats;

  const wait = chats =>
    ctx.waitFor(`${JSON.stringify(chats.map(chat => chat.id))}.every(id => peix.session(id)?.foot?.ask)`, {
      what: 'who asks',
      timeout: 20_000,
    });

  const done = (chats, is = true) =>
    Promise.all(chats.map(chat => ctx.server.post(`api/sessions/${chat.id}/done`, { done: is })));

  // presses, once, whichever other chat's Yes comes to stand where this one's is, as soon as it does
  const trap = chat =>
    run(`(() => {
      const box = document.querySelector('${yesOf(chat)}').getBoundingClientRect();
      const trap = (window.trap = { hit: '', took: false });
      const look = () => {
        const btn = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('[data-fb="say"]');
        const row = btn?.closest('.fbrow');

        if (!row || row.dataset.id === '${chat.id}') return requestAnimationFrame(look);
        btn.click();
        Object.assign(trap, { hit: row.querySelector(row.dataset.id ? '.fbwho' : '.fbq').textContent, took: row.isConnected && row.matches('.said') });
      };

      look();
    })()`);

  const trapped = async () => {
    await ctx.waitFor(`window.trap.hit`, { what: 'another in its place', timeout: 20_000 });
    return read('window.trap');
  };

  const chats = make(['Front', 'Alpha', 'Bravo', 'Charlie', 'Delta'], 1);
  const [front, alpha, bravo, charlie, delta] = chats;

  await done(ctx.fixture.chats);

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ fish: { prs: true, back: true } }),
  });

  await wait(chats);
  await ctx.waitFor(`document.querySelector('.fhit')`, { what: 'the fish' });
  await ctx.openChat(front.id);
  await run(`document.querySelector('.fhit').click()`);
  await ctx.sleep(700);
  assert.deepEqual(await titles(), ['Alpha', 'Bravo', 'Charlie']);

  // ---- a row unfolded, and folded again: those under it stay, frame by frame, and the box's top rides
  for (const way of ['unfolded', 'folded again']) {
    const off = await run(`(async () => {
      const [first, under] = document.querySelectorAll('#fishBox .fbrow');
      const [was, tall] = [under.getBoundingClientRect().top, first.offsetHeight];
      let off = 0;

      first.querySelector('.fbhead').click();

      for (const t0 = performance.now(); performance.now() - t0 < 700;) {
        const now = document.querySelectorAll('#fishBox .fbrow')[1].getBoundingClientRect().top;

        off = Math.max(off, Math.abs(now - was));
        await new Promise(requestAnimationFrame);
      }

      return document.querySelector('#fishBox .fbrow').offsetHeight === tall ? 'nothing unfolded' : off;
    })()`);

    assert.ok(off <= 1.5, `${way}: the row under it ${off} px off`);
  }

  // ---- a taller question in the place of the one answered: Bravo comes to stand where Alpha was
  await trap(alpha);
  await press(charlie);
  assert.deepEqual(await trapped(), { hit: 'Bravo', took: false });
  assert.deepEqual(await titles(), ['Alpha', 'Bravo', 'Delta']);
  await ctx.sleep(600);
  assert.deepEqual([told(alpha), told(bravo), told(charlie)], [0, 0, 1]);

  assert.equal(
    await run(`document.querySelector('#fishBox .fbfoot').hidden`),
    true,
    'its line gone with the one it counted',
  );

  await press(bravo); // still by now
  await waitFor(() => told(bravo) === 1, { what: 'the yes in Bravo', timeout: 20_000 });

  // ---- a word that did not go, in the last row: its row stays with why, and there are as many again after it
  const long = make(['Echo', 'Foxtrot', 'Golf'], 20, ['Echo', 'Foxtrot', 'Golf']);

  await done([alpha, delta]);
  await wait(long);
  await run(`document.querySelector('.fhit').click()`);

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 860,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await run(`document.querySelector('.fhit').click()`);
  await ctx.sleep(700);
  assert.deepEqual(await titles(), ['Echo', 'Foxtrot', 'Golf']);

  const error = 'not sent: a draft of yours is in it, and nothing goes over words you have not sent yet';

  await run(
    `(real => { window.fetch = (url, more) => { if (!String(url).endsWith('/say')) return real(url, more); window.fetch = real; return Promise.resolve(new Response(JSON.stringify({ error: ${JSON.stringify(error)} }), { status: 409, headers: { 'content-type': 'application/json' } })); }; })(window.fetch)`,
  );

  await press(long[2]);
  await ctx.waitFor(`document.querySelector('#fishBox .fbq.no')`, { what: 'why it did not go' });
  await ctx.sleep(400);
  assert.equal((await titles()).at(-1), 'Golf');
  await ctx.shot('refused');
  await run(`document.querySelector('.fhit').click()`);
  await run(`document.querySelector('.fhit').click()`);
  assert.deepEqual(await titles(), ['Echo', 'Foxtrot', 'Golf']);

  // ---- all of them unfolded, the box as tall as it may be: one that went, by your word or by itself
  const names = ['Kilo', 'Lima', 'Mike', 'November', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango'];
  const more = make(names, 40);

  await done(long);
  await wait(more);
  await ctx.sleep(400);
  await run(`document.querySelector('#fishBox [data-fb="all"]').click()`);
  await ctx.sleep(700);

  const [first, second, third] = (await titles()).map(title => more[names.indexOf(title)]);

  await trap(first);
  await press(first);
  assert.equal((await trapped()).took, false, 'the next one, as the first folds');
  await ctx.waitFor(`!document.querySelector('${yesOf(first)}')`, { what: 'the first gone' });
  await ctx.sleep(600);

  await trap(second);
  await done([second]);
  assert.equal((await trapped()).took, false, 'the next one, as the second went by itself');
  await ctx.sleep(600);
  assert.deepEqual([told(first), told(second), told(third)], [1, 0, 0]);

  return { ok: true };
}
