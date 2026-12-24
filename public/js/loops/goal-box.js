// ---- a loop said in words (2026-12-14): New loop, and a goal loop's Edit ---------------------------------------------
// One box: what should it keep doing? The templates fill it, their blanks to type over (⇥ goes to the next). Claude
// reads it once and the page says what it understood — where it looks, what a round does, what it asks, when it ends —
// and only then is there a Start. What is missing is said as a question. By hand, the same loop is its fields: an exact
// cron, a folder, an effort; a loop that has no goal — a command, a prompt on a clock — is the composer's (composer.js).
const LG_BLANK = /\[(.+?)\]/g;
const LG_PR = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;

/** Open the box: new, or a goal loop of yours to change. */
function lgBox(loop = null, say = '') {
  const { id, name, goal, args, cwd, when, night, perDay, say: yours } = loop || {};

  lp.compose = null;

  lp.box = (!loop && !say && lp.boxKept) || {
    id: id || null,
    say: loop ? loop.work.say : say,
    tpl: null,
    blanks: [],
    read: loop
      ? {
          draft: { name, do: 'goal', goal, args, cwd, when, night, perDay, say: yours },
          facts: loop.work.facts,
          means: loop.work.means,
          words: when?.cron ? loop.words : '',
          night,
          missing: '',
        }
      : null,
    readSay: loop ? loop.work.say : '',
    reading: false,
    hand: !!loop,
    busy: '',
    error: '',
    handRead: null, // a field's read under way (lgHandChanged)
  };

  lp.boxKept = null;

  if (!lp.on) lpOpen(id || LG_ALL);
  else lpDraw();
  $('#lgSay')?.focus();
}

/** The box gives the page to something else: a new loop's words are there again at the next New loop. */
function lgBoxAside() {
  if (lp.box && !lp.box.id && lp.box.say.trim()) lp.boxKept = lp.box;
  lp.box = null;
}

function lgBoxClose() {
  lp.box = null;
  lpDraw();
}

/** Whether what was understood is of the words as they stand. */
const lgFresh = box => !!box.read && box.readSay === box.say.trim();

/** One PR by its address, to review: read at once, since no claude is asked for that. */
const lgFree = say => {
  const urls = new Set(say.match(LG_PR) || []);

  return urls.size === 1 && /\breview\b/i.test(say) && !/slack|ping|#\w/i.test(say.replace(LG_PR, ''));
};

const LG_HAND = {
  pr: ['url', 'effort', 'asks'],
  repo: ['repo', 'effort', 'asks'],
  slack: ['who', 'effort', 'asks', 'cron'],
  env: ['cwd', 'cron'],
  errors: ['who', 'cwd', 'cron'],
  chase: ['url', 'who', 'every', 'most'],
  mine: ['repo'],
  rebase: ['repo', 'asks'],
  threads: ['who', 'cwd', 'cron'],
};

const lgInput = (key, label, value, more = '') =>
  `<label><span>${label}</span><input data-h="${key}" value="${esc(String(value ?? ''))}" spellcheck="false" autocomplete="off"${more}></label>`;

const lgPick = (key, label, value, options) =>
  `<label><span>${label}</span><select data-h="${key}">${options.map(([id, words]) => `<option value="${esc(id)}"${id === value ? ' selected' : ''}>${esc(words)}</option>`).join('')}</select></label>`;

