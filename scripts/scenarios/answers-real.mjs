// A press that answers under its block, over the real Claude Code's terminal (2026-12-28; chat/answers.js): the card
// stands on rows the board's plugin keeps in that very message, where the block ends, as high as it needs. It goes where
// they go: a longer answer, a second question of yours, a scroll, a resize. The same query in an older reply keeps
// nothing. Where there is no room for one it goes beside. TERM_GPU=1 draws the terminal on the GPU. No Claude Code here, or
// one too old, and it says so and passes.
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { labApi, realLab } from '../../lib/reallab.mjs';
import { chatLines } from '../fixture.mjs';

const QUERY = `select id, state, amount
from ledger.entries
where state = 'pending'
limit 5;`;

const reply = (before, after) => `${before}\n\n\`\`\`sql\n${QUERY}\n\`\`\`\n\n${after}`;

const live = [
  reply('Here it is again, with what is **next**:', '- the first one\n- the second one\n\nThat is all of it.'),
  'Nothing to run this time, only words.',
  `1. Look first:\n   \`\`\`sql\n   ${QUERY.replaceAll('\n', '\n   ')}\n   \`\`\`\n2. Then tell me\n\nAfter the list.`,
];

const lab = realLab({ api: await labApi(live) });
const fit = !!lab.bin && basename(lab.bin).localeCompare('2.1.358', 'en', { numeric: true }) >= 0;
const id = randomUUID();
const at = minutes => new Date(Date.now() - 3_600_000 + minutes * 60_000);

if (fit) {
  const lines = [
    ...chatLines({
      id,
      cwd: lab.proj,
      prompt: 'what is stuck?',
      reply: reply('An older one:', 'As before.'),
      at: at(1),
    }),
    ...chatLines({
      id,
      cwd: lab.proj,
      prompt: 'and why?',
      reply: 'The provider said no twice.\n\n'.repeat(3),
      at: at(5),
    }),
  ];

  let parent = null;

  for (const line of /** @type {{uuid?: string, parentUuid?: string}[]} */ (lines)) {
    if (!line.uuid) continue;
    line.parentUuid = parent;
    parent = line.uuid;
  }

  writeFileSync(
    join(lab.cfg, 'projects', lab.proj.replace(/[^a-zA-Z0-9]/g, '-'), `${id}.jsonl`),
    `${lines.map(line => JSON.stringify(line)).join('\n')}\n`,
  );
}

export const meta = { server: true, env: lab.env };

