// ---- a loop written as a sentence (2026-12-14): New loop and Edit, in the loop page's place ---------------------------
// "When <it is 08:45 on weekdays>, in <widgets>, <a claude reads and reports>, and <leaves it on Home>." — every blank a
// menu, read the way the new-chat flow reads; under it what the claude is told (or the command), what the sentence
// costs and risks before it is saved, Run it once now, and the recipes to start from. Saved, it is the setup's
// (`loops` in config.json); only you write one, here or by hand.

const LC_DAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const LC_HOURS = [1, 2, 3, 4, 6, 8, 12];

/** A cron as the composer's blanks: which form, its time, its day, its hours. */
function lcWhen(when) {
  if (when?.asking) return { form: 'asking', minutes: when.asking };
  const [minute, hour, monthDay, month, weekDay] = String(when?.cron || '0 9 * * 1-5').split(' ');

  const at =
    /^\d+$/.test(minute) && /^\d+$/.test(hour) ? `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` : '09:00';

  const plain = monthDay === '*' && month === '*';

  if (plain && /^\d+$/.test(hour)) {
    if (weekDay === '1-5') return { form: 'weekdays', at };
    if (weekDay === '*') return { form: 'daily', at };
    if (/^[0-6]$/.test(weekDay)) return { form: 'weekly', at, day: +weekDay };
  }

  if (plain && weekDay === '*' && minute === '0' && /^\*\/\d+$/.test(hour)) {
    return { form: 'hours', every: +hour.slice(2) };
  }

  return { form: 'cron', cron: when?.cron || '' };
}

/** The blanks back as a cron (or an ask's minutes). */
function lcCron(blanks) {
  const [hour, minute] = (blanks.at || '09:00').split(':').map(Number);

  if (blanks.form === 'asking') return { asking: blanks.minutes || 15 };
  if (blanks.form === 'weekdays') return { cron: `${minute} ${hour} * * 1-5` };
  if (blanks.form === 'daily') return { cron: `${minute} ${hour} * * *` };
  if (blanks.form === 'weekly') return { cron: `${minute} ${hour} * * ${blanks.day ?? 5}` };
  if (blanks.form === 'hours') return { cron: `0 */${blanks.every || 2} * * *` };
  return { cron: (blanks.cron || '').trim() };
}

/** The folders a loop may run in: every project's on the board, the one it has first. */
function lcFolders(cwd) {
  const all = projectList()
    .filter(project => !project.custom && project.key.startsWith('/'))
    .map(project => project.key);

  return [...new Set([...(cwd ? [cwd] : []), ...all])];
}

/** Open the composer: a loop to edit, a draft to start from (a chat's loop kept), or a new one. */
function lpCompose(loop, draft = null) {
  const from = loop || draft || {};

  const cwd =
    from.cwd || (prefs.project !== ALL && prefs.project.startsWith('/') ? prefs.project : lcFolders(null)[0] || '');

  const kept = !loop && !draft && lp.composeKept;

  lp.box = null;
  if (kept) lp.composeKept = null;

  lp.compose = kept || {
    id: loop?.id || null,
    name: from.name || '',
    blanks: lcWhen(from.when),
    do: from.do || 'read',
    cwd,
    land: from.land || 'home',
    prompt: from.prompt || '',
    cmd: from.cmd || '',
    recipe: from.recipe || null,
    perDay: from.perDay || null,
    from: draft?.from || null,
    tried: null,
  };

  if (!lp.on) lpOpen(loop?.id || (trialOn('kinds') ? lp.sel : null)); // what Cancel goes back to, if anything
  $('#lpAll').hidden = false;
  lcDraw();
  $('#lcName')?.focus();
}

/** The composer gives the page to something else: a new loop half written is there again at the next By hand. */
function lcAside() {
  const draft = lp.compose;

  if (draft && !draft.id && (draft.prompt.trim() || draft.cmd.trim() || draft.name.trim())) lp.composeKept = draft;
  lp.compose = null;
}

/** The composer drawn whole: when it opens, a menu changes or a recipe fills it — never while a box is typed in, so
 *  the stream's news never takes the keys from you. */
function lcDraw() {
  setHtml($('#lppage'), lcHtml());
  lcTriedDraw();
}

