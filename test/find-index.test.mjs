// ⇧⌘F's index (server/find/): where a word was said in any chat, the chat said in last first; what is written while the
// board runs is found, a chat taken off the board is not, and Settings' switch turned off deletes the file. And what is
// written in a chat as it is being read is read too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import {
  agentWordLine,
  chatLines,
  makeFixture,
  replyLines,
  skillLines,
  takenInLine,
  toolLines,
} from '../scripts/fixture.mjs';

const HOUR = 3_600_000;
const ago = hours => new Date(Date.now() - hours * HOUR);
const cwd = '/Users/test/repo-a';

const fixture = () =>
  makeFixture(tmpDir('peix-fx-'), [
    {
      cwd,
      title: 'Payments',
      prompt: 'Does São Paulo wait for the retry worker?',
      reply: 'It does: with a **retry** policy per order.',
      at: ago(30),
      lines: id => [
        ...toolLines({
          id,
          cwd,
          name: 'Bash',
          input: { command: 'grep retry', description: 'Look for the retry' },
          result: 'retry()',
          at: ago(29),
        }),
        ...chatLines({ id, cwd, at: ago(28), prompt: 'And then?', reply: 'Then nothing.' }),
        agentWordLine({ id, cwd, at: ago(27), name: 'reviewer', text: 'The walrus test passes.' }),
      ],
    },
    { cwd, title: 'Ledger', prompt: 'One retry more', reply: 'Added.', at: ago(3) },
    { cwd, title: 'Nothing', prompt: 'Hello', reply: 'Hello.', at: ago(1) },
  ]);

test('rows and output given to Claude are in no index, the words round them are', { timeout: 30_000 }, async () => {
  const rows = (fence, end = fence, kind = 'rows') =>
    `I ran this:\n\n${fence}${kind}\nid | email\n1 | zebra@acme.test\n${end}`;

  const fx = makeFixture(tmpDir('peix-fx-'), [
    { cwd, title: 'Rows', prompt: `${rows('```')}\n\nwhich is the giraffe?`, reply: 'The first.', at: ago(2) },
    { cwd, title: 'Longer', prompt: `${rows('````')}\n\na giraffe too`, reply: 'Yes.', at: ago(1) },
    { cwd, title: 'Cut', prompt: `a giraffe, then ${rows('```', '')}`, reply: 'No end.', at: ago(1) },
    { cwd, title: 'Shell', prompt: `a giraffe: ${rows('```', '```', 'output')}`, reply: 'Seen.', at: ago(1) },
    { cwd, title: 'Code', prompt: 'giraffe:\n```sql\nselect okapi\n```', reply: 'Kept.', at: ago(1) },
  ]);

  const srv = await startTestServer({ claudeDir: fx.dir });

  try {
    const total = async text => (await srv.post('/api/find', { q: text })).body.total;

    await waitFor(async () => (await total('giraffe')) === 5, { what: 'what was said round them' });
    assert.equal(await total('zebra'), 0);
    assert.equal(await total('okapi'), 1, 'any other block is words of yours');
  } finally {
    await srv.stop();
  }
});

test('a word is found in every chat it was said in, and nowhere once it is let go', { timeout: 30_000 }, async () => {
  const fx = fixture();
  const [payments, ledger, nothing] = fx.chats;
  const srv = await startTestServer({ claudeDir: fx.dir });

  try {
    const find = async search => {
      const answer = await srv.post('/api/find', search);

      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      return answer.body;
    };

    const all = await waitFor(async () => {
      const found = await find({ q: 'RETRY' });

      return found.total === 3 && found;
    });

    assert.deepEqual(
      all.chats.map(chat => [chat.id, chat.total]),
      [
        [ledger.id, 1],
        [payments.id, 2],
      ],
      'the chat said in last first, a tool’s own words in none',
    );

    assert.deepEqual(
      all.chats[1].hits.map(({ who, before, hit, after }) => [who, before, hit, after]),
      [
        ['claude', 'It does: with a ', 'retry', ' policy per order.'],
        ['you', 'Does São Paulo wait for the ', 'retry', ' worker?'],
      ],
    );

    assert.equal((await find({ q: 'retry', who: 'you' })).total, 2);
    assert.equal((await find({ q: 'retry', since: ago(10).getTime() })).total, 1);
    assert.equal((await find({ q: 'retry', ids: [payments.id] })).total, 2);
    assert.equal((await find({ q: 'sao paulo' })).total, 1, 'accents aside');
    assert.equal((await find({ q: 'a retry policy' })).total, 1, 'a phrase across a bold');
    assert.equal((await find({ q: '"retry" OR hello' })).total, 0, 'a word is a word, never a query');

    assert.deepEqual(
      (await find({ q: 'walrus' })).chats[0].hits.map(({ who, before }) => [who, before]),
      [['claude', 'The ']],
      'an agent’s word to its chat is none of yours',
    );

    assert.equal((await find({ q: 're' })).short, true, 'three letters at least');
    assert.equal((await find({ q: 'retry', count: true })).chats[0].hits.length, 0);

    // said while the board runs, its last line in two writes
    const [line] = replyLines({ id: nothing.id, cwd, text: 'A retry, just now.', at: new Date() }).map(
      one => `${JSON.stringify(one)}\n`,
    );

    appendFileSync(nothing.file, line.slice(0, 40));
    await new Promise(resolve => setTimeout(resolve, 100));
    appendFileSync(nothing.file, line.slice(40));

    await waitFor(async () => (await find({ q: 'retry' })).chats[0]?.id === nothing.id, { timeout: 10_000 });

    // off the board, and back on it
    await srv.post(`/api/sessions/${payments.id}/remove`, {});
    await waitFor(async () => !(await find({ q: 'retry' })).chats.some(chat => chat.id === payments.id));
    await srv.post(`/api/sessions/${payments.id}/remove`, { undo: true });
    await waitFor(async () => (await find({ q: 'retry' })).chats.some(chat => chat.id === payments.id));

    // Settings' switch
    const file = join(dirname(srv.env.STATE_FILE), 'db', 'find.db');

    const put = on =>
      srv.api('/api/find-index', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ on }),
      });

    assert.equal(existsSync(file), true);
    const off = (await put(false)).body;

    assert.deepEqual([off.on, off.bytes, off.failed], [false, 0, '']);
    assert.equal(existsSync(file) || existsSync(`${file}-wal`), false, 'the copy is deleted');
    assert.deepEqual(await find({ q: 'retry' }), { off: true, chats: [], total: 0 });
    assert.equal((await put('no')).status, 400);
    assert.equal((await put(true)).body.on, true);
    await waitFor(async () => (await find({ q: 'retry' })).total === 4);
    assert.equal((await srv.api('/api/find-index')).body.left, 0);
  } finally {
    await srv.stop();
  }
});

