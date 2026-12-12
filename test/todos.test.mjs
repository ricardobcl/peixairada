// A chat's own checklist (2026-12-12): the newest TodoWrite's list, whole — what Graphite's glyph fills by and its
// properties list. None for a chat that has written none; a later list replaces the one before.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fold, newSession, todoOf } from '../server.mjs';

const T0 = Date.parse('2026-12-12T09:00:00Z');
const at = seconds => new Date(T0 + seconds * 1000).toISOString();

const todos = (seconds, list) => ({
  type: 'assistant',
  timestamp: at(seconds),
  message: {
    role: 'assistant',
    content: [{ type: 'tool_use', id: `t${seconds}`, name: 'TodoWrite', input: { todos: list } }],
    stop_reason: 'tool_use',
  },
});

const item = (content, status) => ({ content, status, activeForm: content });

test('the newest list, counted, and none before one is written', () => {
  const session = newSession(randomUUID(), null);

  assert.equal(todoOf(session), null, 'no list yet');

  fold(session, todos(1, [item('Reproduce the decline', 'in_progress'), item('Add the backoff', 'pending')]));
  assert.deepEqual([todoOf(session).done, todoOf(session).total], [0, 2]);
  assert.deepEqual(todoOf(session).items[0], { text: 'Reproduce the decline', st: 'doing' });

  fold(
    session,
    todos(2, [
      item('Reproduce the decline', 'completed'),
      item('Add the backoff', 'completed'),
      item('Cover it with tests', 'in_progress'),
    ]),
  );

  assert.deepEqual([todoOf(session).done, todoOf(session).total], [2, 3], 'the later list replaces the first');
});

test('a list that is no list changes nothing, and an item with no words is left out', () => {
  const session = newSession(randomUUID(), null);

  fold(
    session,
    todos(1, [item('One', 'pending'), item('', 'pending'), { status: 'pending' }, item('Two', '__proto__')]),
  );

  assert.equal(todoOf(session).total, 2);
  assert.equal(todoOf(session).items[1].st, 'todo', 'a state it does not know is to do');
  fold(session, todos(2, 'not a list'));
  assert.equal(todoOf(session).total, 2, 'kept');
});

test('a finished list is no list, and the items go only when asked', () => {
  const session = newSession(randomUUID(), null);

  fold(session, todos(1, [item('One', 'completed'), item('Two', 'in_progress')]));
  assert.deepEqual(todoOf(session, false), { done: 1, total: 2, items: [] });
  fold(session, todos(2, [item('One', 'completed'), item('Two', 'completed')]));
  assert.equal(todoOf(session), null, 'nothing left to show the progress of');
});
