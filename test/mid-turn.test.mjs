// What you type while Claude works, which Claude Code writes as an attachment, not as a `user` line: your word like any,
// in the turn it came into. What the board typed is drawn as the board's. And the words typed after a skill's name.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { replyLines, skillLines, takenInLine, toolLines } from '../scripts/fixture.mjs';
import { fold, newSession, summary, typedText } from '../server.mjs';

const cwd = '/tmp/acme/widgets';
const start = Date.UTC(2026, 11, 26, 12);
const at = seconds => new Date(start + seconds * 1000);
const stamp = seconds => at(seconds).toISOString();

/** A chat at work: what `first` began, a tool run for a minute, `text` typed ten seconds into it. */
function working(first, text) {
  const id = randomUUID();
  const session = newSession(id, `/x/${id}.jsonl`);

  session.loaded = true;

  const [call, result] = toolLines({
    id,
    cwd,
    name: 'Bash',
    input: { command: 'npm test' },
    result: 'ok',
    at: at(5),
  });

  const lines = [
    { type: 'user', uuid: randomUUID(), cwd, timestamp: stamp(0), message: { role: 'user', content: first } },
    call,
    { ...result, timestamp: stamp(60) },
    takenInLine({ id, cwd, text, at: at(10) }),
  ];

  for (const line of lines) fold(session, line);
  return session;
}

test('a word typed while Claude works is yours: drawn, the last asked, its PR the chat’s, the turn’s start kept', () => {
  const session = working('now the lexer', 'also check https://github.com/acme/widgets/pull/14 first');
  const drawn = session.entries.at(-1);

  assert.deepEqual(
    [drawn.role, drawn.kind, drawn.text],
    ['user', 'text', 'also check https://github.com/acme/widgets/pull/14 first'],
  );

  assert.equal(session.lastPrompt, 'also check widgets#14 first');

  assert.deepEqual(
    session.prs.map(pr => pr.label),
    ['widgets#14'],
  );

  assert.equal(session.lastUserAt, stamp(10));
  assert.equal(session.lastActivity, stamp(60), 'typed before the tool ended: the chat moves back for it nowhere');
  assert.equal(session.turnStart, stamp(0));
  assert.equal(session.status, 'working');

  for (const line of replyLines({ id: session.id, cwd, text: 'Both done.', at: at(90) })) fold(session, line);
  assert.equal(session.entries.at(-1).worked, 90_000, 'the turn, from its first word');
});

test('in a turn the board began for you, your word makes the turn yours; the board’s own leaves yours as it is', () => {
  const yes = typedText('yes', 'a standing yes to commenting on widgets#14, and to nothing else');
  const begun = working(yes, 'why did the build break?');

  assert.equal(begun.typed, null, 'its reply calls you');
  assert.equal(begun.lastPrompt, 'why did the build break?');

  const mine = working('now the lexer', yes);
  const drawn = mine.entries.at(-1);

  assert.equal(drawn.text, 'yes');
  assert.match(drawn.look, /^a standing yes/);
  assert.deepEqual([mine.typed, mine.lastPrompt, mine.lastUserAt], [null, 'now the lexer', stamp(0)]);
  assert.equal(mine.turnStart, stamp(0));
  assert.equal(summary(mine).saidForYou, undefined);
});

test('what you typed after a skill’s name is on its line, and on no other’s', () => {
  const id = randomUUID();
  const session = newSession(id, `/x/${id}.jsonl`);

  session.loaded = true;

  for (const args of ['only the narwhal branch,\nnot the rest', '']) {
    for (const line of skillLines({ id, cwd, skill: 'ship', dir: '/x/skills/ship', typed: true, args })) {
      fold(session, line);
    }
  }

  assert.deepEqual(
    session.entries.map(entry => [entry.kind, entry.name, entry.args]),
    [
      ['skill', 'ship', 'only the narwhal branch,\nnot the rest'],
      ['skill', 'ship', ''],
    ],
  );
});
