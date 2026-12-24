// How much a chat holds (2026-12-24, server/heavy.mjs): what its last reply was given to read, its helpers' own left out,
// and nothing known from a compaction to the next reply. The foot's offer is foot-heavy.mjs's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './env.mjs';

const { fold, newSession } = await import('../server.mjs');

const at = '2026-12-24T10:00:00.000Z';

const reply = (usage, more = {}) => ({
  type: 'assistant',
  timestamp: at,
  message: {
    model: 'fixture-1',
    role: 'assistant',
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: 'Done.' }],
    usage,
  },
  ...more,
});

test('a chat holds what its last reply read', () => {
  const session = newSession('w1', '/x/w1.jsonl');

  assert.equal(session.ctx, 0);

  fold(
    session,
    reply({ input_tokens: 10, cache_creation_input_tokens: 2000, cache_read_input_tokens: 200_000, output_tokens: 9 }),
  );

  assert.equal(session.ctx, 202_010);
  fold(session, reply({ input_tokens: 5, cache_read_input_tokens: 9000 }, { isSidechain: true }));
  assert.equal(session.ctx, 202_010, 'a helper’s is its own');
  fold(session, reply({}));
  assert.equal(session.ctx, 202_010, 'a line that does not say changes nothing');
  fold(session, { type: 'system', subtype: 'compact_boundary', timestamp: at, content: 'Conversation compacted' });
  assert.equal(session.ctx, 0);
  fold(session, reply({ input_tokens: 3, cache_creation_input_tokens: 31_000 }));
  assert.equal(session.ctx, 31_003);
});
