// The tokens' scan against everything that can happen while it runs (2026-12-01, the review): Forget… pressed, the
// tokens turned off and on, the models turned on, a reply written and its file's poll — each a scan that took over, or
// a file read at the scan's end, never counts lost behind a scan that said it was done. And a chat's copy, read after
// the chat.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, tmpDir, waitFor } from '../lib/testserver.mjs';

const {
  closeDb,
  forgetTokens,
  initTokenStore,
  migrate,
  openDb,
  scanTokens,
  setTracking,
  stmt,
  tallyTokens,
  tokensSince,
  tokensTouched,
  trackingChanged,
} = await import('../server.mjs');

const slug = join(process.env.CLAUDE_DIR, 'projects', '-tmp-scan');
const ids = [1, 2, 3].map(num => `aaaaaaaa-0000-0000-0000-00000000000${num}`);

const line = (id, output) =>
  `${JSON.stringify({
    type: 'assistant',
    timestamp: new Date().toISOString(),
    message: {
      id,
      model: 'm',
      usage: { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: output },
    },
  })}\n`;

const { TOKEN_STEPS, tokensKept } = await import('../server/tokens.mjs');

const output = () => Object.values(tokensSince(0).chats).reduce((sum, counts) => sum + counts[3], 0);
const done = () => waitFor(() => tokensSince(0).ready, { what: 'the scan done', timeout: 5000 });

async function fresh() {
  closeDb();
  mkdirSync(slug, { recursive: true });
  ids.forEach((id, index) => writeFileSync(join(slug, `${id}.jsonl`), line(`m${index}`, 10)));
  assert.equal(await openDb(join(tmpDir('peix-scan-'), 'board.db')), true);
  initTokenStore();
  setTracking({ tokens: true });
}

test('Forget… while the scan runs: a scan of its own reads everything again', async () => {
  await fresh();
  scanTokens(); // the first file now, the rest a file a turn
  forgetTokens();
  await done();
  assert.equal(output(), 30, 'three files of 10');
});

test('the tokens off and on while the scan runs: the new scan reads everything', async () => {
  await fresh();
  scanTokens();
  setTracking({});
  trackingChanged({ tokens: true });
  setTracking({ tokens: true });
  trackingChanged({ tokens: false });
  await done();
  assert.equal(output(), 30);
});

test('the models turned on while the scan runs: the files it had passed read again, each reply counted once', async () => {
  await fresh();
  scanTokens(); // the first file read now, before the switch: no model
  setTracking({ tokens: true, model: true });
  trackingChanged({ tokens: true });
  await done();
  assert.equal(output(), 30, 'counted once');
  assert.deepEqual([tokensKept().replies, tokensKept().models], [3, 3], 'the first file given its model too');
});

test("a reply written while the scan runs, its file's poll during it: read at the scan's end", async () => {
  await fresh();
  scanTokens(); // the first file read as it stood
  appendFileSync(join(slug, `${ids[0]}.jsonl`), line('m-late', 100));
  tokensTouched(`-tmp-scan/${ids[0]}.jsonl`);
  tallyTokens(); // the registry's poll, mid-scan: leaves it to the scan
  await done();
  assert.equal(output(), 130, 'the late reply in, with no poll after');
  closeDb();
});

test("a copy of a chat (/branch, /fork) holds the chat's replies under their ids: read first, the chat's stay its own", async context => {
  closeDb();
  const dir = join(process.env.CLAUDE_DIR, 'projects', '-tmp-copies');
  // the copy's name first, so a scan in the folder's order reads it first wherever that is by name
  const [copy, chat] = ['bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002'];

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${chat}.jsonl`), line('m-asked', 10));
  await sleep(20); // born after it
  writeFileSync(join(dir, `${copy}.jsonl`), line('m-asked', 10) + line('m-copy', 5));

  if (!statSync(join(dir, `${chat}.jsonl`)).birthtimeMs) {
    context.skip('no birth times on this filesystem');
    return;
  }

  assert.equal(await openDb(join(tmpDir('peix-scan-'), 'board.db')), true);
  initTokenStore();
  setTracking({ tokens: true });
  scanTokens();
  await done();

  const { chats } = tokensSince(0);

  assert.deepEqual(
    [chats[chat], chats[copy]],
    [
      [1, 0, 0, 10],
      [1, 0, 0, 5],
    ],
    'the reply asked in the chat is its own; the copy has only what it said since',
  );

  closeDb();
});

test('read positions kept by path, as the first tables had them (2026-12-03): dropped, each file read again, counted once', async () => {
  closeDb();
  mkdirSync(slug, { recursive: true });
  ids.forEach((id, index) => writeFileSync(join(slug, `${id}.jsonl`), line(`m${index}`, 10)));
  assert.equal(await openDb(join(tmpDir('peix-scan-'), 'board.db')), true);
  migrate('tokens', TOKEN_STEPS.slice(0, 1)); // the first version: every reply counted, every file read to its end

  ids.forEach((id, index) => {
    const rel = `-tmp-scan/${id}.jsonl`;
    const { size } = statSync(join(slug, `${id}.jsonl`));

    stmt(
      'INSERT INTO replies (id, chat, at, input, cache_write, cache_read, output) VALUES (?, ?, ?, 1, 0, 0, 10)',
    ).run(`m${index}`, id, Date.now());

    stmt('INSERT INTO transcript_reads (path, offset, size) VALUES (?, ?, ?)').run(rel, size, size);
  });

  initTokenStore(); // the step after: the positions by key
  setTracking({ tokens: true });
  scanTokens();
  await done();
  const { chats } = tokensSince(0);

  assert.deepEqual(
    ids.map(id => chats[id]?.[3]),
    [10, 10, 10],
    'read again from the start, each reply once',
  );

  const keys = stmt('SELECT file FROM transcript_reads').all();

  assert.ok(keys.length >= ids.length, 'a position a file');
  assert.ok(!keys.some(row => /tmp-|\.jsonl/.test(row.file)), `no folder or file name in a key: ${keys[0]?.file}`);
  closeDb();
});

test('a transcript past a slice is read a slice a turn (2026-12-03), a line longer than a slice whole', async () => {
  closeDb();
  const dir = join(process.env.CLAUDE_DIR, 'projects', '-tmp-big');
  const chat = 'cccccccc-0000-0000-0000-000000000001';
  const pad = 'x'.repeat(100_000);

  const padded = (id, output, more = pad) =>
    `${JSON.stringify({
      type: 'assistant',
      timestamp: new Date().toISOString(),
      message: {
        id,
        model: 'm',
        content: [{ type: 'text', text: more }],
        usage: { input_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: output },
      },
    })}\n`;

  mkdirSync(dir, { recursive: true });
  const lines = Array.from({ length: 200 }, (_, index) => padded(`big-${index}`, 1)); // 20 MB, past two slices

  writeFileSync(join(dir, `${chat}.jsonl`), lines.join('') + padded('huge', 1000, 'y'.repeat(9_000_000)));
  assert.equal(await openDb(join(tmpDir('peix-scan-'), 'board.db')), true);
  initTokenStore();
  setTracking({ tokens: true });
  scanTokens();
  const seen = new Set();

  while (!tokensSince(0).ready) {
    seen.add(tokensSince(0).chats[chat]?.[3] ?? 0);
    await new Promise(resolve => setImmediate(resolve));
  }

  assert.equal(tokensSince(0).chats[chat][3], 1200, 'every reply, the 9 MB line too');

  assert.ok(
    [...seen].some(count => count > 0 && count < 1200),
    `read in more than one turn: ${[...seen]}`,
  );

  closeDb();
});
