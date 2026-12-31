// What Done or a delete would end that the card cannot show (2026-12-31), asked of the chat's drawers at the press: words of
// yours typed and not sent, a command at work in a zsh of the chat. The ✓ names it and asks once more, nothing ended till
// then, from the card as from the header; with nothing there, one press. A command from before a /clear, known by the
// registry's word alone, is named as well.
import { spawn } from 'node:child_process';
import { makeFixture } from '../fixture.mjs';

export const meta = { server: true, fake: true, fixture: 'auto', prefs: { lanesShut: [] } };
const sid = JSON.stringify;

export default async function (ctx) {
  const out = {};
  const sleeper = spawn('sleep', ['300'], { stdio: 'ignore' });

  try {
    const cwd = ctx.fixture.chats[0].cwd;

    const {
      chats: [words, build, cleared],
    } = makeFixture(ctx.fixture.dir, [
      { cwd, title: 'Half a message', prompt: 'a', reply: 'Done.' },
      { cwd, title: 'A build in its zsh', prompt: 'b', reply: 'Done.' },
      {
        cwd,
        title: 'After a clear',
        prompt: 'c',
        reply: 'Done.',
        live: { pid: sleeper.pid, startedAt: Date.now() - 60_000, status: 'shell' },
      },
    ]);

    await ctx.reload();
    const card = id => `document.querySelector('#slist > .card[data-id=${sid(id)}]')`;
    const act = id => `${card(id)}?.querySelector('.act')`;
    const session = id => ctx.peix(`session(${sid(id)})`);
    const armed = id => `(b => !!b?.matches('.armed') && b.querySelector('.aw').textContent)(${act(id)})`;

    await ctx.waitFor(`!!${card(words.id)} && !!${card(build.id)} && !!${card(cleared.id)}`, { what: 'the cards' });

    const start = async (id, kind) => {
      const made = await ctx.server.api(`/api/sessions/${id}/${kind}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ cols: 120, rows: 24 }),
      });

      ctx.assert.equal(made.status, 201, JSON.stringify(made.body));
      return made.body.terminal.id;
    };

    const keys = (term, input) =>
      ctx.evaluate(`new Promise(res => {
        const ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/api/terminals/${term}/ws?key=' + encodeURIComponent(window.PEIX_KEY));
        ws.onopen = () => { ws.send(JSON.stringify({ t: 'in', d: ${sid(input)} })); setTimeout(() => { ws.close(); res(true); }, 300); };
      })`);

    const ends = async id => (await ctx.server.api(`/api/sessions/${id}/ends`)).body;

    const until = async (what, id, test) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (test(await ends(id))) return;
        await ctx.sleep(100);
      }

      ctx.assert.fail(`${what}: ${JSON.stringify(await ends(id))}`);
    };

    // ---- words typed and not sent: named, and still there after the first press ----
    const drawer = await start(words.id, 'terminal');

    await ctx.waitFor(`window.peix.session(${sid(words.id)})?.live?.status === 'idle'`, { what: 'its Claude' });
    await keys(drawer, 'half a message');
    await until('the draft', words.id, said => said.draft);
    await ctx.evaluate(`${act(words.id)}.click()`);
    await ctx.waitFor(`${armed(words.id)} === 'ends a draft of yours'`, { what: 'the ✓ naming the draft' });
    await ctx.settle();
    await ctx.shot('1-draft');
    ctx.assert.equal((await session(words.id)).done, false, 'one press ticks nothing');

    // ---- …the ✕ too, over the same card ----
    await ctx.evaluate(
      `${act(words.id)}.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }))`,
    );

    await ctx.waitFor(`${act(words.id)}.matches('.del') && ${armed(words.id)} === 'ends a draft of yours'`, {
      what: 'the ✕ naming it',
    });

    ctx.assert.equal((await session(words.id)).removed, false);

    // ---- the prompt empty again: one press, as ever ----
    await keys(drawer, '\x15');
    await until('no draft', words.id, said => !said.draft);

    await ctx.waitFor(`!${act(words.id)}.matches('.armed')`, { timeout: 8000, what: 'the second ask let go' });
    await ctx.evaluate(`${act(words.id)}.click()`);
    await ctx.waitFor(`window.peix.session(${sid(words.id)}).done`, { what: 'done at one press' });

    // ---- a command at work in a zsh: named in the header's note; the second press ends it ----
    await ctx.openChat(build.id);
    const zsh = await start(build.id, 'shell');

    await until('its zsh up', build.id, said => !said.runs.length);
    await keys(zsh, 'sleep 299\r');
    await until('the command', build.id, said => said.runs.includes('sleep'));
    await ctx.waitFor(`window.peix.session(${sid(build.id)}).shells.length === 1`, { what: 'its zsh, on the page' });
    await ctx.evaluate(`document.querySelector('#doneBtn').click()`);

    await ctx.waitFor(
      `/^Done ends sleep in its \\w+\\. Tick it again/.test(document.querySelector('.note')?.textContent)`,
      {
        what: 'the note naming it',
      },
    );

    out.tip = await ctx.evaluate(`(b => b.dataset.tip ?? b.title)(document.querySelector('#doneBtn'))`);
    ctx.assert.match(out.tip, /it ends sleep in its \w+, so it asks once more/);
    ctx.assert.equal((await session(build.id)).done, false);
    await ctx.evaluate(`document.querySelector('#doneBtn').click()`);
    await ctx.waitFor(`window.peix.session(${sid(build.id)}).done`, { what: 'done at the second' });

    // ---- a command a /clear left to the claude: said without asking anybody ----
    out.cleared = await ctx.evaluate(`(b => b.dataset.tip ?? b.title)(${act(cleared.id)})`);
    ctx.assert.match(out.cleared, /it ends a command of its own, so it asks once more/);
    return out;
  } finally {
    sleeper.kill();
  }
}
