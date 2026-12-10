// Chats that talk (2026-10-31, round XIV): what the board hands one chat from you or from another — a message sent to a
// chat, a handoff merged into a new one or folded into another, a branch of a chat — against the fake claude.
import './env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { defaultFixture, makeFixture, yesterday } from '../scripts/fixture.mjs';
import { handoffText } from '../server.mjs';

const chatOf = async (srv, id) => (await srv.api('api/sessions')).body.sessions.find(session => session.id === id);

/** The stream's `alert` events as they come, once its snapshot is in (reindex.test's). */
async function alerts(srv) {
  const res = await fetch(`${srv.url}events?key=${srv.key}`);

  assert.ok(res.ok, `the event stream: ${res.status}`);

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const got = [];
  const { promise: snapshot, resolve } = /** @type {PromiseWithResolvers<void>} */ (Promise.withResolvers());

  (async () => {
    let buf = '';

    for (;;) {
      const { value, done } = await reader.read();

      if (done) break;
      buf += dec.decode(value, { stream: true });
      let index;

      while ((index = buf.indexOf('\n\n')) >= 0) {
        const match = /^event: (\w+)\ndata: (.*)$/s.exec(buf.slice(0, index));

        buf = buf.slice(index + 2);
        if (match?.[1] === 'snapshot') resolve();
        if (match?.[1] === 'alert') got.push(JSON.parse(match[2]));
      }
    }
  })().catch(() => {});

  await snapshot;
  return { got, stop: () => reader.cancel().catch(() => {}) };
}

const linksOf = async (srv, id) => (await chatOf(srv, id))?.links || [];

/** Claude Code's recap, as this Mac's transcripts have it: a system line, its words in `content`. */
const awayLine = (id, cwd, text, at) => ({
  parentUuid: null,
  isSidechain: false,
  type: 'system',
  subtype: 'away_summary',
  content: text,
  timestamp: at.toISOString(),
  uuid: randomUUID(),
  isMeta: false,
  userType: 'external',
  entrypoint: 'cli',
  cwd,
  sessionId: id,
  version: 'fixture',
  gitBranch: 'main',
});

test("a handoff's words: each chat's title, folder and branch, PRs, what was asked, Claude Code's recap — and the last reply only when it came after", () => {
  const retryChat = {
    title: 'Retry declined payments',
    cwd: '~/acme/storefront',
    branch: 'fix/retry',
    prs: [{ url: 'https://github.com/acme/storefront/pull/482', state: 'open', title: 'Retry declined payments' }],
    first: 'make declined payments retry',
    last: 'and log each try',
    away: { text: 'Retries are in; the PR waits on review.', at: '2026-10-31T10:00:00Z' },
    reply: { text: 'Done — pushed.', at: '2026-10-31T09:00:00Z' },
    file: '~/.claude/projects/x/a.jsonl',
  };

  const queueChat = {
    title: 'Queue for invoice webhooks',
    cwd: '~/acme/billing-api',
    branch: null,
    prs: [],
    first: 'a queue for webhooks',
    last: 'a queue for webhooks',
    away: null,
    reply: { text: 'SQS it is.\nThe module is set up.', at: '2026-10-31T11:00:00Z' },
    file: null,
  };

  const text = handoffText([retryChat, queueChat]);

  assert.match(text, /^A handoff: 2 chats of mine, merged into this one/);

  assert.match(
    text,
    /## 1\. Retry declined payments\nFolder: ~\/acme\/storefront · branch fix\/retry\nPRs: https:\/\/github\.com\/acme\/storefront\/pull\/482 \(open\) — Retry declined payments/,
  );

  assert.match(text, /First asked: make declined payments retry\nLast asked: and log each try/);

  assert.match(
    text,
    /Where it stands — Claude Code's recap, 2026-10-31 \d\d:\d\d:\n> Retries are in; the PR waits on review\./,
  );

  assert.doesNotMatch(text, /Done — pushed/, 'a reply older than the recap says nothing the recap does not');

  assert.match(
    text,
    /## 2\. Queue for invoice webhooks\nFolder: ~\/acme\/billing-api\nLast asked: a queue for webhooks\nClaude's last reply, [\d-]+ [\d:]+:\n> SQS it is\.\n> The module is set up\./,
    'the same first and last words once; the reply quoted line by line',
  );

  assert.doesNotMatch(text, /First asked: a queue/);
  assert.match(text, /Its transcript, to read for more: ~\/\.claude\/projects\/x\/a\.jsonl/);
  assert.match(text, /then wait for what I ask next\.$/);

  assert.match(
    handoffText([queueChat], 'fold'),
    /^Another chat of mine, folded into this one[\s\S]*Take it in, then wait for what I ask next\.$/,
  );
});