const written = lines => lines.map(line => `${JSON.stringify(line)}\n`).join('');

/** The index's thread alone, on a file of its own: `next(is)`, a message it posts; `find(word)`, how often it was said. */
function indexAt(file) {
  const thread = new Worker(new URL('../server/find/worker.mjs', import.meta.url), { workerData: { file } });

  /** The next message `is` holds for, heard as it comes: the file is read on meanwhile. */
  const next = is =>
    new Promise(resolve => {
      const hear = message => {
        if (!is(message)) return;
        thread.off('message', hear);
        resolve(message);
      };

      thread.on('message', hear);
    });

  let asked = 0;

  const find = async (word, search = {}) => {
    const ask = ++asked;
    const answer = next(message => message.ask === ask);

    thread.postMessage({ ask, search: { q: word, ...search } });
    return (await answer).answer.total;
  };

  return { thread, next, find };
}

test('what a chat says while its file is being read is found too (2026-12-25)', { timeout: 30_000 }, async () => {
  const dir = tmpDir('peix-find-');
  const file = join(dir, 'long.jsonl');
  const id = randomUUID();
  const said = text => written(replyLines({ id, cwd, text, at: new Date() }));
  const padding = written([{ type: 'data-flow-records', records: 'x'.repeat(1 << 20) }]);

  writeFileSync(file, said('An early word.') + padding.repeat(40)); // five slices of it
  const { thread, next, find } = indexAt(join(dir, 'find.db'));

  try {
    await next(message => message.ready);
    const end = next(message => message.left === 0);

    thread.postMessage({ do: 'keep', with: new Map([[id, file]]) });
    assert.equal(await find('early'), 1, 'answered between two slices');
    appendFileSync(file, said('A late word.'));
    thread.postMessage({ do: 'read', with: new Map([[id, file]]) });
    await end;
    assert.equal(await find('late'), 1);
    assert.equal(await find('early'), 1, 'and nothing twice');
  } finally {
    await thread.terminate();
  }
});

/** One start of the board: the index told of the chats there are, all of it read, asked, and ended. */
async function oneRun(index, files, ask) {
  const { thread, next, find } = indexAt(index);

  try {
    await next(message => message.ready);
    const read = next(message => message.left === 0 || message.said);

    thread.postMessage({ do: 'keep', with: files });
    assert.equal((await read).said, undefined, 'no error of its own');
    return await ask(find);
  } finally {
    const gone = new Promise(resolve => thread.once('exit', resolve));

    thread.postMessage({ end: true });
    await gone;
  }
}

