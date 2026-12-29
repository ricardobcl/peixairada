// How a Slack message is read to be drawn in the chat (2026-12-28, lib/claude-mod): its marks, its emoji, what the
// connector says after its words, and the colours of the cards, each readable on what it stands on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colorsOf, HUES } from '../lib/claude-mod/hooks/colors.mjs';
import { initials } from '../lib/claude-mod/hooks/draw.mjs';
import { emojied, emojiOf } from '../lib/claude-mod/hooks/emoji.mjs';
import { readThread } from '../lib/claude-mod/hooks/read.mjs';
import { blocksOf, thingsIn } from '../lib/claude-mod/hooks/words.mjs';
import { threadSaid } from '../scripts/fakes/slackwords.mjs';

const line = (text, me) => blocksOf(text, me)[0].parts;
const PR = 'https://github.com/acme/widgets/pull/412';

test('Slack’s marks, and what is none', () => {
  assert.deepEqual(line('*one* _two_ ~three~ `f(*a*)` four'), [
    { text: 'one', bold: true },
    { text: ' ' },
    { text: 'two', italic: true },
    { text: ' ' },
    { text: 'three', struck: true },
    { text: ' ' },
    { text: 'f(*a*)', code: true },
    { text: ' four' },
  ]);

  for (const text of ['snake_case_name', '2 * 3 * 4', 'a*b*c', '~/x and ~/y', '**', '`open', '<nothing>']) {
    assert.deepEqual(line(text), [{ text }], text);
  }

  assert.deepEqual(line('*stuck since Friday*, right'), [
    { text: 'stuck since Friday', bold: true },
    { text: ', right' },
  ]);

  assert.deepEqual(line('a &lt;b&gt; &amp;&amp; c'), [{ text: 'a <b> && c' }]);
});

test('who is named, you among them; a link by its words, a PR and a ticket by their short names', () => {
  assert.deepEqual(line('<@U0RUI00002|Rui Mota> <@U0ANA00001> <!here> <#C0PAYMENTS1|payments>', 'U0RUI00002'), [
    { text: '@you', at: true, you: true },
    { text: ' ' },
    { text: '@somebody', at: true },
    { text: ' ' },
    { text: '@here', at: true },
    { text: ' ' },
    { text: 'payments', at: true },
  ]);

  const [pr, , words, , ticket, , bare] = line(
    `<${PR}> <${PR}|the fix> https://acme.atlassian.net/browse/PAY-12, https://acme.example/${'x'.repeat(80)}`,
  );

  assert.deepEqual(pr, { text: 'widgets#412', href: PR, thing: PR });
  assert.deepEqual(words, { text: 'the fix', href: PR, thing: PR });
  assert.deepEqual([ticket.text, ticket.thing], ['PAY-12', 'PAY-12']);
  assert.equal(bare.text.length, 60);
  assert.deepEqual(thingsIn(`see <${PR}|it>\n• https://acme.atlassian.net/browse/PAY-12`), [PR, 'PAY-12']);
  assert.deepEqual(line('<javascript:alert(1)|press>')[0].href, undefined, 'web and mail addresses alone are links');
});

test('lists, quotes and code; a blank line between, and one at most', () => {
  const kinds = text =>
    blocksOf(text).map(({ kind, mark, deep, text: code, parts = [] }) =>
      [kind, mark, deep, code ?? parts.map(part => part.text).join('')].filter(one => one !== undefined),
    );

  assert.deepEqual(kinds('\n• one\n    ◦ two\n1. three\n\n\n&gt; four\nfive\n'), [
    ['item', '•', 0, 'one'],
    ['item', '◦', 2, 'two'],
    ['item', '1.', 0, 'three'],
    ['line', ''],
    ['quote', 'four'],
    ['line', 'five'],
  ]);

  assert.deepEqual(kinds('see\n```\na *b*\n  c\n```\nthen'), [
    ['line', 'see'],
    ['code', 'a *b*\n  c'],
    ['line', 'then'],
  ]);

  assert.deepEqual(kinds('a ``` never closed'), [['line', 'a ``` never closed']]);
});

test('emoji by Slack’s names; a workspace’s own keep theirs', () => {
  assert.equal(
    emojied(':eyes: :+1::skin-tone-2: :thinking_face: :acme-parrot: 10:30:15'),
    '👀 👍 🤔 :acme-parrot: 10:30:15',
  );

  assert.deepEqual([emojiOf('man-shrugging'), emojiOf('nothing_such')], ['🤷‍♂️', null]);
});

test('what the connector says after the words: reactions, whatever their skin, and files whose names have commas', () => {
  const { messages } = readThread(
    threadSaid([
      {
        who: 'Ana Prado',
        at: new Date(),
        text: 'Files: are here',
        reactions: [
          ['+1::skin-tone-2:', 2],
          ['+1', 1],
          ['eyes', 3],
        ],
        attached: [
          ['refund, second.pdf', 'application/pdf', '155.6 KB'],
          ['a.png', 'image/png', '2 MB'],
        ],
      },
      { who: 'Rui Mota', at: new Date(), text: 'ok' },
    ]),
  );

  assert.equal(messages[0].text, 'Files: are here');

  assert.deepEqual(messages[0].reactions, [
    { name: '+1', count: 3 },
    { name: 'eyes', count: 3 },
  ]);

  assert.deepEqual(messages[0].attached, [
    { name: 'refund, second.pdf', kind: 'application/pdf', size: '155.6 KB' },
    { name: 'a.png', kind: 'image/png', size: '2 MB' },
  ]);

  assert.deepEqual([messages[1].reactions, messages[1].attached, messages[1].files], [[], [], false]);
});

test('two letters for anybody', () => {
  const names = ['Rui Mota', 'Ana de Prado', 'deploy-bot', 'Émile', '🐟 Noor', ''];

  assert.deepEqual(names.map(initials), ['RM', 'AP', 'DB', 'É', 'N', '?']);
});

test('every ink of the cards reads at 4.5:1 on what it stands on', () => {
  const light = hex =>
    [1, 3, 5]
      .map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
      .map(part => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
      .reduce((sum, part, at) => sum + part * [0.2126, 0.7152, 0.0722][at], 0);

  const ratio = (ink, ground) => {
    const [high, low] = [light(ink), light(ground)].sort((one, other) => other - one);

    return (high + 0.05) / (low + 0.05);
  };

  const under = [];

  for (const dark of [true, false]) {
    const colors = colorsOf(dark);

    for (const [ink, ...grounds] of [
      ['ink', 'card', 'card2'],
      ['dim', 'card', 'card2'],
      ['code', 'codeOn'],
      ['men', 'menOn', 'card', 'card2'],
      ['you', 'youOn'],
      ['ok', 'card'],
      ['warn', 'card'],
      ['plateInk', 'plate'],
      ['flag', 'plate'],
      ['bad', 'card'],
      ['goInk', 'go'],
    ]) {
      for (const ground of grounds) {
        const told = ratio(colors[ink], colors[ground]);

        if (told < 4.5) under.push(`${dark ? 'dark' : 'light'} · ${ink} on ${ground} ${told.toFixed(2)}`);
      }
    }
  }

  for (const hue of HUES) {
    if (ratio('#ffffff', hue) < 4.5) under.push(`a face ${hue} ${ratio('#ffffff', hue).toFixed(2)}`);
  }

  assert.deepEqual(under, []);
});
