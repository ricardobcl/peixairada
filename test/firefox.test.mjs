// What the scenarios' Firefox (lib/firefox.mjs) makes of a DevTools command, and of an answer: the parts that are pure.
// The rest is held by every scenario run with BROWSER=firefox.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromRemote, keyValue } from '../lib/firefox.mjs';

test('a key goes by its code, whatever a Mac prints with it', () => {
  assert.equal(keyValue({ code: 'KeyP', key: 'π', modifiers: 5 }), 'p', '⌥⌘P');
  assert.equal(keyValue({ code: 'KeyP', key: 'P', modifiers: 8 }), 'P', 'with ⇧');
  assert.equal(keyValue({ code: 'Digit1', key: '1' }), '1');
  assert.equal(keyValue({ code: 'Comma', key: ',' }), ',');
  assert.equal(keyValue({ code: 'Space', key: ' ' }), ' ');
  assert.equal(keyValue({ code: 'Enter', key: 'Enter', text: '\r' }), '\uE007', 'its name before its text');
  assert.equal(keyValue({ code: 'ArrowUp', key: 'ArrowUp' }), '\uE013');
  assert.equal(keyValue({ code: 'ControlRight' }), '\uE009');
  assert.equal(keyValue({ code: 'F11', key: 'F11' }), '\uE03B');
  assert.equal(keyValue({ text: 'é' }), 'é', 'text alone');
  assert.equal(keyValue({ code: 'MediaPlay', key: 'MediaPlay' }), null, 'one it has not: said, never guessed');
});

test('an answer is the value it stands for', () => {
  const string = value => ({ type: 'string', value });

  const remote = {
    type: 'object',
    value: [
      ['list', { type: 'array', value: [string('a'), { type: 'null' }, { type: 'number', value: 'NaN' }] }],
      ['in', { type: 'object', value: [['yes', { type: 'boolean', value: true }]] }],
      ['none', { type: 'undefined' }],
      ['node', { type: 'node', sharedId: 'x' }],
    ],
  };

  assert.deepEqual(fromRemote(remote), { list: ['a', null, NaN], in: { yes: true }, node: {} });
  assert.ok(Object.is(fromRemote({ type: 'number', value: '-0' }), -0));
  assert.equal(fromRemote({ type: 'number', value: 'Infinity' }), Infinity);
  assert.equal(fromRemote(undefined), undefined);
});