test(
  'Merge: the handoff of two chats starts a new one under an id the board picked, its first prompt; both are tied to it, kept in the state file',
  { timeout: 40_000 },
  async () => {
    const dir = tmpDir('peix-fx-');
    const at = yesterday();

    const fx = makeFixture(dir, [
      {
        cwd: process.cwd(),
        at,
        title: 'Retry declined payments',
        prompt: 'make declined payments retry',
        reply: 'Retries are in.',
        lines: id => [
          awayLine(id, process.cwd(), 'The retries are in and the PR waits on review.', new Date(at.getTime() + 5000)),
        ],
      },
      {
        cwd: tmpdir(),
        at: new Date(at.getTime() + 1000),
        title: 'Queue for invoice webhooks',
        prompt: 'a queue for the webhooks',
        reply: 'SQS it is.',
      },
    ]);

    const [chatA, chatB] = fx.chats;
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });

    try {
      const handoff = await srv.api(`api/handoff?ids=${chatA.id},${chatB.id}`);

      assert.equal(handoff.status, 200, JSON.stringify(handoff.body));

      assert.match(
        handoff.body.text,
        /## 1\. Retry declined payments[\s\S]*Claude Code's recap[^\n]*:\n> The retries are in and the PR waits on review\.[\s\S]*## 2\. Queue for invoice webhooks[\s\S]*> SQS it is\./,
        handoff.body.text,
      );

      assert.deepEqual(
        handoff.body.chats.map(chat => chat.id),
        [chatA.id, chatB.id],
      );

      assert.equal(
        (await srv.api('api/handoff?ids=nope')).status,
        404,
        'a chat the board does not have is said, not skipped',
      );

      const started = await srv.post('api/terminals', {
        cwd: process.cwd(),
        cols: 90,
        rows: 24,
        prompt: handoff.body.text,
        from: [chatA.id, chatB.id],
      });

      assert.equal(started.status, 201, JSON.stringify(started.body));
      const id = started.body.sessionId;

      assert.match(id, /^[0-9a-f-]{36}$/);
      assert.equal(started.body.terminal.sessionId, id, "the drawer is the new chat's from its start");
      assert.ok(!srv.logText().includes('waits on review'), "the handoff is not the log's");

      assert.deepEqual(
        (await linksOf(srv, id)).map(link => [link.k, link.dir, link.id]).sort(),
        [
          ['merge', 'in', chatA.id],
          ['merge', 'in', chatB.id],
        ].sort(),
        'the new chat: merged from both',
      );

      assert.deepEqual(
        (await linksOf(srv, chatA.id)).map(link => [link.k, link.dir, link.id]),
        [['merge', 'out', id]],
        'each old one: merged into it',
      );

      const session = await waitFor(
        async () => {
          const chat = await chatOf(srv, id);

          return chat?.alive && chat.lastPrompt?.startsWith('A handoff: 2 chats') && chat;
        },
        { what: 'the new chat alive, the handoff its first prompt' },
      );

      assert.equal(session.terminal?.id, started.body.terminal.id);
      const st = JSON.parse(readFileSync(join(srv.dir, 'state.json'), 'utf8'));

      assert.deepEqual(
        st.links.map(link => [link.k, link.from, link.to]).sort(),
        [
          ['merge', chatA.id, id],
          ['merge', chatB.id, id],
        ].sort(),
        'kept in the state file',
      );

      // a restart reads them back
      await srv.restart();

      assert.deepEqual(
        (await linksOf(srv, chatB.id)).map(link => [link.k, link.dir, link.id]),
        [['merge', 'out', id]],
      );

      await srv.api(`api/terminals/${started.body.terminal.id}`, { method: 'DELETE' });
    } finally {
      await srv.stop();
    }
  },
);

test(
  'Fold: the tie from the chat folded to the one it went into, said both ways; none to itself or to a chat the board lacks',
  { timeout: 30_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const [chatA, chatB] = fx.chats;
    const srv = await startTestServer({ claudeDir: fx.dir });

    try {
      assert.equal((await srv.post(`api/sessions/${chatA.id}/fold`, { into: chatA.id })).status, 400);
      assert.equal((await srv.post(`api/sessions/${chatA.id}/fold`, { into: 'nope' })).status, 404);
      const folded = await srv.post(`api/sessions/${chatA.id}/fold`, { into: chatB.id });

      assert.equal(folded.status, 200, JSON.stringify(folded.body));

      assert.deepEqual(
        (await linksOf(srv, chatA.id)).map(link => [link.k, link.dir, link.id]),
        [['fold', 'out', chatB.id]],
      );

      assert.deepEqual(
        (await linksOf(srv, chatB.id)).map(link => [link.k, link.dir, link.id]),
        [['fold', 'in', chatA.id]],
      );

      const handoff = await srv.api(`api/handoff?kind=fold&ids=${chatA.id}`);

      assert.match(
        handoff.body.text,
        /^Another chat of mine, folded into this one[\s\S]*Two PRs mentioned[\s\S]*Take it in, then wait for what I ask next\.$/,
      );

      // a fold ticked plainly, as the page did before 2026-12-10: done for good from the next boot, its PRs forgotten
      await srv.post(`api/sessions/${chatA.id}/done`, { done: true });
      assert.equal((await chatOf(srv, chatA.id)).forGood, false, 'a plain tick, as given');
      await srv.restart();
      await waitFor(async () => (await chatOf(srv, chatA.id))?.done, { what: 'the folded chat back, done' });
      assert.equal((await chatOf(srv, chatA.id)).forGood, true, "the fold's own tick made one for good");
    } finally {
      await srv.stop();
    }
  },
);