test('a chat gone between two starts goes, and what was said meanwhile is read', async () => {
  const dir = tmpDir('peix-find-');
  const index = join(dir, 'find.db');

  const [gone, kept, begun] = ['gone', 'kept', 'begun'].map(name => ({
    id: randomUUID(),
    file: join(dir, `${name}.jsonl`),
  }));

  const say = ({ id, file }, ...words) =>
    appendFileSync(file, written(words.flatMap(text => replyLines({ id, cwd, text, at: ago(1) }))));

  const start = (...chats) =>
    oneRun(index, new Map(chats.map(chat => [chat.id, chat.file])), async find => [
      await find('walrus'),
      await find('narwhal'),
    ]);

  say(gone, 'A walrus.', 'Another walrus.'); // two in one reading, which is what Node 26 threw on
  say(kept, 'A narwhal.');
  assert.deepEqual(await start(gone, kept), [2, 1]);
  say(kept, 'A second narwhal.');
  say(begun, 'A third narwhal.');
  assert.deepEqual(await start(kept, begun), [0, 3]);
});

test('what you type while Claude works, and after a skill’s name, is found; an index without them is read again', async () => {
  const dir = tmpDir('peix-find-');
  const file = join(dir, 'chat.jsonl');
  const index = join(dir, 'find.db');
  const id = randomUUID();

  writeFileSync(
    file,
    written([
      ...chatLines({ id, cwd, prompt: 'Start', reply: 'Started.', at: ago(3) }),
      takenInLine({ id, cwd, text: 'Hold on, use the walrus table', at: ago(2) }),
      ...skillLines({
        id,
        cwd,
        skill: 'ship',
        dir: '/x/ship',
        typed: true,
        args: 'only the narwhal branch',
        at: ago(1),
      }),
    ]),
  );

  const found = () =>
    oneRun(index, new Map([[id, file]]), async find => [
      await find('walrus', { who: 1 }),
      await find('narwhal', { who: 1 }),
      await find('started'),
    ]);

  assert.deepEqual(await found(), [1, 1, 1]);

  // as an index from before has it: the file read to its end, these words not in it
  const db = new DatabaseSync(index);

  db.exec(`DELETE FROM words WHERE rowid IN (SELECT said FROM texts WHERE text LIKE '%walrus%');
           UPDATE migrations SET version = 1 WHERE name = 'find'`);

  db.close();
  assert.deepEqual(await found(), [1, 1, 1], 'and what was in it is there once');
});

test('code is found as it is written, and what you pasted without its tags; an older index is read again', async () => {
  const dir = tmpDir('peix-find-');
  const file = join(dir, 'chat.jsonl');
  const index = join(dir, 'find.db');
  const id = randomUUID();

  writeFileSync(
    file,
    written(
      chatLines({
        id,
        cwd,
        prompt: 'What is this?\n\n<pasted_content id="a1">\nwalrus table\n</pasted_content id="a1">',
        reply:
          'It reads `src/**/*.mjs`, by **`handlers[name](event)`** and *`2 ** 10`*, or `` `hi ``:\n\n```js\nconst all = [...rows](1);\n// `narwhal` ** 2\n```\n\nwith a **bold** word and [a link](https://acme.test/okapi).',
        at: ago(1),
      }),
    ),
  );

  const words = {
    'reads src/**/*.mjs, by handlers[name](event) and 2 ** 10, or `hi:': 1,
    'all = [...rows](1);\n// `narwhal` ** 2': 1,
    'with a bold word and a link.': 1,
    okapi: 0,
    'walrus table': 1,
    pasted_content: 0,
  };

  const found = () =>
    oneRun(index, new Map([[id, file]]), async find => {
      const out = {};

      for (const word of Object.keys(words)) out[word] = await find(word);
      return out;
    });

  assert.deepEqual(await found(), words);
  const db = new DatabaseSync(index);

  db.exec(`DELETE FROM words; UPDATE migrations SET version = 3 WHERE name = 'find'`);
  db.close();
  assert.deepEqual(await found(), words);
});

test('an agent’s word to its chat, in an index from before it was known for one, is no longer yours', async () => {
  const dir = tmpDir('peix-find-');
  const file = join(dir, 'chat.jsonl');
  const index = join(dir, 'find.db');
  const id = randomUUID();
  const line = agentWordLine({ id, cwd, name: 'reviewer', text: 'A walrus.', at: ago(1) });

  writeFileSync(file, written([...chatLines({ id, cwd, prompt: 'A walrus?', reply: 'Asked.', at: ago(2) }), line]));

  const found = () =>
    oneRun(index, new Map([[id, file]]), async find => [
      await find('walrus', { who: 1 }),
      await find('walrus', { who: 2 }),
    ]);

  assert.deepEqual(await found(), [1, 1]);
  const db = new DatabaseSync(index);

  db.prepare(`UPDATE texts SET text = ? WHERE text = 'A walrus.'`).run(line.message.content);
  db.exec(`UPDATE said SET who = 1; UPDATE migrations SET version = 2 WHERE name = 'find'`);
  db.close();
  assert.deepEqual(await found(), [1, 1], 'your question is, still');
});