/** Run it once's result, in its own slot as it comes. */
function lcTriedDraw() {
  const draft = lp.compose;
  const tried = draft?.tried && lp.runs.get(draft.tried)?.run;
  const slot = $('#lppage .lctried');

  if (!slot) return;

  setHtml(
    slot,
    tried
      ? `<b>Run once:</b> ${tried.end ? `<span class="${tried.ok ? '' : 'err'}">${esc(tried.said || '')}</span>${tried.report ? `<div class="lpreport text md">${md(tried.report, tried.cwd).html}</div>` : ''}${tried.diff?.files ? `<p class="lpdiffstat">${tried.diff.files} file${tried.diff.files === 1 ? '' : 's'} changed in <code>${esc(tried.branch || '')}</code></p>` : ''}` : 'running…'}`
      : '',
  );
}

/** The sentence's loop, as the server takes it. */
function lcLoop() {
  const draft = lp.compose;
  const board = ['brief', 'sweep', 'asker'].includes(draft.do);

  return {
    name: draft.name.trim() || lcGuessName(draft),
    when: lcCron(draft.do === 'asker' ? { form: 'asking', minutes: draft.blanks.minutes } : draft.blanks),
    do: draft.do,
    land: draft.land,
    ...(draft.recipe && { recipe: draft.recipe }),
    ...(!board && { cwd: draft.cwd }),
    ...(draft.do === 'shell' && { cmd: draft.cmd }),
    ...((draft.do === 'read' || draft.do === 'edit') && { prompt: draft.prompt }),
    perDay: draft.perDay || null, // none: Settings' cap, and an edit lets go of its own (a change is merged in)
  };
}

const LC_CAPS = [5, 10, 20, 50, 100];

/** Its runs a day, for a clock that can be due more than once a day: its own, else Settings' (2026-12-16). */
function lcCapHtml(draft) {
  const every = lp.data?.rules?.perDay;
  const caps = [...new Set([...LC_CAPS, ...(draft.perDay ? [draft.perDay] : [])])].sort((left, right) => left - right);

  return `, ${lcSelect('lcCap', draft.perDay || '', [
    ['', every ? `at most ${every} runs a day, as every loop` : 'as many runs a day as it is due'],
    ...caps.map(cap => [cap, `at most ${cap} run${cap === 1 ? '' : 's'} a day`]),
  ])}`;
}

const lcGuessName = draft =>
  draft.do === 'shell'
    ? draft.cmd.split(/\s+/).slice(0, 3).join(' ') || 'A command'
    : draft.prompt.split(/[.\n]/)[0].slice(0, 40) || LP_DO[draft.do] || 'A loop';

/** About how many runs a month the blanks make. */
function lcPerMonth(blanks) {
  if (blanks.form === 'weekdays') return 22;
  if (blanks.form === 'daily') return 30;
  if (blanks.form === 'weekly') return 4;
  if (blanks.form === 'hours') return Math.round(720 / (blanks.every || 2));
  return null;
}

/** What the sentence costs and risks, before it is saved. */
function lcReadsHtml(draft) {
  const out = [];
  const month = draft.do === 'asker' ? null : lcPerMonth(draft.blanks);

  if (month) out.push(['', `about <b>${month}</b> runs a month`]);

  out.push(
    [
      '',
      { read: '<b>some tokens</b> a run', edit: '<b>many tokens</b> a run' }[draft.do] ||
        (draft.land === 'chat' ? '<b>few tokens</b> a run' : '<b>no tokens</b>'),
    ],
    [
      '',
      {
        brief: 'reads what the board knows',
        sweep: '<b>removes nothing</b> on its own',
        asker: 'only notifies',
        shell: 'runs <b>your command</b>',
        read: '<b>reads only</b>',
        edit: '<b>may edit files</b>, never pushes',
      }[draft.do],
    ],
  );

  if (draft.do === 'edit') out.push(['', 'in <b>its own worktree</b>']);
  else if (draft.do === 'shell' || draft.do === 'read') {
    out.push(['', `in <b>${esc(folderName(draft.cwd) || 'no folder')}</b>`]);
  }

  out.push([
    '',
    draft.land === 'quiet'
      ? 'lands <b>nowhere</b>: only its history'
      : draft.land === 'chat'
        ? 'the next message of <b>one chat</b>'
        : draft.land === 'ask'
          ? '<b>asks you</b>, one notification'
          : `lands on <b>${draft.land === 'home' ? 'Home' : 'a card'}</b>`,
  ]);

  if (draft.do === 'shell' && draft.land === 'card') out.push(['warn', 'a command has no chat: <b>Home</b> gets it']);

  if (draft.blanks.form === 'hours' && (draft.do === 'read' || draft.do === 'edit')) {
    out.push(['warn', 'a claude <b>every few hours</b> adds up']);
  }

  return out.map(([cls, html]) => `<span${cls ? ` class="${cls}"` : ''}>${html}</span>`).join('');
}