export default async function (ctx) {
  if (!fit) {
    ctx.log('no Claude Code new enough installed here: nothing checked');
    return { skipped: 'no Claude Code' };
  }

  const { assert } = ctx;

  const screen = (width, height) =>
    ctx.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  await screen(1500, 1100);

  await ctx.server.api('api/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ slack: { open: 'side' } }),
  });

  // an offer that answers with as many rows as asked
  await ctx.evaluate(`(() => {
    window.asked = [];
    window.many = 3;
    window.peix.ext.register('acme', {
      blocks: block => block.kind === 'sql' ? {
        label: 'Run on orders · dev',
        fn: () => window.asked.push('opened'),
        answer: async (box, given, at) => {
          window.asked.push(at.where);
          window.at = at;
          if (at.where === 'beside') return;
          box.innerHTML = '<div style="padding:.5em .9em">reading</div>';
          await new Promise(done => setTimeout(done, 300));
          if (window.fails) throw new Error('the database said no');
          box.innerHTML = '<div style="padding:.5em .9em"><b>orders · dev</b> ' + window.many + ' rows</div>' +
            Array.from({ length: window.many }, (_, row) => '<div style="padding:.3em .9em;border-top:1px solid var(--line)">row ' + row + '</div>').join('');
        },
      } : null,
    });
  })()`);

  await ctx.waitFor(`window.peix?.sessions().some(s => s.id === '${id}')`, { what: 'the lab chat' });
  await ctx.openChat(id);
  await ctx.key('KeyC');
  await ctx.waitPrompt(30_000);
  const until = (test, what) => ctx.waitFor(test, { what, timeout: 15_000 });
  const ROWS = `window.peix.screen(0).map(row => row.replace(/\\u00a0/g, ' '))`;

  const ask = async words => {
    await ctx.evaluate(`document.querySelector('#termBody textarea').focus()`);
    await ctx.type(words);
    await ctx.sleep(300);

    for (const type of ['keyDown', 'keyUp']) {
      await ctx.send('Input.dispatchKeyEvent', {
        ...{ type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
        ...(type === 'keyDown' && { text: '\r' }),
      });
    }
  };

  await until(`window.peix.session('${id}')?.terminal?.inChat`, 'the board’s plugin in its claude');

  await ask('the query again please');
  await until(`${ROWS}.some(row => row.includes('That is all of it.'))`, 'its reply');
  await until(`document.querySelectorAll('.offl .offb').length === 1`, 'the button, on the newest alone');
  await ctx.settle();
  await ctx.shot('1-asked');

  const press = async (what = '.offl .offgo') => {
    const where = () =>
      ctx.evaluate(
        `(box => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }))(document.querySelector('${what}').getBoundingClientRect())`,
      );

    let spot = null;

    // the line that ends a turn comes after its button, and moves it up
    for (let before = null; !spot || spot.y !== before?.y; spot = await where()) {
      before = spot;
      await ctx.sleep(300);
    }

    for (const [type, buttons] of [
      ['mouseMoved', 0],
      ['mousePressed', 1],
      ['mouseReleased', 0],
    ]) {
      await ctx.send('Input.dispatchMouseEvent', {
        ...{ type, x: spot.x, y: spot.y, buttons },
        ...(type === 'mouseMoved' ? { button: 'none' } : { button: 'left', clickCount: 1 }),
      });
    }
  };

  /** The card: where it stands, the row its block's last line is on, and the one the words after it are on. */
  const card = () =>
    ctx.evaluate(`(() => {
      const el = document.querySelector('.laidl .ansc');
      const rows = ${ROWS};
      const screen = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
      const high = screen.height / window.peix.grid(0).rows;
      const box = el?.getBoundingClientRect();
      const under = rows.findLastIndex(row => row.includes('limit 5;'));
      return { shown: el?.style.visibility === 'visible', clip: el?.style.clipPath, count: document.querySelectorAll('.ansc').length,
        words: el?.innerText.replace(/\\s+/g, ' '), above: screen.top + (under + 1) * high, under,
        top: box?.top, bottom: box?.bottom, high, next: screen.top + rows.findLastIndex(row => row.includes('the first one')) * high };
    })()`);

  const whole = many =>
    until(
      `(el => el?.style.visibility === 'visible' && el.style.clipPath === 'inset(-24px)' && el.innerText.includes('${many} rows'))(document.querySelector('.laidl .ansc'))`,
      `the card, whole, with ${many} rows`,
    );

  const stands = async what => {
    const now = await card();

    assert.ok(now.shown, `${what}: in sight`);
    assert.equal(now.count, 1, `${what}: one`);

    assert.ok(
      now.top >= now.above - 1 && now.top <= now.above + 2 * now.high,
      `${what}: right under its block ${JSON.stringify(now)}`,
    );

    assert.ok(now.bottom <= now.next + 1, `${what}: over no word ${JSON.stringify(now)}`);
    return now;
  };

  await press();
  await whole(3);
  await ctx.sleep(400);
  await ctx.shot('2-answered');
  const first = await stands('answered');

  assert.deepEqual(await ctx.evaluate(`window.asked`), ['terminal']);
  assert.equal(await ctx.evaluate(`document.querySelector('.offl .offgo').innerText.trim()`), 'Run again');

  // more rows: it is higher, and what is under it goes down
  await ctx.evaluate(`window.many = 8`);
  await press();
  await whole(8);
  await ctx.sleep(400);
  await ctx.shot('3-again');
  const more = await stands('again');

  assert.ok(more.bottom - more.top > first.bottom - first.top);

  // a second question: it stays with its message
  await ask('and now?');
  await until(`${ROWS}.some(row => row.includes('only words'))`, 'the second reply');
  await ctx.sleep(600);
  await ctx.shot('4-second');
  await stands('after a second question');

  // the wheel: it goes where its rows go
  const middle = await ctx.evaluate(
    `(box => ({ x: box.x + 60, y: box.y + 30 }))(document.querySelector('.laidl .ansc').getBoundingClientRect())`,
  );

  const before = await card();

  for (let turn = 0; turn < 4; turn++) {
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...middle, deltaX: 0, deltaY: -120 });
    await ctx.sleep(80);
  }

  await ctx.sleep(500);
  await ctx.shot('5-scrolled');
  const scrolled = await card();

  assert.ok(scrolled.top > before.top + before.high, 'it went down with its rows');

  for (let turn = 0; turn < 12; turn++) {
    await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...middle, deltaX: 0, deltaY: 120 });
    await ctx.sleep(40);
  }

  // narrower: other columns, and still in its place
  await screen(1050, 1000);
  await ctx.sleep(1500);
  await whole(8);
  await ctx.shot('6-narrow');
  await stands('narrower');
  assert.deepEqual(await ctx.evaluate(`window.asked`), ['terminal', 'terminal'], 'and nothing was run again by itself');

  // put away: its rows go too
  const lit = `[...document.querySelectorAll('.laidl .ansc')].filter(el => el.style.visibility === 'visible')`;

  await ctx.evaluate(`window.at.menu([], document.querySelector('.laidl .ansc'))`);

  await ctx.evaluate(
    `[...document.querySelectorAll('#ctxm button')].find(row => row.innerText === 'Put it away').click()`,
  );

  await until(`!document.querySelector('.ansc')`, 'the card gone');

  await until(
    `(rows => rows.findLastIndex(row => row.includes('the first one')) - rows.findLastIndex(row => row.includes('limit 5;')) === 2)(${ROWS})`,
    'and its rows',
  );

  // one in a list stands after the whole list, which stays one; what went wrong is said in it
  await screen(1500, 1100);
  await ask('and as a list?');
  await until(`${ROWS}.some(row => row.includes('After the list.'))`, 'the third reply');
  await until(`document.querySelectorAll('.offl .offb').length === 1`, 'its button');
  await ctx.evaluate(`window.fails = true`);
  await press();
  await until(`${lit}.some(el => el.innerText.includes('the database said no'))`, 'what went wrong');
  await ctx.sleep(400);
  await ctx.shot('7-list');

  assert.deepEqual(
    await ctx.evaluate(`(rows => {
      const at = rows.findLastIndex(row => row.includes('1. Look first'));
      const screen = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
      const top = (${lit}[0].getBoundingClientRect().top - screen.top) / (screen.height / window.peix.grid(0).rows);
      return [rows.slice(at).findIndex(row => row.includes('2. Then tell me')) + at < top, top < rows.findIndex(row => row.includes('After the list.'))];
    })(${ROWS})`),
    [true, true],
    'after the list, before the words under it',
  );

  // a low window has no room for one: beside, and no card
  await ctx.evaluate(`window.fails = false; window.asked = []; window.at.beside()`);
  await screen(1500, 380);
  await ctx.sleep(1500);
  await until(`document.querySelectorAll('.offl .offb').length === 1`, 'its button, in a low window');
  await press();
  await until(`window.asked.length === 1`, 'the press');
  assert.deepEqual(await ctx.evaluate(`[window.asked[0], !!document.querySelector('.ansc')]`), ['beside', false]);

  return { rows: more.bottom - more.top };
}