/** The same loop as its fields: what its kind has, its name first. */
function lgHandHtml(box) {
  const { draft, words } = box.read;
  const args = draft.args || {};
  const folders = lcFolders(draft.cwd).map(cwd => [cwd, folderName(cwd)]);

  const field = {
    url: () => lgInput('url', 'PR', args.url, ' type="url" placeholder="https://github.com/owner/repo/pull/1"'),
    repo: () =>
      lgInput(
        'repo',
        'Repo',
        args.repo,
        ` placeholder="${/^(?:mine|rebase)$/.test(draft.goal) ? 'every repo' : 'owner/name'}"`,
      ),
    effort: () =>
      lgPick(
        'effort',
        'Effort',
        args.effort || 'xhigh',
        ['low', 'medium', 'high', 'xhigh', 'max'].map(one => [one, one]),
      ),
    // a review's: before it posts, or only before it approves, or only when it needs you — the server's words for each
    asks: () =>
      lgPick(
        'asks',
        'Asks you',
        args.asks || 'post',
        lp.data?.templates.find(one => one.id === draft.goal)?.asks || [['post', 'Before it posts']],
      ),
    cwd: () =>
      lgPick('cwd', 'Folder', draft.cwd || '', [
        ...(draft.cwd && draft.goal === 'env' ? [] : [['', 'none']]),
        ...folders,
      ]),
    cron: () =>
      `${lgInput('cron', 'Cron', draft.when?.cron, ' class="mono" placeholder="0 9 * * 1-5"')}${words ? `<small>${esc(words)}</small>` : ''}`,
    every: () => lgInput('every', 'Minutes between', args.every || 60, ' type="number" min="15" max="1440"'),
    // its own cap, else Settings' (2026-12-16): every kind has one
    perDay: () =>
      lgInput(
        'perDay',
        'Runs a day',
        draft.perDay || '',
        ` type="number" min="1" max="100" placeholder="${lp.data?.rules?.perDay ? `${lp.data.rules.perDay}, as every loop` : 'no cap'}"`,
      ),
    most: () => lgInput('most', 'Times at most', args.most || 5, ' type="number" min="1" max="5"'),
    who: () =>
      `<div class="lgwho"><span>On Slack</span>${(args.who || []).map(one => `<span class="lgchip">${esc(one.kind === 'channel' ? `#${one.name.replace(/^#/, '')}` : one.name)}<button type="button" data-who="${esc(one.id)}" title="Let it go" aria-label="${esc(`Let go of ${one.name}`)}">${ICON.close}</button></span>`).join('')}<small>To add someone, name them in the sentence</small></div>`,
  };

  return `<div class="lghand">${lgInput('name', 'Name', draft.name, ' maxlength="60"')}${[...(LG_HAND[draft.goal] || []), 'perDay'].map(key => field[key]()).join('')}</div>`;
}

/** What Claude understood of the words, or what it still needs. */
function lgReadHtml(box) {
  if (box.reading) {
    return '<section class="lgread" aria-live="polite"><p class="lpnone">Claude is reading it…</p></section>';
  }

  if (box.error) {
    return `<section class="lgread" aria-live="polite"><p class="lgerr" role="alert">${esc(box.error)}</p></section>`;
  }

  if (!box.read) return '<section class="lgread" aria-live="polite" hidden></section>';
  const { facts, means, missing, draft, night, words } = box.read;
  const stale = lgFresh(box) ? '' : ' stale';
  const row = (name, text) => `<dt>${name}</dt><dd>${esc(text)}</dd>`;
  const till = lp.data?.rules?.quiet?.to;

  return `<section class="lgread${stale}" aria-live="polite">${
    missing
      ? `<p class="lgmiss">${esc(missing)}</p>`
      : `<h3 class="lgsh">What Claude understood</h3><dl class="lgunder">${row('Goal', means)}${row('Looks', facts.looks)}${row('Each round', facts.round)}${row('Asks you', facts.asks)}${row('Alone', facts.alone)}${row('Never', facts.never)}${row('Ends', facts.ends)}</dl>${night && words ? `<p class="lpsays">That is in your quiet hours: it runs then, and what it asks waits${till ? ` till ${esc(till)}` : ''}.</p>` : ''}`
  }${draft && box.hand ? lgHandHtml(box) : ''}</section>`;
}

function lgFootHtml(box) {
  const ready = lgFresh(box) && !box.read.missing && !box.reading;
  const busy = box.busy || box.reading ? ' disabled' : '';
  const first = box.id ? (box.busy ? 'Saving…' : 'Save') : box.busy === 'start' ? 'Starting…' : 'Start it';

  return `<footer class="lgfoot">${
    ready
      ? `<button type="button" class="btn main" data-box="start"${busy}>${first}</button>${box.id ? '' : `<button type="button" class="btn" data-box="once"${busy} title="It looks once and works on the first thing it finds. The loop stays off">${box.busy === 'once' ? 'Trying…' : 'Try one round'}</button>`}`
      : `<button type="button" class="btn main" data-box="read"${busy || (box.say.trim() ? '' : ' disabled')}>${box.reading ? 'Reading…' : 'Read it'}</button>`
  }<button type="button" class="btn" data-box="hand"${box.read?.draft ? ` aria-expanded="${box.hand}"` : ''} title="${box.read?.draft ? 'The same loop as its fields' : 'A sentence of menus: a command, a prompt, an exact cron'}">Edit by hand</button>${ready && !box.id ? wkBtn('box') : ''}<span class="grow"></span><button type="button" class="btn quiet" data-box="cancel">Cancel</button></footer>`;
}

