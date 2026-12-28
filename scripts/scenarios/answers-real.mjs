// A press that answers under its block, over the real Claude Code's terminal (2026-12-28; chat/answers.js): the card
// stands on rows the board's plugin keeps in that very message, where the block ends, as high as it needs. It goes where
// they go: a longer answer, a second question of yours, a scroll, a resize. The same query in an older reply keeps
// nothing. Scrolled away while it is read, the terminal stays where you left it; and in another chat by then you stay
// there, the card there when you are back. As the look turns, by the switch or with macOS, its rows' ground turns too, and
// the card stands still. Where there is no room for one it goes beside. TERM_GPU=1 draws the terminal on the GPU. No Claude Code here, or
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
const other = randomUUID();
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
      reply: 'The provider said no twice.\n\n'.repeat(60),
      at: at(5),
    }),
  ];

  let parent = null;

  for (const line of /** @type {{uuid?: string, parentUuid?: string}[]} */ (lines)) {
    if (!line.uuid) continue;
    line.parentUuid = parent;
    parent = line.uuid;
  }

  const folder = join(lab.cfg, 'projects', lab.proj.replace(/[^a-zA-Z0-9]/g, '-'));
  const another = chatLines({ id: other, cwd: lab.proj, prompt: 'else', reply: 'Another chat.', at: at(2) });

  for (const [chat, said] of /** @type {[string, object[]][]} */ ([
    [id, lines],
    [other, another],
  ])) {
    writeFileSync(join(folder, `${chat}.jsonl`), `${said.map(line => JSON.stringify(line)).join('\n')}\n`);
  }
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
          await new Promise(done => (window.holds ? (window.finish = done) : setTimeout(done, 300)));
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

  // the look turned: what shows at its corners is the look's own ground, and it neither moves nor goes meanwhile
  const look = mode => ctx.evaluate(`document.querySelector('#lookPick [data-look="${mode}"]').click()`);

  const macOS = value =>
    ctx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });

  const corner = `(() => {
    const el = document.querySelector('.laidl .ansc').getBoundingClientRect();
    const screen = document.querySelector('#termBody .xterm-screen').getBoundingClientRect();
    const { rows, cols, buffer } = window.peix.xt(0);
    const row = Math.floor((el.top + 2 - screen.top) / (screen.height / rows));
    const cell = buffer.active.getLine(buffer.active.viewportY + row).getCell(Math.floor((el.left + 2 - screen.left) / (screen.width / cols)));
    return (cell.getBgColor() & 0xf8f8f8).toString(16);
  })()`;

  for (const [ground, name, turn] of /** @type {[string, string, () => Promise<any>][]} */ ([
    ['181010', 'dark', () => look('dark')],
    ['f0f0e8', 'light', () => look('light')],
    ['181010', 'dusk', () => look('auto').then(() => macOS('dark'))],
    ['f0f0e8', 'dawn', () => macOS('light')],
  ])) {
    await ctx.evaluate(`(() => {
      const el = document.querySelector('.laidl .ansc');
      const at = () => [el.style.visibility, el.style.transform, el.style.clipPath, el.offsetHeight].join(' ');
      window.stood = new Set([at()]);
      clearInterval(window.stands);
      window.stands = setInterval(() => window.stood.add(at()), 10);
    })()`);

    await turn();
    await until(`${corner} === '${ground}'`, `the ground of the look, ${name}`);
    await ctx.sleep(300);
    assert.equal(await ctx.evaluate(`window.stood.size`), 1, `${name}: it stood still`);
    if (ground === '181010') await ctx.shot(`2-${name}`);
  }

  await ctx.evaluate(`clearInterval(window.stands)`);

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
    `[...document.querySelectorAll('#ctxm button')].find(row => row.innerText.startsWith('Put it away')).click()`,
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

  // put away from its button's ▾, and by its key, the keys with Claude all along
  await ctx.evaluate(`document.querySelector('.offl .offmore').click()`);
  await until(`document.querySelector('#ctxm').open`, '▾');

  assert.equal(
    await ctx.evaluate(`[...document.querySelectorAll('#ctxm button')].at(-1).innerText.split('\\n')[0]`),
    'Put it away',
  );

  await ctx.shot('7-more');
  await ctx.evaluate(`document.querySelector('#ctxm').close(); document.querySelector('#termBody textarea').focus()`);

  const key = (more = '') =>
    ctx.evaluate(
      `document.querySelector('#termBody textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, metaKey: true, altKey: true, ${more} bubbles: true, cancelable: true }))`,
    );

  await key('shiftKey: true,');
  await until(`!document.querySelector('.ansc')`, 'the one that failed put away');

  await until(
    `(rows => rows.findIndex(row => row.includes('After the list.')) - rows.findLastIndex(row => row.includes('2. Then tell me')) === 2)(${ROWS})`,
    'and its rows',
  );

  assert.equal(await ctx.evaluate(`!!document.activeElement?.closest('#termBody')`), true, 'the keys in the terminal');

  // scrolled away while it is read: what comes back moves nothing
  await ctx.evaluate(`window.fails = false; window.holds = true; window.asked = []`);
  await press();
  await until(`window.asked.length === 1`, 'the read');
  await until(`${lit}.length === 1`, 'its card');

  const wheel = async (turns, deltaY) => {
    for (let turn = 0; turn < turns; turn++) {
      await ctx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...middle, deltaX: 0, deltaY });
      await ctx.sleep(50);
    }

    await ctx.sleep(800);
  };

  await wheel(25, -120);
  assert.equal(await ctx.evaluate(`${lit}.length`), 0, 'the card out of sight');
  const reading = await ctx.evaluate(ROWS);

  await ctx.evaluate(`window.finish()`);
  await ctx.sleep(2500);
  await ctx.shot('8-scrolled-away');
  assert.deepEqual(await ctx.evaluate(ROWS), reading, 'the terminal where it was left');
  await wheel(40, 120);
  await whole(8);

  // off to another chat as it is pressed: you stay there, and the card is there when you are back
  await ctx.evaluate(`window.asked = []; window.at.beside()`);
  await until(`document.querySelectorAll('.offl .offb').length === 1`, 'the button as it was');
  await ctx.sleep(600);

  await ctx.evaluate(
    `document.querySelector('.offl .offgo').click(); document.querySelector('#slist > .card[data-id="${other}"]').click()`,
  );

  await until(`window.asked.length === 1`, 'read all the same');
  await ctx.evaluate(`window.finish()`);
  await ctx.sleep(2500);

  assert.deepEqual(
    await ctx.evaluate(`[window.peix.state().current, window.asked, document.querySelectorAll('.ansc').length]`),
    [other, ['terminal'], 0],
    'in the other chat still',
  );

  await ctx.openChat(id);
  await whole(8);
  await ctx.shot('9-back');

  // its key is its button: run again, and stopped while it reads
  await ctx.evaluate(`window.asked = []`);
  await key();
  await until(`document.querySelector('.offl .offgo')?.innerText.trim() === 'Stop'`, 'Stop');
  await key();
  await until(`!document.querySelector('.ansc')`, 'stopped, and no card');
  await ctx.sleep(400);
  assert.deepEqual(await ctx.evaluate(`window.asked`), ['terminal'], 'and not run again');

  // a low window has no room for one: beside, and no card
  await ctx.evaluate(`window.holds = false; window.asked = []`);
  await screen(1500, 380);
  await ctx.sleep(1500);
  await until(`document.querySelectorAll('.offl .offb').length === 1`, 'its button, in a low window');
  await press();
  await until(`window.asked.length === 1`, 'the press');
  assert.deepEqual(await ctx.evaluate(`[window.asked[0], !!document.querySelector('.ansc')]`), ['beside', false]);

  return { rows: more.bottom - more.top };
}
