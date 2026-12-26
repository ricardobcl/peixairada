// ⇧⌘F, every chat (2026-12-21). What this checks: the matches are listed in the list's place, a chat a group, the one
// said in last first, a done chat among them; who, when and the project in view narrow them; a click opens the chat at
// that message with its own ⌘F box on the word, and the matches stay; one in a long chat's older part brings that part
// in; esc gives the list back, hidden again if it was. The list's own ⌘F ends in a row for the chats the word was said in, which
// carries it over. Settings' switch off says so where the matches were.
import { chatLines, makeFixture, replyLines, skillLines, takenInLine } from '../fixture.mjs';

export const meta = { server: true, fixture: 'auto', prefs: { lanesShut: null, cards: 'line' } };

const HOUR = 3_600_000;
const ago = hours => new Date(Date.now() - hours * HOUR);

export default async function (ctx) {
  const out = {};
  const cwd = '/Users/test/payments';

  const { chats } = makeFixture(ctx.fixture.dir, [
    {
      cwd,
      title: 'Declined cards',
      prompt: 'Does São Paulo wait for the zebra worker?',
      reply: 'It does: with a **zebra** policy per gizmo.',
      at: ago(2),
      lines: id => [
        ...skillLines({ id, cwd, skill: 'ship', dir: '/x/ship', typed: true, args: 'the narwhal alone', at: ago(1.9) }),
        takenInLine({ id, cwd, text: 'And no other narwhal', at: ago(1.8) }),
        ...replyLines({ id, cwd, text: 'The narwhal, shipped.', at: ago(1.7) }),
      ],
    },
    {
      cwd: '/Users/test/ledger',
      title: 'Ledger rows',
      prompt: 'The zebra once',
      reply: 'Zebra added, and a zebra test, and the gizmo log.',
      at: ago(5),
      lines: id =>
        [1, 2, 3].flatMap(index => replyLines({ id, cwd: '/Users/test/ledger', text: `Zebra ${index}`, at: ago(4) })),
    },
    { cwd, title: 'Old notes', prompt: 'An old zebra', reply: 'Noted.', at: ago(24 * 12) },
    {
      cwd,
      title: 'Long one',
      prompt: 'Start',
      reply: 'Started.',
      at: ago(80),
      lines: id => [
        ...chatLines({ id, cwd, prompt: 'The zebra far up', reply: 'Seen.', at: ago(79) }),
        ...Array.from({ length: 900 }, (_, index) =>
          replyLines({ id, cwd, text: `Line ${index}`, at: new Date(ago(78).getTime() + index * 1000) }),
        ).flat(),
      ],
    },
    { cwd, title: 'Gizmo crossing', prompt: 'Hello', reply: 'Hello.', at: ago(1) },
  ]);

  const names = ['cards', 'ledger', 'old', 'long', 'titled'];
  const nameOf = Object.fromEntries(chats.map((chat, index) => [chat.id, names[index]]));

  const look = () =>
    ctx
      .evaluate(
        `JSON.stringify((() => {
          const list = document.querySelector('#saidl');
          return {
            shown: list.checkVisibility(), list: document.querySelector('#slist').checkVisibility(), title: document.querySelector('#gbar .gbt')?.textContent,
            chats: [...list.querySelectorAll('.evg')].map(el => [el.querySelector('.evh').dataset.chat, el.querySelectorAll('.evhit').length, el.querySelector('.evmore')?.textContent || '', el.classList.contains('done')]),
            said: list.innerText, count: document.querySelector('#everybox .fnum')?.textContent ?? null, now: list.querySelector('.evhit.now')?.innerText || null,
            chips: [...document.querySelectorAll('#everybox .fchips button')].map(el => el.textContent + (el.getAttribute('aria-pressed') === 'true' ? '*' : '')),
            keys: document.activeElement.closest('#everybox') ? 'every' : document.activeElement.closest('.fbox') ? 'find' : '', word: document.querySelector('#everybox input')?.value ?? null,
            chat: document.querySelector('#chat .fbox input')?.value ?? null, at: document.querySelector('#chat .fnum')?.textContent ?? null, current: window.peix.state().current,
            lit: [...(CSS.highlights.get('findnow') || [])].map(at => at.startContainer.parentElement.closest('.msg').innerText.trim()),
          };
        })())`,
      )
      .then(JSON.parse)
      .then(seen => ({
        ...seen,
        chats: seen.chats.map(([id, ...rest]) => [nameOf[id], ...rest]),
        current: nameOf[seen.current] || seen.current,
      }));

  const press = (key, mods = {}) =>
    ctx.evaluate(
      `document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, code: ${JSON.stringify(key.length === 1 ? `Key${key.toUpperCase()}` : key)}, bubbles: true, cancelable: true, ...${JSON.stringify(mods)} }))`,
    );

  const type = word =>
    ctx.evaluate(
      `(el => { el.value = ${JSON.stringify(word)}; el.dispatchEvent(new Event('input', { bubbles: true })); })(document.activeElement)`,
    );

  const seen = async (test, what) => {
    let last;

    for (const end = Date.now() + 12_000; Date.now() < end; await new Promise(resolve => setTimeout(resolve, 60))) {
      last = await look();
      if (test(last)) return last;
    }

    throw new Error(`${what} — ${JSON.stringify(last)}`);
  };

  const chip = words =>
    ctx.evaluate(
      `[...document.querySelectorAll('#everybox .fchips button')].find(el => el.textContent.startsWith(${JSON.stringify(words)})).click()`,
    );

  await ctx.waitFor(`document.querySelectorAll('#slist > .gsep.lane').length > 1`, { what: 'the chats' });
  await ctx.server.post(`api/sessions/${chats[1].id}/done`, { done: true });

  await ctx.settle();

  // the key, and what is found
  await press('f', { metaKey: true, shiftKey: true });
  out.empty = await seen(one => one.shown && one.keys === 'every', 'the place, its box with the keys');
  out.emptyOk = !out.empty.list && out.empty.title === 'Every chat' && /Three letters/.test(out.empty.said);
  await type('zebra');
  out.all = await seen(one => one.chats.length === 4, 'every chat it was said in');

  out.allOk =
    JSON.stringify(out.all.chats) ===
      JSON.stringify([
        ['cards', 2, '', false],
        ['ledger', 3, '2 more', true],
        ['long', 1, '', false],
        ['old', 1, '', false],
      ]) && out.all.count === '9';

  await ctx.shot('all');

  // narrowed
  await chip('You');
  await seen(one => one.count === '4', 'what you said alone');
  await chip('Last week');
  out.narrow = await seen(one => one.count === '3' && one.chats.length === 3, 'of the last week');
  await chip('Everyone');
  await chip('Any time');
  await seen(one => one.count === '9', 'everything again');
  await ctx.evaluate(`document.querySelector('#saidl .evmore').click()`);
  out.moreOk = (await look()).chats[1][1] === 5;

  // a match opened: the chat at that message, the matches staying
  await press('ArrowDown');
  await press('ArrowDown');
  await press('Enter');
  out.open = await seen(one => one.current === 'cards' && one.lit.length === 1, 'the chat at the message');

  out.openOk =
    /São Paulo/.test(out.open.lit[0]) &&
    out.open.shown &&
    out.open.chat === 'zebra' &&
    out.open.at === '2 of 2' &&
    out.open.keys === 'every' &&
    /São Paulo/.test(out.open.now);

  await ctx.settle();
  await ctx.shot('open');

  // what you typed after a skill's name, and while Claude worked: found, and the match opened is the one lit
  await ctx.evaluate(`document.querySelector('#everybox input').focus()`);
  await type('narwhal');
  await seen(one => one.count === '3' && one.chats.length === 1, 'the three narwhals');
  await chip('You');
  await seen(one => one.count === '2', 'your two');

  for (const [index, words] of ['And no other', 'the narwhal alone'].entries()) {
    await ctx.evaluate(`document.querySelectorAll('#saidl .evhit')[${index}].click()`);

    await ctx.waitFor(
      `[...(CSS.highlights.get('findnow') || [])][0]?.startContainer.parentElement.closest('#log > *').innerText.includes(${JSON.stringify(words)})`,
      { what: `“${words}” lit in its chat` },
    );
  }

  await ctx.settle();
  await ctx.shot('yours');
  await chip('Everyone');
  await type('zebra');
  await seen(one => one.count === '9', 'the zebras again');

  // …and one far up a long chat
  await ctx.evaluate(`document.querySelector('#saidl .evhit[data-chat="${chats[3].id}"]').click()`);
  out.far = await seen(one => one.current === 'long' && one.lit.length === 1, 'the message far up');
  out.farOk = out.far.lit[0].includes('The zebra far up');

  // esc: the list again
  await ctx.evaluate(`document.querySelector('#everybox input').focus()`);
  await press('Escape');
  out.back = await seen(one => !one.shown && one.list, 'the list again');
  out.backOk = out.back.keys === 'find' && out.back.title === 'Chats';
  await press('Escape');

  // hidden, it is shown for it and hidden again; the project in view narrows it
  await ctx.evaluate(`document.querySelector('#rail [data-rail="list"]').click()`);
  await seen(one => !one.list, 'the list hidden');
  await press('f', { metaKey: true, shiftKey: true });
  out.kept = await seen(one => one.shown && one.count === '9', 'the last word, looked for again');
  await press('Escape');
  await seen(one => !one.shown && !one.list, 'hidden again');
  await ctx.evaluate(`document.querySelector('#rail [data-rail="list"]').click()`);

  // the list's last row
  await ctx.evaluate(`document.querySelector('#gbar [data-bar="find"]').click()`);
  await seen(one => one.list, 'the list');
  await type('gizmo');

  await ctx.waitFor(`document.querySelector('#slist > .fsaid')?.innerText.includes('Said inside')`, {
    what: 'the row for what was said',
  });

  out.row = await ctx.evaluate(`document.querySelector('#slist > .fsaid').innerText.replace(/\\s+/g, ' ')`);
  await ctx.shot('row');
  await ctx.evaluate(`document.querySelector('#slist > .fsaid').click()`);
  out.carried = await seen(one => one.shown && one.word === 'gizmo' && one.count === '2', 'the word carried over');

  // the switch
  await ctx.evaluate(`document.querySelector('#findIndex').click()`);
  await seen(one => /search of every chat is off/.test(one.said), 'off, said so');
  await ctx.evaluate(`document.querySelector('#saidl [data-settings]').click()`);

  await ctx.waitFor(
    `document.querySelector('#settings').open && document.querySelector('#findRow').checkVisibility()`,
    {
      what: 'its row in Settings',
    },
  );

  out.off = await ctx.evaluate(`document.querySelector('#findSay').textContent`);
  await ctx.shot('settings');
  await ctx.evaluate(`document.querySelector('#findIndex').click()`);
  await seen(one => one.count === '2', 'on again, read again');

  const fails = ['emptyOk', 'allOk', 'moreOk', 'openOk', 'farOk', 'backOk'].filter(key => !out[key]);

  if (fails.length) throw new Error(`${fails.join(', ')} — ${JSON.stringify(out)}`);
  if (!/^Said inside 2 more chats/.test(out.row.trim())) throw new Error(`the row: ${out.row}`);
  return { row: out.row, off: out.off, chips: out.all.chips };
}