/** The box's page, in parts: the words' own part never changes, so what you type in stays yours. */
function lgBoxDraw() {
  const box = lp.box;

  lgKids($('#lppage'), [
    {
      key: `box:${box.id || ''}`,
      html: `<section class="lgbox"><label for="lgSay">${box.id ? 'What it keeps doing' : 'What should it keep doing?'}</label><textarea id="lgSay" data-f="box" rows="3" spellcheck="false" placeholder="Review every open PR in widgets until each is ready to approve"></textarea></section>`,
    },
    ...(box.id
      ? []
      : [
          {
            key: 'tpls',
            html: `<div class="lgtpls" role="group" aria-label="Templates">${(lp.data?.templates || [])
              .map(
                one =>
                  `<button type="button" class="btn" data-tpl="${esc(one.id)}" aria-pressed="${box.tpl === one.id}" title="${esc(one.say.replace(/[[\]]/g, ''))}">${esc(one.name)}</button>`,
              )
              .join('')}</div>`,
          },
        ]),
    { key: 'read', html: lgReadHtml(box) },
    ...(lgFresh(box) && wk.at === 'box'
      ? [{ key: 'week', html: `<section class="lgweek">${wkHtml('box')}</section>` }]
      : []),
    { key: 'foot', html: lgFootHtml(box) },
  ]);
}

/** A template in the box, its first blank chosen: what you type takes its place. The project in view fills a repo's. */
function lgTemplate(id) {
  const one = lp.data?.templates.find(template => template.id === id);

  if (!one) return;
  const here = prefs.project !== ALL && prefs.project.startsWith('/') ? folderName(prefs.project) : '';
  const say = here ? one.say.replace('[a repo]', here) : one.say;

  Object.assign(lp.box, { tpl: id, say: say.replace(/[[\]]/g, ''), read: null, readSay: '', error: '', hand: false });
  lp.box.blanks = [...say.matchAll(LG_BLANK)].map(match => match[1]);

  const box = /** @type {HTMLTextAreaElement} */ ($('#lgSay'));

  box.value = lp.box.say;
  lpPageDraw();
  box.focus();
  if (!lgNextBlank(box, 0)) box.setSelectionRange(box.value.length, box.value.length);
}

/** The next blank still as the template has it, chosen; false when none is left. */
function lgNextBlank(box, from) {
  const next = lp.box.blanks
    .map(blank => [box.value.indexOf(blank, from), blank.length])
    .filter(([at]) => at >= 0)
    .sort(([left], [right]) => left - right)[0];

  if (next) box.setSelectionRange(next[0], next[0] + next[1]);
  return !!next;
}

/** The words, or a draft's fields, read: what the board makes of them. `typing`: read as you type, the keys yours. */
async function lgRead(draft = null, typing = false) {
  const box = lp.box;
  const say = box.say.trim();

  if (box.reading || (!draft && !say)) return;
  if (wk.at === 'box') wk.at = ''; // it was of the loop as it was read before
  Object.assign(box, { reading: !draft, error: '' });
  lpPageDraw();

  try {
    const read = await api('POST', '/api/loops/understand', draft ? { draft } : { say });

    if (lp.box !== box) return;
    box.read = read;
    if (read.missing && read.draft) box.hand = true; // what is missing may be a field's

    if (draft) {
      // its fields say something else now: the sentence follows them
      box.say = read.say || box.say;
      const words = /** @type {HTMLTextAreaElement} */ ($('#lgSay'));

      if (words) words.value = box.say;
      box.readSay = box.say.trim();
    } else box.readSay = say;
  } catch (error) {
    if (lp.box !== box) return;
    box.error = error.message;
  }

  box.reading = false;
  lpPageDraw();
  if (!draft && !typing && !box.error && !box.read.missing) $('#lppage [data-box="start"]')?.focus();
}