test(
  "a branch's drawer follows a /resume of the chat it copied; one ended before its first word leaves nothing to resume or to name",
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const chat = fx.chats[1];
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });

    try {
      const branched = await srv.post(`api/sessions/${chat.id}/branch`, { cols: 90, rows: 24 });
      const id = branched.body.sessionId;
      const tid = branched.body.terminal.id;

      await waitFor(async () => (await chatOf(srv, id))?.alive, { what: 'the branch up' });
      const ws = new WebSocket(srv.ws(`api/terminals/${tid}/ws`));

      await new Promise(res => ws.addEventListener('open', res, { once: true }));
      ws.send(JSON.stringify({ t: 'in', d: 'a word of its own\r' }));

      await waitFor(
        async () =>
          (await chatOf(srv, id))?.lastPrompt === 'a word of its own' && (await chatOf(srv, id)).status === 'idle',
        { what: 'the branch answered' },
      );

      ws.send(JSON.stringify({ t: 'in', d: `/resume ${chat.id}\r` }));

      await waitFor(async () => (await chatOf(srv, chat.id))?.terminal?.id === tid, {
        what: 'the drawer on the chat it runs now',
      });

      const [orig, copy] = [await chatOf(srv, chat.id), await chatOf(srv, id)];

      assert.ok(orig.alive, 'the claude is on the chat it copied');
      assert.equal(copy.alive, false, 'and off the branch');
      assert.ok(!copy.terminal || copy.terminal.id !== tid, 'whose card no longer holds that drawer');
      ws.close();
      await srv.api(`api/terminals/${tid}`, { method: 'DELETE' });
      await waitFor(async () => !(await chatOf(srv, chat.id)).alive, { what: 'that claude ended' });

      // ---- a branch closed before a word ----
      const emptyBranch = await srv.post(`api/sessions/${chat.id}/branch`, { cols: 90, rows: 24 });

      assert.ok(
        (await linksOf(srv, chat.id)).some(link => link.id === emptyBranch.body.sessionId),
        'while it runs, the chat names it',
      );

      await waitFor(async () => (await chatOf(srv, emptyBranch.body.sessionId))?.alive, {
        what: 'the empty branch up',
      });

      await srv.api(`api/terminals/${emptyBranch.body.terminal.id}`, { method: 'DELETE' });

      await waitFor(
        async () => {
          const emptyChat = await chatOf(srv, emptyBranch.body.sessionId);

          return !emptyChat.alive && emptyChat.terminal?.exited != null;
        },
        { what: 'the empty branch ended' },
      );

      assert.ok(
        !(await linksOf(srv, chat.id)).some(link => link.id === emptyBranch.body.sessionId),
        'then there is no chat at that end to name',
      );

      const again = await srv.post(`api/sessions/${emptyBranch.body.sessionId}/terminal`, { cols: 90, rows: 24 });

      assert.equal(again.status, 409, 'and nothing to resume, said rather than a drawer that exits');
      assert.match(again.body.error, /nothing in it to resume/);
    } finally {
      await srv.stop();
    }
  },
);

