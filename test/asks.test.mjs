// The question a reply ends on and what answers it (2026-12-24, server/asks.mjs, foot.mjs): what a plain yes answers,
// which kind it is about, a longer yes told from a plain one, and the one you usually give read off your own answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './env.mjs';

const { askKind, fold, longerYes, newSession, saidYes, sessions, usualYes, yesable } = await import('../server.mjs');

test('what a yes answers', () => {
  for (const question of [
    'Want me to post it?',
    '**Post these 3 points?**',
    'It is ready: an approval with one note. Should I post it?',
    'The rebase is clean, or nearly. Push it?',
    'Queres que publique?',
    'Want me to push it? The server needs no restart.',
    'Should I approve it? I would add the leftover as a note.',
    'Want me to merge #12, which is approved and green?',
    'Should I tell Ana, who asked for it?',
    'Está tudo verde, queres que faça merge?',
    'Posso avançar, como combinado?',
    'Want me to push it, and when CI is green, merge it?',
    'Want me to check what changed and how it broke?',
    'OK if I merge #12, which is green?',
    'Merge it now (which also closes #11)?',
    'Quanto ao resto, queres que avance?',
    'Para que o CI passe, queres que mude o teste?',
    'Que tal fazer merge agora?',
    'If CI is green, shall I merge it?',
    'Want me to add `?draft=1` to the link?',
    'Want me to rebase them, without merging or closing any?',
    'Shall I push it without force-pushing or squashing?',
    'Queres que atualize os ramos, sem fazer merge ou fechar nenhum?',
  ]) {
    assert.ok(yesable(question), question);
  }

  for (const question of [
    'Which of the two do you want?',
    'It is ready. What should I do next?',
    'Should I keep it, or drop it?',
    'Publico agora ou espero pelo CI?',
    'Should I push it without squashing, or keep both commits?',
    'Should I merge it without waiting or do you want to look first?',
    'Should I merge it without waiting or ping Ana first?',
    'Should I merge without waiting for CI or bring in the fix first?',
    'Should I merge it without waiting or during the freeze?',
    'Queres que faça merge sem esperar ou abrir antes um PR?',
    'Without merging or closing any, should I rebase them or wait?',
    'Faço push sem esperar ou espero pelo CI?',
    'Done.',
    'Want me to push it? If so, tell me which branch.',
    'Want me to merge it now? I would wait for the staging check.',
    'Should I install it? The tail could run in the pod instead.',
    'Want me to drop the old table? Should I also tell the team? It is quiet now.',
    'To which channel should I post it?',
    'Em que branch queres que ponha isto?',
    'Para quem mando isto?',
    'Before I go on, what name should it have?',
    'If both are set, which wins?',
    'Quantos retries queres?',
    'Should I push it, and to which branch?',
    'Should I push it and to which branch?',
    'Should I merge it, and when?',
    'Ponho isto em que branch?',
    'Should the limit be 10? 20?',
    '1. What name should the flag have?\n2. Should I keep the old endpoint?',
    '',
  ]) {
    assert.ok(!yesable(question), question);
  }
});

test('a yes answers one thing: an offer further up the reply, which no row shows, takes it away', () => {
  const push = 'Shall I push it?';

  assert.ok(!yesable(push, `Want me to delete the 14 stale branches there?\n\nThe tests pass.\n\n${push}`));
  assert.ok(!yesable(push, `Queres que apague os ramos?\n\nOs testes passam.\n\n${push}`));
  assert.ok(yesable(push, `Let me know if it breaks.\n\n${push}`));
  assert.ok(yesable(push, `> Want me to delete them?\n\nThat is what ana asked.\n\n${push}`));
  assert.ok(yesable(push, `\`\`\`\nShould I run?\n\`\`\`\n\n${push}`));
  assert.ok(yesable(push, `Why was it red? A flaky test.\n\n${push}`));
  assert.ok(yesable(push, `Joel asked “should we bump it too?” and I told them it is pinned.\n\n${push}`));
  assert.ok(yesable(push, `**Should we keep the cache?** No: it is never read.\n\n${push}`));
  assert.ok(yesable(push, `Found it.\n\n${push}\n\nSources:\n- [a](https://a.example/x)`));
});

test('what it is about, by the thing that weighs most', () => {
  assert.equal(askKind('Want me to post this approval?'), 'approve');
  assert.equal(askKind('Should I post the reply on the thread and resolve it?'), 'post');
  assert.equal(askKind('Shall I amend it and force-push?'), 'push');
  assert.equal(askKind('Approve it, then merge it?'), 'merge');
  assert.equal(askKind('Want me to message them on Slack for the approval?'), 'slack');

  assert.equal(
    askKind('It is on Slack already. Go on with the second part?'),
    'other',
    'the question, not what is before it',
  );
});

test('a longer yes, as it is said each time', () => {
  assert.equal(longerYes('yes and merge'), 'yes, and merge');
  assert.equal(longerYes('Do it, and merge.'), 'yes, and merge');
  assert.equal(longerYes('yes'), null);
  assert.equal(longerYes('yes, and close #12'), null, 'about a thing of its own');
  assert.equal(longerYes('check comments'), null);
  assert.ok(saidYes('do it'));
  assert.ok(saidYes('post it'));
  assert.ok(!saidYes('check comments'));
  assert.ok(!saidYes('no, wait for CI'));
});

test('the longer yes you usually give, off your own answers', () => {
  const day = 86_400_000;
  const at = ago => new Date(Date.now() - ago).toISOString();
  const user = (text, ts) => ({ type: 'user', timestamp: ts, message: { content: text }, uuid: ts });

  const claude = (text, ts) => ({
    type: 'assistant',
    timestamp: ts,
    message: { content: [{ type: 'text', text }], stop_reason: 'end_turn' },
  });

  const chat = (id, question, answer, ago) => {
    const session = newSession(id, `/x/${id}.jsonl`);

    sessions.set(id, session);
    fold(session, user('review it', at(ago + 3000)));
    fold(session, claude(`It is fine.\n\n${question}`, at(ago + 2000)));
    fold(session, user(answer, at(ago + 1000)));
    fold(session, user('and another word', at(ago))); // no answer: Claude had not asked again
    return session;
  };

  assert.deepEqual(
    chat('a1', 'Want me to approve it?', 'yes and merge', day).answers.map(one => [one.kind, one.words]),
    [['approve', 'yes, and merge']],
  );

  chat('a2', 'Approve it?', 'do it and merge', 2 * day);
  assert.equal(usualYes('approve'), null, 'said twice');
  chat('a3', 'Should I approve this?', 'Yes, and merge', 40 * day);
  assert.equal(usualYes('approve'), null, 'the third is of long ago');
  chat('a4', 'Should I approve this?', 'Yes, and merge', 3 * day);
  assert.equal(usualYes('approve'), 'yes, and merge');
  assert.equal(usualYes('push'), null, 'of another kind');
});