/** A field changed by hand: the loop read again from them all, no claude asked. Its sentence follows the fields, but
 *  for its name, what it asks and its runs a day, which it keeps. */
function lgHandChanged(key = '') {
  const { draft } = lp.box.read;
  const value = key => /** @type {HTMLInputElement} */ ($(`#lppage [data-h="${key}"]`))?.value.trim();
  const args = { ...(draft.args || {}) };

  for (const field of ['url', 'repo', 'effort', 'asks', 'every', 'most']) {
    if (value(field) !== undefined) args[field] = value(field) || undefined;
  }

  const said = {
    ...draft,
    args,
    say: ['name', 'asks', 'perDay'].includes(key) ? draft.say || lp.box.say : undefined,
    night: undefined,
    name: value('name') || '',
  };

  if (value('cwd') !== undefined) said.cwd = value('cwd') || undefined;
  if (value('perDay') !== undefined) said.perDay = Number(value('perDay')) || undefined;
  if (value('cron')) said.when = { cron: value('cron') };
  return (lp.box.handRead = lgRead(said));
}

async function lgStart(once, el) {
  const box = lp.box;

  await box.handRead; // a field typed in and Save pressed: its change comes on that press's blur, so its read first
  if (lp.box !== box) return;
  const { draft } = box.read;
  // no runs a day of its own: null, so an edit lets go of the one it had (a change is merged into the loop)
  const loop = { ...draft, say: draft.say || '', night: box.read.night || undefined, perDay: draft.perDay || null };

  box.busy = once ? 'once' : 'start';
  lpPageDraw();

  try {
    const made = box.id
      ? await api('PUT', `/api/loops/${encodeURIComponent(box.id)}`, loop)
      : await api('POST', '/api/loops', { loop, ...(once && { once: true }) });

    lp.box = null;
    lp.sel = made.loop.id;
    await lpLoad();
    lpDraw();
  } catch (error) {
    box.busy = '';
    lpPageDraw();
    note($('#lppage .lgfoot') || el, error.message, true);
  }
}

$('#lppage').addEventListener('click', event => {
  if (!lp.box) return;
  const button = event.target.closest('button');

  if (!button) return;
  if (button.dataset.tpl) return lgTemplate(button.dataset.tpl);

  if (button.dataset.who) {
    const { draft } = lp.box.read;

    draft.args = { ...draft.args, who: draft.args.who.filter(one => one.id !== button.dataset.who) };
    return lgHandChanged();
  }

  const act = button.dataset.box;

  if (act === 'read') return lgRead();
  if (act === 'start' || act === 'once') return lgStart(act === 'once', button);
  if (act === 'cancel') return lgBoxClose();

  if (act === 'hand') {
    if (!lp.box.read?.draft) {
      const { say } = lp.box;

      lp.box = null;
      return lpCompose(null, say.trim() ? { prompt: say.trim() } : null);
    }

    lp.box.hand = !lp.box.hand;
    lpPageDraw();
  }
});

$('#lppage').addEventListener('change', event => {
  const field = event.target.closest('[data-h]');

  if (lp.box?.read && field) lgHandChanged(field.dataset.h);
});

let lgFreeTimer = 0;

$('#lppage').addEventListener('input', event => {
  if (!lp.box || event.target.id !== 'lgSay') return;
  lp.box.error = '';
  lpPageDraw(); // Start is for the words it read
  clearTimeout(lgFreeTimer);

  if (lgFree(lp.box.say)) {
    lgFreeTimer = setTimeout(() => {
      if (lp.box && !lgFresh(lp.box) && lgFree(lp.box.say)) lgRead(null, true);
    }, 350);
  }
});

// ⏎ reads it, or starts what was read; ⇧⏎ a new line; ⇥ the template's next blank
$('#lppage').addEventListener('keydown', event => {
  if (!lp.box || event.target.id !== 'lgSay' || event.isComposing) return;

  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    if (!lgFresh(lp.box)) lgRead();
    else if (!lp.box.read.missing && !lp.box.busy) lgStart(false, event.target);
  } else if (event.key === 'Tab' && !event.shiftKey && lgNextBlank(event.target, event.target.selectionEnd)) {
    event.preventDefault();
  }
});
