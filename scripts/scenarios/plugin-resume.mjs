// A chat resumed here for a plugin (API 6, `handle.resumeChat`): one that runs nowhere gets a drawer as the board's
// Resume starts it, the promise resolving once its claude is up and waits on nothing — so typeInChat types into it next
// —, nothing sent and the chat not opened. Against the fake claude: refused for a chat not on the board, one asking
// you, one running in another terminal (a stand-in process in the registry); one already here resolves as it is.
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { procStartOf } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const [one, two] = ctx.fixture.chats;

  await ctx.evaluate(`window.acmeNotes = window.peix.ext.register('acme-notes', {})`);

  const call = (what, ...args) =>
    ctx
      .evaluate(
        `window.acmeNotes.${what}(${args.map(arg => JSON.stringify(arg)).join(', ')}).then(value => JSON.stringify({ value: value ?? null }), error => JSON.stringify({ error: error.message }))`,
      )
      .then(JSON.parse);

  const prompts = id =>
    ctx
      .evaluate(
        `fetch('/api/sessions/${id}/messages', { headers: { 'x-peix-key': window.PEIX_KEY } }).then(r => r.json()).then(d => JSON.stringify((d.entries || []).filter(e => e.role === 'user' && e.kind === 'text').map(e => e.text)))`,
      )
      .then(JSON.parse);

  out.unknown = await call('resumeChat', 'no-such-chat');
  ctx.assert.match(out.unknown.error || '', /not on the board/);

  // a chat that runs nowhere: a drawer here, resumed, and the words typed after it
  const before = (await prompts(one.id)).length;

  out.resumed = await call('resumeChat', one.id);
  ctx.assert.equal(out.resumed.value?.resumed, true, JSON.stringify(out.resumed));
  ctx.assert.notEqual(await ctx.evaluate('window.peix.state().current'), one.id, 'the chat not opened');
  const drawers = (await ctx.server.terminals()).filter(term => term.sessionId === one.id);

  ctx.assert.deepEqual(
    drawers.map(term => [term.id, term.resume]),
    [[out.resumed.value.terminal, true]],
    'one drawer, a resume',
  );

  ctx.assert.equal(await ctx.evaluate(`window.peix.session(${JSON.stringify(one.id)})?.alive`), true, 'its claude up');
  out.typed = await call('typeInChat', one.id, 'deploy acme-dev');
  ctx.assert.equal(out.typed.error, undefined, 'typed into it at once');
  out.again = await call('resumeChat', one.id);
  ctx.assert.deepEqual(out.again.value, { terminal: out.resumed.value.terminal, resumed: false }, 'already here');

  await ctx.openChat(one.id);

  await ctx.waitFor(`(window.peix.screen() || []).join(' ').includes('deploy acme-dev')`, {
    what: 'the words on its prompt line',
  });

  await ctx.settle();
  await ctx.shot('resumed');
  await ctx.sleep(1500); // sent, it would be a prompt of the chat by now
  ctx.assert.equal((await prompts(one.id)).length, before, 'nothing sent');

  // asking you: refused
  await ctx.type('\x15/permission'); // the words cleared first, then a dialog of the fake's

  await ctx.waitFor(`window.peix.session(${JSON.stringify(one.id)})?.status === 'needs-input'`, {
    what: 'the chat asking',
  });

  out.asking = await call('resumeChat', one.id);
  ctx.assert.match(out.asking.error || '', /answer it first/, 'refused while it asks');
  await ctx.type('2'); // its No

  // running in another terminal: a process of the registry's, not the board's — refused, and nothing started
  const other = spawn('/bin/sleep', ['120'], { stdio: 'ignore' });
  const entry = join(ctx.fixture.dir, 'sessions', `${other.pid}.json`);

  try {
    writeFileSync(
      entry,
      JSON.stringify({
        pid: other.pid,
        procStart: procStartOf(other.pid),
        sessionId: two.id,
        cwd: two.cwd,
        startedAt: Date.now(),
        version: 'fixture',
        kind: 'interactive',
        entrypoint: 'cli',
        pidDomain: process.platform,
      }),
    );

    await ctx.waitFor(`window.peix.session(${JSON.stringify(two.id)})?.alive === true`, {
      what: 'the other chat live elsewhere',
    });

    out.elsewhere = await call('resumeChat', two.id);
    ctx.assert.match(out.elsewhere.error || '', /runs in another terminal/);

    ctx.assert.equal(
      (await ctx.server.terminals()).filter(term => term.sessionId === two.id).length,
      0,
      'no drawer for it',
    );
  } finally {
    rmSync(entry, { force: true });
    other.kill();
  }

  return out;
}