function lcSelect(id, value, options, cls = '') {
  return `<select id="${id}"${cls ? ` class="${cls}"` : ''}>${options.map(([key, words]) => `<option value="${esc(String(key))}"${String(key) === String(value) ? ' selected' : ''}>${esc(words)}</option>`).join('')}</select>`;
}

function lcHtml() {
  const draft = lp.compose;
  const blanks = draft.blanks;
  const board = ['brief', 'sweep', 'asker'].includes(draft.do);

  const when =
    draft.do === 'asker'
      ? `a chat has asked <input type="number" id="lcMin" min="5" max="240" value="${esc(String(blanks.minutes || 15))}" aria-label="Minutes"> min while I’m away`
      : `${lcSelect('lcWhen', blanks.form, [
          ['weekdays', 'it is a weekday,'],
          ['daily', 'it is any day,'],
          ['weekly', 'it is'],
          ['hours', 'every'],
          ['cron', 'the cron'],
        ])}${
          blanks.form === 'weekly'
            ? ` ${lcSelect(
                'lcDay',
                blanks.day ?? 5,
                LC_DAYS.map((day, index) => [index, day]),
              )},`
            : ''
        }${
          blanks.form === 'hours'
            ? ` ${lcSelect(
                'lcEvery',
                blanks.every || 2,
                LC_HOURS.map(hours => [hours, `${hours} hour${hours === 1 ? '' : 's'}`]),
              )}`
            : blanks.form === 'cron'
              ? ` <input type="text" id="lcCron" value="${esc(blanks.cron || '')}" placeholder="0 9 * * 1-5" spellcheck="false" aria-label="A cron: minute hour day month weekday">`
              : ` <input type="time" id="lcAt" value="${esc(blanks.at || '09:00')}" aria-label="At">`
        }`;

  const folders = lcFolders(draft.cwd);

  const sentence = `<p class="lcsent"><label class="vh" for="lcWhen">When</label>When ${when}${
    board
      ? ''
      : `, in ${lcSelect(
          'lcCwd',
          draft.cwd,
          folders.map(cwd => [cwd, folderName(cwd)]),
          'k',
        )}`
  }, ${lcSelect(
    'lcDo',
    draft.do,
    Object.entries(LP_DO).filter(([key]) => key !== 'asker' || draft.do === 'asker'),
    'k',
  )}${draft.do === 'edit' ? ' in <b class="k">a fresh worktree</b>' : ''}, and ${lcSelect('lcLand', draft.land, [
    ['ask', lpLandWords({ do: draft.do, land: 'ask' })],
    ['home', 'leaves it on Home'],
    ['card', 'gives me a card'],
    ['quiet', 'tells nobody'],
    ...(['brief', 'read'].includes(draft.do) ? [['chat', 'says it in a chat of its own']] : []),
  ])}${draft.do !== 'asker' && (blanks.form === 'hours' || blanks.form === 'cron') ? lcCapHtml(draft) : ''}.</p>`;

  const told =
    draft.do === 'read' || draft.do === 'edit'
      ? `<label class="lctold"><span>It is told</span><textarea id="lcTold" rows="4" placeholder="Read the failing job’s log, find the cause, fix it. Do not push." spellcheck="false">${esc(draft.prompt)}</textarea></label>`
      : draft.do === 'shell'
        ? `<label class="lctold"><span>It runs</span><input type="text" id="lcCmd" value="${esc(draft.cmd)}" placeholder="npm outdated" spellcheck="false"></label>`
        : `<p class="lpsays">${esc(lp.data?.recipes.find(recipe => recipe.do === draft.do)?.says || '')}</p>`;

  const recipes = (lp.data?.recipes || [])
    .map(
      recipe =>
        `<button type="button" class="btn" data-recipe="${esc(recipe.id)}" title="${esc(recipe.says)}">${esc(recipe.name)}</button>`,
    )
    .join('');

  return `<div class="lpph lccomp"><div class="lpph-top"><h2>${draft.id ? 'Edit loop' : 'New loop'}</h2><span class="grow"></span><input type="text" id="lcName" value="${esc(draft.name)}" placeholder="${esc(lcGuessName(draft))}" aria-label="Its name" maxlength="60"></div>${sentence}${told}<div class="lcreads" aria-live="polite">${lcReadsHtml(draft)}</div><div class="lcweek" aria-live="polite"></div><div class="lctried" aria-live="polite"></div><div class="lcfoot"><span class="lcrecipes">${draft.id ? '' : `${trialOn('kinds') ? '<button type="button" class="sklink" data-lc="say">Say it in words</button> or from' : 'From'} a recipe: ${recipes}`}</span><span class="grow"></span><button type="button" class="btn" data-lc="week" title="When it would have run in the last seven days. Nothing runs for it">Last week with it</button>${draft.do === 'asker' ? '' : '<button type="button" class="btn" data-lc="try">Run it once now</button>'}<button type="button" class="btn" data-lc="cancel">Cancel</button><button type="button" class="btn pri" data-lc="save">Save loop</button></div></div>`;
}

