// Give to Claude (chat/give.js; plugins' handle.giveToChat, API 12): a sheet with the very text, yours to change, typed
// into a chat's claude at your press and never sent. Against the fake claude: a chat that runs nowhere is resumed, the
// words sit on its prompt line, unsent, and the keys are there; what doesn't show in the text is written out, in the
// sheet and in what is typed, pasted into it too, and an emoji of several parts is left whole; Esc drops it and types
// nothing; after a draft of yours it stands apart from it; while the chat asks you something nothing is typed, the sheet
// says so and stays, and giving up then is a rejection in words; one text at a time; past what Claude is given at once
// there is no press.
export const meta = { server: true, fake: true, fixture: 'auto' };

export default async function (ctx) {
  const out = {};
  const [one] = ctx.fixture.chats;
  const id = JSON.stringify(one.id);

  await ctx.evaluate(`window.acmeNotes = window.peix.ext.register('acme-notes', {})`);

  // the answer of the last one asked: a sheet dropped answers a frame late
  const give = given =>
    ctx.evaluate(`(() => {
      const turn = (window.__turn = (window.__turn || 0) + 1), say = how => turn === window.__turn && (window.__given = how);
      window.__given = null;
      window.acmeNotes.giveToChat(${id}, ${JSON.stringify(given)}).then(value => say({ value }), error => say({ error: error.message }));
    })()`);

  const answer = () => ctx.waitFor(`window.__given`, { what: 'its answer' }).then(() => ctx.evaluate(`window.__given`));

  const sheet = () =>
    ctx.evaluate(`({
      open: document.querySelector('#give').open,
      title: document.querySelector('#giveT').textContent,
      text: document.querySelector('#giveText').value,
      say: document.querySelector('#giveSay').textContent,
      off: document.querySelector('#giveGo').disabled,
      keys: document.activeElement.id,
    })`);

  const press = (key, code, modifiers = 0) =>
    ['rawKeyDown', 'keyUp'].reduce(
      (before, type) =>
        before.then(() =>
          ctx.send('Input.dispatchKeyEvent', {
            type,
            key,
            code,
            modifiers,
            windowsVirtualKeyCode: { Enter: 13, Escape: 27 }[key],
          }),
        ),
      Promise.resolve(),
    );

  const prompts = () =>
    ctx.evaluate(
      `fetch('/api/sessions/${one.id}/messages', { headers: { 'x-peix-key': window.PEIX_KEY } }).then(r => r.json()).then(d => (d.entries || []).filter(e => e.role === 'user' && e.kind === 'text').length)`,
    );

  const before = await prompts();

  // ---- dropped: nothing starts, nothing is typed
  await give({ title: 'Two rows', text: 'one\r\ntwo' });
  out.sheet = await sheet();

  ctx.assert.deepEqual(out.sheet, {
    open: true,
    title: 'Give to Claude Two rows',
    text: 'one\ntwo\n',
    say: '',
    off: false,
    keys: 'giveText',
  });

  await give({ text: 'another' });
  ctx.assert.match((await answer()).error, /^giveToChat: another text is waiting/);
  await press('Escape', 'Escape');
  ctx.assert.equal((await sheet()).open, false);
  ctx.assert.equal((await ctx.server.terminals()).length, 0, 'no claude started');

  // ---- what doesn't show is written out; an emoji's own joins are its own
  await give({
    title: 'Lines 42–43 of totals.js',
    text: 'const total =\u200b sum(\u202elines); // \u{1f469}\u200d\u{1f4bb} \u2764\ufe0f\ufe0f 1\ufe0f\u20e3\nreturn total;',
  });

  out.marked = await sheet();

  ctx.assert.equal(
    out.marked.text,
    'const total =⟨U+200B⟩ sum(⟨U+202E⟩lines); // \u{1f469}\u200d\u{1f4bb} \u2764\ufe0f⟨U+FE0F⟩ 1\ufe0f\u20e3\nreturn total;\n',
  );

  ctx.assert.equal(out.marked.say, '3 characters that don’t show are written out, as ⟨U+202E⟩');
  await ctx.settle();
  await ctx.shot('light');

  await ctx.evaluate(`(() => {
    const area = document.querySelector('#giveText');
    area.setSelectionRange(area.value.length, area.value.length);
    document.execCommand('insertText', false, ' pasted\u2066 end');
  })()`);

  ctx.assert.match((await sheet()).text, /return total;\n pasted⟨U\+2066⟩ end$/);

  // ---- ⌘⏎: its claude resumed, the words typed and not sent, the keys there
  await press('Enter', 'Enter', 4);
  ctx.assert.deepEqual(await answer(), { value: true });
  ctx.assert.equal((await sheet()).open, false);

  await ctx.waitFor(`(window.peix.screen() || []).join(' ').includes('pasted⟨U+2066⟩ end')`, {
    what: 'the words on its prompt line',
  });

  ctx.assert.match((await ctx.screen()).join('\n'), /const total =⟨U\+200B⟩ sum\(⟨U\+202E⟩lines\)/);

  await ctx.waitFor(`document.activeElement?.closest('#termBody')`, { what: "the keys in its Claude's prompt" });
  await ctx.sleep(1200); // sent, it would be a prompt of the chat by now
  ctx.assert.equal(await prompts(), before, 'never sent');

  // ---- values you have before you go with no sheet: each whole on screen, nothing in the text that doesn't show
  const seen = (text, shows, style = '') =>
    ctx.evaluate(`(() => {
      const turn = (window.__turn = (window.__turn || 0) + 1), say = how => turn === window.__turn && (window.__given = how);
      window.__given = null;
      document.querySelector('#cells')?.remove();
      const box = document.createElement('div');
      box.id = 'cells';
      box.style = 'position:fixed;left:300px;top:200px;z-index:99;background:#fff;color:#000;${style}';
      box.innerHTML = '<div style="overflow:hidden;white-space:nowrap">' + ${JSON.stringify(shows)} + '</div>';
      document.body.append(box);
      window.acmeNotes.giveToChat(${id}, { text: ${JSON.stringify(text)}, seen: [[box.firstChild, 'pending']] }).then(value => say({ value }), error => say({ error: error.message }));
    })()`);

  const typed = words =>
    ctx.waitFor(`(window.peix.screen() || []).join(' ').includes(${JSON.stringify(words)})`, { what: words });

  await seen('state: pending', 'pending');
  ctx.assert.deepEqual(await answer(), { value: true });
  ctx.assert.equal((await sheet()).open, false, 'no sheet');
  await typed('state: pending');

  for (const [why, ...given] of [
    ['shown short', 'it is pending', 'pend…'],
    ['cut by its box', 'it is pending', 'pending', 'width:20px'],
    ['past the edge', 'it is pending', 'pending', 'left:-20px'],
    ['a character that doesn’t show', 'it is\u200b pending', 'pending'],
  ]) {
    await seen(...given);
    await ctx.waitFor(`document.querySelector('#give').open`, { what: `the sheet: ${why}` });
    await press('Escape', 'Escape');
    ctx.assert.deepEqual(await answer(), { value: false }, why);
  }

  await ctx.evaluate(`document.querySelector('#cells').remove()`);

  // ---- after a draft of yours: apart from it, or Claude Code takes the path for the end of a word
  const line = words => `(window.peix.screen(0) || []).some(row => row.includes(${JSON.stringify(words)}))`;

  await ctx.evaluate(`window.peix.xt(0).input('\\r')`);
  for (let left = 50; left && (await prompts()) === before; left--) await ctx.sleep(100);
  ctx.assert.equal(await prompts(), before + 1, 'sent, by you');
  await ctx.evaluate(`window.peix.xt(0).input('why is this so')`);
  await ctx.waitFor(line('why is this so'), { what: 'a draft' });
  await give({ text: '@src/totals.js' });
  await press('Enter', 'Enter', 4);
  ctx.assert.deepEqual(await answer(), { value: true });
  await ctx.waitFor(line('why is this so @src/totals.js'), { what: 'the path, a space before it' });

  // ---- a long one, whole; a longer one, no press
  const rows = Array.from({ length: 300 }, (_, index) => `row ${index} ${'x'.repeat(40)}`).join('\n');

  await ctx.key('Escape');
  await give({ text: rows });
  await ctx.evaluate(`document.querySelector('#giveGo').click()`);
  ctx.assert.deepEqual(await answer(), { value: true });
  await ctx.waitFor(`(window.peix.screen() || []).join(' ').includes('row 299 x')`, { what: 'the last of 300 lines' });

  await give({ title: 'A log', text: rows + rows });
  out.long = await sheet();
  ctx.assert.match(out.long.say, /^29,179 characters, 9,179 more than Claude is given at once/);
  ctx.assert.equal(out.long.off, true);
  await press('Enter', 'Enter', 4);
  ctx.assert.equal((await sheet()).open, true, 'nothing goes');
  await ctx.evaluate(`document.documentElement.dataset.theme = 'dark'`);
  await ctx.settle();
  await ctx.shot('dark');
  await press('Escape', 'Escape');
  ctx.assert.deepEqual(await answer(), { value: false });

  // ---- it asks you: nothing is typed, the sheet says why and stays, and giving up is a rejection in words
  await ctx.evaluate(`window.peix.xt(0).input('\\r')`); // what was given is sent, by you
  await ctx.sleep(1500);
  await ctx.openChat(one.id);
  await ctx.type('/permission');

  await ctx.waitFor(`window.peix.session(${id})?.status === 'needs-input'`, { what: 'the chat asking' });
  await give({ text: 'an answer it must not take' });
  ctx.assert.match((await sheet()).say, /answer it first/);
  await press('Enter', 'Enter', 4);
  await ctx.sleep(500);
  out.asked = await sheet();
  ctx.assert.equal(out.asked.open, true, 'the text is kept');
  ctx.assert.match(out.asked.say, /answer it first/);
  ctx.assert.ok(!(await ctx.screen()).some(line => line.includes('must not take')), 'nothing reached the dialog');

  await ctx.send('Emulation.setDeviceMetricsOverride', {
    width: 520,
    height: 760,
    deviceScaleFactor: 2,
    mobile: false,
  });

  await ctx.settle();
  await ctx.shot('narrow');
  await press('Escape', 'Escape');
  ctx.assert.match((await answer()).error, /^giveToChat: it is asking you something/);
  return out;
}
