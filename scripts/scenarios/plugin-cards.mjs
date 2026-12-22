// What plugins say on the cards of the chat list (js/plugin/card.js), by four made-up plugins, one of them written for
// an older API. What this checks: their words share one line, in line with the title, two and then how many more, what is
// wrong first and in its own colour, the open card's too; beside a PR's move, one, the move first; none on a chat put away, done or snoozed, a muted one as any; a press on one that
// opens something opens that alone. A mark in the top row does too, and says itself to a reader. At same height and one line a card is as tall with them as without, whatever has
// its row — a move, the last word, what it is doing, its agents —, and in compact too, where they show beside a move
// alone; no card keeps an empty row under them. A plugin switched off cards in the settings is on none. While ⌘F narrows the list, the words that matched take their place.
import { spawn } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpDir } from '../../lib/testserver.mjs';
import { agentFiles, makeFixture, prLinkLine, toolLines } from '../fixture.mjs';

const MIN = 60_000;
const box = realpathSync(tmpDir('peix-plcard-'));
const work = join(box, 'acme');
const config = join(box, 'config.json');
const prs = join(box, 'prs.json');
const LONG = 'a longer word than any card has room for, of a build that goes on and on';

const FAILED = { text: '1 test failed', wrong: true };
const BROKEN = { text: `1 test failed on ${LONG}`, wrong: true };

/** What each plugin says, by the chat's title; quiet, none says a thing. */
const SAYS = {
  deploy: {
    One: { text: 'on acme-dev', tip: 'where it runs', key: 'dev', href: 'acmedeploy:dev' },
    Three: 'on acme-dev',
    Moved: 'on acme-dev',
    Muted: 'on acme-dev',
    Done: 'on acme-dev',
    Snoozed: 'on acme-dev',
    Agents: 'on acme-dev',
    Working: 'on acme-dev',
    Asking: 'on acme-dev',
  },
  notes: { Three: '2 notes', Moved: '2 notes', Long: LONG },
  tests: { Three: FAILED, Moved: BROKEN, Long: LONG, Broken: BROKEN },
};

/** A plugin of one page script. */
function plugin(name, api, hooks) {
  const dir = join(box, 'plugins', name);

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'plugin.json'), JSON.stringify({ name, api, page: 'page.js' }));
  writeFileSync(join(dir, 'page.js'), `window.peix.ext.register('${name}', { ${hooks} });\n`);
}

for (const [name, says] of Object.entries(SAYS)) {
  plugin(
    name,
    name === 'deploy' ? 3 : 10,
    `under: chat => (window.acmeQuiet ? null : ${JSON.stringify(says)}[chat.title]) || null,
     ${name === 'notes' ? `mark: chat => (window.acmeQuiet || !['One', 'Done', 'Snoozed'].includes(chat.title) ? null : { icon: '<path d="M3 4h10v7H7l-3 2z" onclick="x()"/>', tip: 'Its notes', href: 'acmenotes:one', key: 'note' }),` : ''}
     schemes: [{ scheme: 'acme${name}', open: url => { (window.acmeOpened ||= []).push(url); } }]`,
  );
}

plugin('silent', 10, `bar: () => []`); // on no card
mkdirSync(work);
writeFileSync(config, JSON.stringify({ roots: [{ dir: box, org: 'acme' }], plugins: [join(box, 'plugins')] }));

const at = min => new Date(Date.now() - min * MIN);
const me = { login: 'me', __typename: 'User' };

writeFileSync(
  prs,
  JSON.stringify({
    'acme/widgets#7': {
      state: 'OPEN',
      title: 'Widgets by the dozen',
      createdAt: at(300).toISOString(),
      updatedAt: at(30).toISOString(),
      author: me,
      reviewDecision: 'APPROVED',
      mergeable: 'MERGEABLE',
      mergeStateStatus: 'CLEAN',
      commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
      reviews: { nodes: [{ author: { login: 'ana', __typename: 'User' }, state: 'APPROVED', submittedAt: at(30) }] },
      reviewRequests: { nodes: [] },
      comments: { nodes: [] },
      pushes: { nodes: [] },
      asks: { nodes: [] },
    },
  }),
);

export const meta = {
  server: true,
  fixture: 'auto',
  prefs: { cards: 'compact', cardsEven: true, lanesShut: [] },
  env: {
    CONFIG_FILE: config,
    GH_BIN: fileURLToPath(new URL('../fakes/fakegh.mjs', import.meta.url)),
    FAKEGH_PRS: prs,
    FAKEGH_VIEWER: 'me',
    PR_WATCH_MS: '500',
  },
};