/** The blanks as the page has them now, into the draft. */
function lcRead() {
  const draft = lp.compose;
  const val = id => /** @type {HTMLInputElement} */ (document.getElementById(id))?.value;

  if (!draft) return;
  draft.name = val('lcName') ?? draft.name;
  draft.do = val('lcDo') ?? draft.do;
  draft.land = val('lcLand') ?? draft.land;
  draft.cwd = val('lcCwd') ?? draft.cwd;
  draft.prompt = val('lcTold') ?? draft.prompt;
  draft.cmd = val('lcCmd') ?? draft.cmd;
  if (val('lcCap') != null) draft.perDay = Number(val('lcCap')) || null;

  const form = val('lcWhen');

  if (form) {
    draft.blanks = {
      ...draft.blanks,
      form,
      at: val('lcAt') ?? draft.blanks.at ?? '09:00',
      day: val('lcDay') != null ? Number(val('lcDay')) : draft.blanks.day,
      every: val('lcEvery') != null ? Number(val('lcEvery')) : draft.blanks.every,
      cron: val('lcCron') ?? draft.blanks.cron,
    };
  }

  if (val('lcMin') != null) draft.blanks = { ...draft.blanks, minutes: Number(val('lcMin')) };
}

async function lcAct(act, el) {
  lcRead();
  const draft = lp.compose;

  if (act === 'say') return lgBox(null, draft.prompt);

  if (act === 'cancel') {
    lp.compose = null;
    $('#lppage').innerHTML = '';
    $('#lppage')._drawn = null;
    return lpDraw();
  }

  if (act === 'week') {
    if (wk.at === 'compose') wk.at = ''; // the loop as it is drawn now
    return wkToggle('compose', { loop: lcLoop() }, () => setHtml($('#lppage .lcweek'), wkHtml('compose')));
  }

  try {
    if (act === 'try') {
      const { run } = await api('POST', '/api/loops/try', { loop: lcLoop() });

      draft.tried = run.id;
      lp.runs.set(run.id, { run, out: null });
      lcTriedDraw();
      return;
    }

    if (act === 'save') {
      const { loop } = draft.id
        ? await api('PUT', `/api/loops/${encodeURIComponent(draft.id)}`, lcLoop())
        : await api('POST', '/api/loops', { loop: lcLoop() });

      lp.compose = null;
      lp.sel = loop.id;
      lp.run = null;
      $('#lppage')._drawn = null;
      await lpLoad();
    }
  } catch (error) {
    note(el, error.message, true);
  }
}

/** A recipe's blanks into the draft. */
function lcRecipe(id) {
  const recipe = lp.data?.recipes.find(one => one.id === id);

  if (!recipe) return;

  Object.assign(lp.compose, {
    name: recipe.name,
    blanks: lcWhen(recipe.when),
    do: recipe.do,
    land: recipe.land,
    recipe: recipe.id,
  });

  lcDraw();
}

// a menu redraws the sentence; a box only the read-out under it, so a click on Save that blurred it still lands
$('#lppage').addEventListener('change', event => {
  if (!lp.compose || !event.target.closest('.lccomp')) return;
  lcRead();
  if (event.target.matches('select')) lcDraw();
  else setHtml($('#lppage .lcreads'), lcReadsHtml(lp.compose));
});

$('#lppage').addEventListener('input', event => {
  if (!lp.compose || !event.target.closest('#lcName, #lcTold, #lcCmd, #lcCron')) return;
  lcRead(); // kept as typed; the read-out follows on change
});

$('#lppage').addEventListener('click', event => {
  const act = event.target.closest('[data-lc]');

  if (act) return lcAct(act.dataset.lc, act);
  const recipe = event.target.closest('[data-recipe]');

  if (recipe) lcRecipe(recipe.dataset.recipe);
});