test(
  'Branch: a copy in a drawer under an id the board picked — --fork-session — tied both ways; the chat it copied untouched, its copied past no news',
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });

    const chat = fx.chats[1];
    const was = readFileSync(chat.file, 'utf8');

    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });
    const alertFeed = await alerts(srv);

    try {
      const branched = await srv.post(`api/sessions/${chat.id}/branch`, { cols: 90, rows: 24 });

      assert.equal(branched.status, 201, JSON.stringify(branched.body));
      const id = branched.body.sessionId;

      assert.match(id, /^[0-9a-f-]{36}$/);
      assert.notEqual(id, chat.id);
      assert.equal(branched.body.terminal.sessionId, id, "the drawer is the copy's");
      assert.match(srv.logText(), new RegExp(`claude --resume ${chat.id} --fork-session --session-id ${id} in `));

      assert.deepEqual(
        (await linksOf(srv, id)).map(link => [link.k, link.dir, link.id]),
        [['branch', 'in', chat.id]],
        'the copy: branched from it',
      );

      assert.deepEqual(
        (await linksOf(srv, chat.id)).map(link => [link.k, link.dir, link.id]),
        [['branch', 'out', id]],
        'the chat: its branch',
      );

      assert.equal(
        (await chatOf(srv, id)).title,
        'Plain chat',
        'before a line of its own, the copy goes by the title of the chat it copied',
      );

      const copy = await waitFor(
        async () => {
          const branchChat = await chatOf(srv, id);

          return branchChat?.alive && branchChat;
        },
        { what: 'the copy alive' },
      );

      assert.equal(copy.terminal?.id, branched.body.terminal.id, 'its drawer is its own');
      assert.equal(copy.file, null, 'no transcript before its first word, as Claude Code writes a fork');
      const orig = await chatOf(srv, chat.id);

      assert.equal(orig.alive, false, 'the chat it copied is not resumed');
      assert.equal(orig.terminal, null, 'nor given the drawer');
      assert.equal(readFileSync(chat.file, 'utf8'), was, 'nor written to');
      await new Promise(res => setTimeout(res, 900)); // the alert debounce is 400 ms
      assert.deepEqual(alertFeed.got, [], 'the past it copied is no news');
      // a word in the copy is the copy's alone
      const ws = new WebSocket(srv.ws(`api/terminals/${branched.body.terminal.id}/ws`));

      await new Promise(res => ws.addEventListener('open', res, { once: true }));
      ws.send(JSON.stringify({ t: 'in', d: 'try it the other way\r' }));

      await waitFor(async () => (await chatOf(srv, id))?.lastPrompt === 'try it the other way', {
        what: 'the copy taking a word',
      });

      ws.close();

      const lines = readFileSync((await chatOf(srv, id)).file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line));

      assert.equal(
        lines.find(line => line.type === 'user').message.content[0]?.text ??
          lines.find(line => line.type === 'user').message.content,
        'what day is it?',
        'its file begins with the past it copied',
      );

      assert.equal((await chatOf(srv, chat.id)).lastPrompt, 'what day is it?');
      assert.equal(readFileSync(chat.file, 'utf8'), was);
      await waitFor(() => alertFeed.got.length, { what: "the copy's own reply, news" });

      assert.deepEqual(
        alertFeed.got.map(alert => [alert.kind, alert.sessionId]),
        [['reply', id]],
      );

      await srv.api(`api/terminals/${branched.body.terminal.id}`, { method: 'DELETE' });
    } finally {
      alertFeed.stop();
      await srv.stop();
    }
  },
);

test(
  'Send to…: a chat with no process resumes with your words as its first prompt — never logged — and one with a drawer is not handed them again',
  { timeout: 40_000 },
  async () => {
    const fx = defaultFixture(tmpDir('peix-fx-'), { cwdA: process.cwd(), cwdB: tmpdir() });
    const chat = fx.chats[1];
    const srv = await startTestServer({ claudeDir: fx.dir, fake: true });

    try {
      const resumed = await srv.post(`api/sessions/${chat.id}/terminal`, {
        cols: 100,
        rows: 30,
        prompt: 'carry on\r\nwith the\x1b[Z queue\x07',
      }); // a control character is nobody's to send (2026-11-06)

      assert.equal(resumed.status, 201, JSON.stringify(resumed.body));
      assert.equal(resumed.body.prompted, true, 'the words went in with the resume');

      await waitFor(() => readFileSync(chat.file, 'utf8').includes(JSON.stringify('carry on\nwith the[Z queue')), {
        what: 'the prompt in its transcript, as written but its control characters',
      });

      await waitFor(async () => (await chatOf(srv, chat.id))?.lastReply?.includes('You said: carry on'), {
        what: 'its Claude answering it',
      });

      assert.doesNotMatch(srv.logText(), /with the queue/, "the words are not the log's");
      assert.match(srv.logText(), /--resume \S+ -- <a prompt of yours>/, 'the log says a prompt went in');
      // the drawer is there now: the route answers with it and hands it nothing — the page types the words in instead
      const again = await srv.post(`api/sessions/${chat.id}/terminal`, { cols: 100, rows: 30, prompt: 'twice?' });

      assert.equal(again.status, 200);
      assert.equal(again.body.prompted, false);
      assert.equal(again.body.terminal.id, resumed.body.terminal.id);
      await srv.api(`api/terminals/${resumed.body.terminal.id}`, { method: 'DELETE' });
    } finally {
      await srv.stop();
    }
  },
);