const TITLES = [
  'None',
  'One',
  'Three',
  'Long',
  'Moved',
  'Muted',
  'Done',
  'Snoozed',
  'Agents',
  'Working',
  'Asking',
  'Broken',
];

const SIZES = ['large', 'medium', 'compact', 'line'];

export default async function (ctx) {
  const { assert } = ctx;
  const out = {};
  const sleeps = [0, 1, 2].map(() => spawn('sleep', ['300'], { stdio: 'ignore' }));
  const live = (index, more = {}) => ({ pid: sleeps[index].pid, startedAt: Date.now() - 60 * MIN, ...more });

  try {
    const { chats } = makeFixture(
      ctx.fixture.dir,
      TITLES.map((title, index) => ({
        cwd: work,
        title,
        prompt: `Look at the parser, ${title.toLowerCase()}`,
        reply: 'It is fixed, and the widgets are counted by the dozen from here on, as they were asked to be.',
        at: at(10 + index),
        ...(title === 'Agents' ? { live: live(0) } : {}),
        ...(title === 'Working' ? { live: live(1, { status: 'busy' }) } : {}),
        ...(title === 'Asking' ? { live: live(2, { status: 'waiting', waitingFor: 'permission prompt' }) } : {}),
        lines: id => [
          { type: 'custom-title', customTitle: title, sessionId: id }, // else its PR's
          ...(title === 'Moved' ? [prLinkLine({ id, url: 'https://github.com/acme/widgets/pull/7', at: at(40) })] : []),
          ...(title === 'Working'
            ? toolLines({ id, cwd: work, name: 'Bash', input: { command: 'npm test' }, at: at(0.2) })
            : []),
        ],
      })),
    );

    const of = Object.fromEntries(chats.map((chat, index) => [TITLES[index], chat]));
    const card = title => `document.querySelector('#slist > .card[data-id="${of[title].id}"]')`;

    const mine = `[${TITLES.map(card)}]`;

    agentFiles({
      dir: ctx.fixture.dir,
      lead: of.Agents,
      agents: [{ id: 'one', asked: 'Count the widgets', ago: 2 * MIN, tool: 'toolu_one', steps: ['Read the list'] }],
    });

    const morning = new Date(Date.now() + 20 * 60 * MIN).toISOString();

    await ctx.waitFor(`document.querySelectorAll('#slist > .card').length >= ${TITLES.length}`, { what: 'the cards' });
    await ctx.server.post(`api/sessions/${of.Done.id}/done`, { done: true });
    await ctx.server.post(`api/sessions/${of.Snoozed.id}/snooze`, { until: morning });
    await ctx.server.post(`api/sessions/${of.Muted.id}/mute`, { on: true });

    await ctx.waitFor(
      `${card('Moved')}?.querySelector('.prmove') && ${card('Agents')}?.classList.contains('agrows') && ${card('Working')}?.querySelector('.state.live:not(:empty)') && ${card('Asking')}?.classList.contains('asking') && ${card('Done')}?.classList.contains('done') && ${card('Snoozed')}?.classList.contains('slept') && ${card('Muted')}?.querySelector('.cmute')`,
      { what: 'the move, the agents, the tool, the question, and those put away', timeout: 20_000 },
    );

    await ctx.settle();

    // what each says, and how
    const said = () =>
      ctx
        .evaluate(
          `JSON.stringify(Object.fromEntries(${mine}.map(el => {
            const line = el.querySelector('.xline');
            const seen = line?.checkVisibility() ? [...line.children].filter(one => one.checkVisibility()).map(one => one.textContent) : [];
            return [el.querySelector('.title').textContent, seen];
          })))`,
        )
        .then(JSON.parse);

    out.said = await said();

    assert.deepEqual(
      out.said,
      {
        None: [],
        One: ['on acme-dev'],
        Three: ['wrong: 1 test failed', '·', 'on acme-dev', '+1'],
        Long: [LONG, '·', LONG],
        Moved: [`wrong: ${BROKEN.text}`, '+2'],
        Muted: ['on acme-dev'],
        Done: [],
        Snoozed: [],
        Agents: [], // their rows have the place
        Working: ['on acme-dev'],
        Asking: ['on acme-dev'], // the card's edge says it asks
        Broken: [`wrong: ${BROKEN.text}`],
      },
      'two, what is wrong first, then how many more; beside a move, one; none on a chat put away',
    );

    out.line = await ctx.evaluate(`(() => {
      const [title, line] = ['.title', '.xline'].map(sel => ${card('One')}.querySelector(sel).getBoundingClientRect());
      const word = ${card('One')}.querySelector('.xund');
      const more = ${card('Three')}.querySelector('.xmore.x2');
      const [move, beside] = ['.prmove', '.xline'].map(sel => ${card('Moved')}.querySelector(sel).getBoundingClientRect());
      return {
        named: [word.dataset.plugin, word.dataset.key, word.dataset.tip ?? word.title],
        left: line.left - ${card('One')}.getBoundingClientRect().left,
        title: title.left - ${card('One')}.getBoundingClientRect().left,
        rest: more.dataset.tip ?? more.title,
        beside: [Math.round(beside.top - move.top), beside.left >= move.right],
      };
    })()`);

    assert.deepEqual(out.line.named, ['deploy', 'dev', 'where it runs'], 'named for its plugin’s CSS, its own tooltip');
    assert.ok(Math.abs(out.line.left - 32) < 1, `in line with the title: ${out.line.left}`);
    assert.equal(out.line.rest, 'notes: 2 notes', 'what the rest say');
    assert.deepEqual(out.line.beside, [0, true], 'on the move’s own row, after it');

    // as tall with their words as without, at each size of one height, and in compact
    const heights = () =>
      ctx
        .evaluate(
          `JSON.stringify(Object.fromEntries(${mine}.map(el => [el.querySelector('.title').textContent, +el.getBoundingClientRect().height.toFixed(2)])))`,
        )
        .then(JSON.parse);

    const quiet = async on => {
      await ctx.evaluate(`window.acmeQuiet = ${on}; window.peix.ext.register('quiet', {}).redraw()`);

      await ctx.waitFor(`!!${card('One')}.querySelector('.xline') === ${!on}`, {
        what: on ? 'no word' : 'their words again',
      });

      await ctx.settle();
    };

    const size = async (name, even = true) => {
      await ctx.evaluate(`document.querySelector('#cardsSize [data-v="${SIZES.indexOf(name)}"]').click()`);

      await ctx.evaluate(
        `(box => { if (box.checked !== ${even} && !box.disabled) box.click(); })(document.querySelector('#cardsEven'))`,
      );

      await ctx.settle();
    };

    out.heights = {};

    for (const key of ['same height', 'line', 'compact', 'large']) {
      const same = key === 'same height';

      await size(same ? 'compact' : key, same);
      const words = await heights();
      const shown = await said();

      out[`${key} shot`] = await ctx.shot(key.replace(' ', '-'), { x: 0, y: 0, width: 430, height: 800, scale: 2 });
      await quiet(true);
      const none = await heights();

      await quiet(false);
      out.heights[key] = { words, none, shown };

      const spill = await ctx.evaluate(
        `[...document.querySelectorAll('#slist .xline')].filter(el => el.checkVisibility() && el.scrollWidth > el.clientWidth).map(el => el.textContent)`,
      );

      assert.deepEqual(spill, [], `${key}: long words give way inside the line, how many more after them`);

      if (key !== 'large') assert.deepEqual(words, none, `${key}: a card as tall with them as without`);
    }

    const alone = title => out.heights['same height'].words[title];

    assert.deepEqual(
      TITLES.filter(title => alone(title) !== alone('None')),
      ['Agents'],
      'same height: every card one height, but for the agents’ rows, which grow it with words or without',
    );

    // one line: beside the last word or what it is doing, one of them, and a question alone
    assert.deepEqual(
      ['Three', 'Long', 'Moved', 'Working', 'Asking'].map(title => out.heights.line.shown[title]),
      [['wrong: 1 test failed', '+2'], [LONG, '+1'], [`wrong: ${BROKEN.text}`, '+2'], ['on acme-dev'], []],
    );

    // compact alone: beside a move, or not on the card
    assert.deepEqual(
      TITLES.filter(title => out.heights.compact.shown[title].length),
      ['Moved'],
    );

    // what is wrong in its own colour, on the open card too, where the rest goes muted
    await size('compact');

    const inks = title =>
      ctx.evaluate(
        `[...${card(title)}.querySelectorAll('.xund.xwrong, .xund:not(.xwrong)')].map(el => getComputedStyle(el).color)`,
      );

    const rest = await inks('Three');

    await ctx.openChat(of.Three.id);
    out.inks = { rest, open: await inks('Three') };
    assert.equal(new Set(out.inks.open).size, 2, `two inks on the open card: ${JSON.stringify(out.inks)}`);
    assert.notDeepEqual(out.inks.open, out.inks.rest, 'and nearer its ink than at rest');

    // a press: what it opens, and that alone
    const chat = await ctx.evaluate(`window.peix.state().current`);

    await ctx.evaluate(`${card('One')}.querySelector('button.xund').click()`);
    out.opened = await ctx.evaluate(`window.acmeOpened`);
    assert.deepEqual(out.opened, ['acmedeploy:dev'], 'its plugin’s to open');
    assert.equal(await ctx.evaluate(`window.peix.state().current`), chat, 'and no chat opened for it');

    // a mark in the top row, for what a chat has: its shapes alone, a button when it opens something, none put away
    out.mark = await ctx.evaluate(`(() => {
      const marks = [...document.querySelectorAll('#slist .xmark')];
      const [mark] = marks;
      const [box, name] = [mark, mark.closest('.top').querySelector('.repo')].map(el => el.getBoundingClientRect());

      mark.click();
      return {
        where: marks.map(el => el.closest('.card').querySelector('.title').textContent),
        is: [mark.localName, mark.dataset.plugin, mark.dataset.key, mark.textContent, mark.dataset.tip ?? mark.title],
        shapes: mark.querySelector('svg').innerHTML,
        beside: [box.left - name.right, box.width, box.height, box.top + box.height / 2 - name.top - name.height / 2],
        opened: window.acmeOpened.at(-1),
      };
    })()`);

    assert.deepEqual(out.mark, {
      where: ['One'],
      is: ['button', 'notes', 'note', 'Its notes', 'Its notes'],
      shapes: '<path d="M3 4h10v7H7l-3 2z"></path>',
      beside: [4, 20, 20, 0], // after the name, on its middle, 20 px to press
      opened: 'acmenotes:one',
    });

    assert.equal(await ctx.evaluate(`window.peix.state().current`), chat, 'nor for a mark');

    // Settings › Plugins: a switch for each that is on cards, and one switched off is on none, over a reload too
    const cardSwitch = name => `document.getElementById('plugCard-${name}')`;

    const pane = async () => {
      await ctx.cmd('Comma');
      await ctx.evaluate(`document.querySelector('#stPlugins').click()`);
      await ctx.waitFor(cardSwitch('notes'), { what: 'the switches' });
    };

    const shutPane = () => ctx.evaluate(`document.querySelector('#settings').close()`);

    await pane();

    out.switches = await ctx.evaluate(
      `[...document.querySelectorAll('#plugSet [data-xact="cards"]')].map(el => [el.closest('.xplug').dataset.name, el.checked, el.closest('.srow').querySelector('small').textContent])`,
    );

    assert.deepEqual(out.switches, [
      ['deploy', true, 'What it says of a chat, under its title'],
      ['notes', true, 'What it says of a chat, under its title, and its mark'],
      ['tests', true, 'What it says of a chat, under its title'],
    ]);

    await ctx.evaluate(`${cardSwitch('notes')}.closest('.xplug').querySelector('.xopen').click()`);
    await ctx.settle();
    out.pane = await ctx.shot('pane');
    await ctx.evaluate(`${cardSwitch('notes')}.click()`);
    await ctx.waitFor(`!document.querySelector('#slist .xmark')`, { what: 'its mark gone' });
    assert.deepEqual((await said()).Three, ['wrong: 1 test failed', '·', 'on acme-dev'], 'and its words, uncounted');

    await ctx.reload();
    await ctx.waitFor(`${card('Three')}?.querySelector('.xund')`, { what: 'the words again' });
    assert.equal(await ctx.evaluate(`!!document.querySelector('#slist .xmark')`), false, 'off over a reload');
    await pane();
    assert.equal(await ctx.evaluate(`${cardSwitch('notes')}.checked`), false);
    await ctx.evaluate(`${cardSwitch('notes')}.click()`);
    await ctx.waitFor(`${card('One')}.querySelector('.xmark')`, { what: 'its mark back' });
    await shutPane();

    // ⌘F: the card says what matched, in the place of its own lines
    await ctx.evaluate(
      `document.querySelector('#slist').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`,
    );

    await ctx.cmd('KeyF');
    await ctx.fill('#flist input', 'parser');
    await ctx.waitFor(`${card('Three')}?.querySelector('.fwhy')`, { what: 'the words that matched' });
    out.found = await said();
    assert.deepEqual(Object.values(out.found).flat(), [], 'what matched, and no plugin’s words under it');
    return out;
  } finally {
    for (const one of sleeps) one.kill();
  }
}
