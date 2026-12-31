// ---- Loops, a page of sentences (2026-12-24) ---------------------------------------------------------------------------
// What goes on without you, a sentence each: the chats that look again, the PRs read as they are asked of you, your
// standing yeses, and every loop. A sentence's words are its controls — a blank changed is kept at once —, its switch is
// at the right, and under it one line says what it did in the last seven days. That line, or the row, opens its history:
// a loop's own page (goals.js, loop-page.js), the runs of the rest. At the foot, a box to say another in your own words.
// What comes with the board and you never wanted stands behind ＋ (LS_ASIDE).
const LS_ASIDE = new Set(['sweep', 'asker']);
const LS_TOLD = 140; // of what a claude is told, in its sentence; the whole on its page

const LS_LAND = [
  ['ask', 'ask me'],
  ['home', 'leave it on Home'],
  ['card', 'give me a card'],
  ['quiet', 'tell nobody'],
  ['chat', 'say it in a chat of its own'],
];

const LS_LAND_AWAY = LS_LAND.filter(([key]) => key !== 'chat'); // what is no message of a chat's: a command, a change
const LS_PACE = [5, 10, 15, 20, 30].map(minutes => [`*/${minutes}`, `every ${minutes} min`]);

const lsAuto = () => lp.data?.auto || null;
const lsRule = id => lsAuto()?.always.find(rule => rule.id === id) || null;

/** One of the board's own, by its id: a habit, or a standing yes. Null for a loop. */
const lsHabit = id => (id in LS_HABIT ? lsAuto()?.[id] : lsRule(id)) || null;

/** Whether a loop is one that came with the board and was never on: behind ＋ till it is. */
const lsAside = loop => LS_ASIDE.has(loop.do) && !loop.on && !loop.offAt;

// ---- the words ------------------------------------------------------------------------------------------------------------
/** A blank: what it may be, the one it is chosen. One that is none of them is a choice too. */
function lsPick(name, label, value, options) {
  const all = options.some(([key]) => String(key) === String(value)) ? options : [[value, String(value)], ...options];

  return `<span class="ssel"><select data-ls="${name}" aria-label="${label}">${all.map(([key, text]) => `<option value="${esc(String(key))}"${String(key) === String(value) ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select></span>`;
}

const lsEffort = value =>
  lsPick(
    'effort',
    'Effort',
    value,
    ['low', 'medium', 'high', 'xhigh', 'max'].map(one => [one, one]),
  );

/** The half hours of a day, for a time; a time of its own stands among them. */
const LS_TIMES = Array.from({ length: 48 }, (_, half) => {
  const at = `${String(Math.floor(half / 2)).padStart(2, '0')}:${half % 2 ? '30' : '00'}`;

  return [at, at];
});

/** When a clock runs, its blanks: the day and the time, or how often. A cron of another form is said, and changed by Edit. */
function lsWhen(loop) {
  const { form, at, day, every } = lcWhen(loop.when);

  if (form === 'hours') {
    return lsPick(
      'every',
      'How often',
      every,
      LC_HOURS.map(hours => [hours, hours === 1 ? 'every hour' : `every ${hours} hours`]),
    );
  }

  if (form !== 'cron') {
    const days = [
      ['weekdays', 'on weekdays'],
      ['daily', 'every day'],
      ...LC_DAYS.map((name, index) => [String(index), `on ${name}`]),
    ];

    return `${lsPick('day', 'Which days', form === 'weekly' ? String(day) : form, days)} at ${lsPick('at', 'At', at, LS_TIMES)}`;
  }

  const [minute, hours] = loop.when.cron.split(' ');
  const [, span] = loop.words.split(/,(.+)/);

  if (/^\*\/\d+$/.test(minute) && /^\d+-\d+$/.test(hours) && span) {
    return `${lsPick('pace', 'How often', minute, LS_PACE)},${esc(span)}`;
  }

  return `<b title="${esc(`cron ${loop.when.cron}`)}">${esc(loop.words)}</b>`;
}

/** A PR's address, short: widgets#12. */
const lpRef = url => url.replace(/^https:\/\/github\.com\/[^/]+\/([^/]+)\/pull\/(\d+).*$/, '$1#$2');

/** A PR in a sentence, its link. */
const lsPr = url =>
  `<button type="button" class="lslink" data-url="${esc(url)}" title="${esc(url)}">${esc(lpRef(url))}</button>`;

const lsWho = who =>
  `<b>${esc(new Intl.ListFormat('en').format((who || []).map(one => (one.kind === 'channel' ? `#${one.name.replace(/^#/, '')}` : one.name))))}</b>`;

/** What a review or a rebase asks you, as the rest of "Ask me …". */
const lsAsks = loop =>
  ` Ask me ${lsPick(
    'asks',
    'What it asks you',
    loop.args.asks || (loop.goal === 'rebase' ? 'conflict' : 'post'),
    (lp.data?.templates.find(one => one.id === loop.goal)?.asks || []).map(([key, words]) => [
      key,
      `${words[0].toLowerCase()}${words.slice(1)}`.replace('needs you', 'needs me'),
    ]),
  )}.`;

const lsFolder = loop =>
  lsPick(
    'cwd',
    'In which folder',
    loop.cwd,
    lcFolders(loop.cwd).map(cwd => [cwd, folderName(cwd)]),
  );

const lsCut = text => (text.length > LS_TOLD ? `${text.slice(0, LS_TOLD).replace(/\s+\S*$/, '')}…` : text);

/** The name you gave one that runs words of yours: its sentence begins with them, not with what it is. */
const lsNamed = loop => (loop.name ? `<b class="lsname">${esc(loop.name)}</b>. ` : '');

/** Each kind of loop, its sentence with its blanks. @type {Record<string, (loop: any) => string>} */
const LS_SAY = {
  pr: loop =>
    `Review ${lsPr(loop.args.url)} at ${lsEffort(loop.args.effort)} effort until it’s ready to approve.${lsAsks(loop)}`,
  repo: loop =>
    `Review every open PR in <b>${esc(loop.args.repo)}</b> at ${lsEffort(loop.args.effort)} effort until each is ready to approve.${lsAsks(loop)}`,
  slack: loop =>
    `Watch ${lsWho(loop.args.who)} on Slack ${lsWhen(loop)}, and review any PR they send me at ${lsEffort(loop.args.effort)} effort.${lsAsks(loop)}`,
  env: loop => `Rebase the environment branches of ${lsFolder(loop)} ${lsWhen(loop)}.`,
  errors: loop =>
    `Read what’s new in ${lsWho(loop.args.who)}${loop.cwd ? `, in the code of <b>${esc(folderName(loop.cwd))}</b>,` : ''} and tell me what to fix first, ${lsWhen(loop)}.`,
  chase: loop =>
    `Ping ${lsWho(loop.args.who)} on Slack ${lsPick(
      'ping',
      'How often',
      loop.args.every,
      [30, 60, 120, 240, 1440].map(minutes => [
        minutes,
        minutes === 30
          ? 'every 30 min'
          : minutes === 60
            ? 'every hour'
            : minutes === 1440
              ? 'once a day'
              : `every ${minutes / 60} hours`,
      ]),
    )} until ${lsPr(loop.args.url)} is reviewed, ${lsPick(
      'most',
      'How many times at most',
      loop.args.most,
      [1, 2, 3, 4, 5].map(times => [times, times === 1 ? 'once' : `${times} times`]),
    )} at most.`,
  mine: loop =>
    `Look after my open PRs${loop.args.repo ? ` in <b>${esc(loop.args.repo)}</b>` : ''} until they merge: red CI, conflicts and what reviewers ask for. Ask me before every push.`,
  rebase: loop =>
    `Keep my open PRs${loop.args.repo ? ` in <b>${esc(loop.args.repo)}</b>` : ''} rebased.${lsAsks(loop)}`,
  threads: loop =>
    `When ${lsWho(loop.args.who)} ask me something, look into it and draft an answer. Look ${lsWhen(loop)}.`,
  brief: loop =>
    `Tell me what merged overnight and what is at my move, ${lsWhen(loop)}, and ${lsPick(
      'land',
      'What it does with it',
      loop.land,
      LS_LAND.filter(([key]) => ['chat', 'home'].includes(key)),
    )}.`,
  sweep: loop => `Find worktrees, branches and shells nobody needs any more, ${lsWhen(loop)}, and ask before one goes.`,
  asker: loop =>
    `Remind me when a chat has asked for ${lsPick(
      'asking',
      'How long',
      loop.when.asking,
      [5, 10, 15, 30, 60].map(minutes => [minutes, `${minutes} min`]),
    )} while I’m away.`,
  shell: loop =>
    `${lsNamed(loop)}Run <code>${esc(lsCut(loop.cmd))}</code> in ${lsFolder(loop)} ${lsWhen(loop)}, and ${lsPick('land', 'What it does with it', loop.land, LS_LAND_AWAY)}.`,
  read: loop =>
    `${lsNamed(loop)}Ask Claude “${esc(lsCut(loop.prompt))}” in ${lsFolder(loop)} ${lsWhen(loop)}, and ${lsPick('land', 'What it does with it', loop.land, LS_LAND)}.${loop.land === 'chat' ? '' : ' It only reads.'}`,
  edit: loop =>
    `${lsNamed(loop)}Have Claude do “${esc(lsCut(loop.prompt))}” in a worktree of ${lsFolder(loop)} ${lsWhen(loop)}, and ${lsPick(
      'land',
      'What it does with it',
      loop.land,
      LS_LAND_AWAY.map(([key, words]) => [key, key === 'ask' ? 'ask me before it pushes' : words]),
    )}.`,
};

/** The board's own. */
const LS_HABIT = {
  looks: ({ only }) =>
    `Look again in ${lsPick('only', 'In which chats', only || '', [
      ['', 'every chat'],
      ['pinned', 'pinned chats only'],
    ])} when its PR moves.`,
  pickup: () => 'Go on with a reply that sleep or a lost connection cut off, as soon as it can.',
  early: ({ effort }) => `Read a PR as soon as somebody asks for my review, at ${lsEffort(effort)} effort.`,
};

/** A standing yes: what it sends, where, after how long. */
function lsRuleSay({ what, where, hold, chats }) {
  const [org, name] = where.split('/');

  const reach = [
    ...(name ? [[where, name]] : []),
    [org, `every repo of ${org}`],
    ...(name?.includes('#') ? [[where.split('#')[0], name.split('#')[0]]] : []),
  ];

  const place = lsPick('where', 'Where', where, reach);

  const waits = lsPick(
    'hold',
    'How long it waits in the outbox',
    hold,
    HOLDS.map(minutes => [minutes, `${minutes} min`]),
  );

  if (chats) {
    return `Say yes for me in chats to ${what === 'push' ? CHAT_SAY.push : lsPick('what', 'To what', what, CHAT_KINDS)} in ${place}, after ${waits} in the outbox.`;
  }

  return `${what === 'push' ? 'Push Claude’s fixes' : `Post reviews that ${lsPick('what', 'Which reviews', what, Object.entries(WHAT_SAY))}`} in ${place} without asking, after ${waits} in the outbox.`;
}

/** The sentence of a loop, a habit or a standing yes. */
const lsSentence = (id, one) =>
  LS_HABIT[id]?.(one) || (one.where ? lsRuleSay(one) : LS_SAY[one.do === 'goal' ? one.goal : one.do](one));

/** A day in the run of a sentence: today, yesterday, a weekday, a date. */
const lsDay = at => dayOf(at).replace(/^(?:Today|Yesterday)$/, word => word.toLowerCase());

/** Since when it is off, as its line begins. */
const lsOff = one => (one.offAt ? `Off since ${lsDay(one.offAt)}` : 'Off');

/** What stands in the way of a loop, or is under way in it: first in its line. */
function lsNow(loop) {
  if (!loop.id || !loop.on) return [];
  const { work } = loop;
  const many = state => work?.items.filter(item => item.state === state).length || 0;

  return [
    loop.running && 'Running now',
    loop.held && '<b class="warn">Held after two failures</b>',
    !loop.held && loop.holding && `<b class="warn">Holding: ${esc(loop.holding.said)}</b>`,
    work?.lookError && !loop.holding && '<b class="warn">Its last look failed</b>',
    many('work') && `${many('work')} at work`,
    many('out') && `${many('out')} in the outbox`,
    many('wait') && `${many('wait')} waiting on somebody`,
  ].filter(Boolean);
}

/** The line under a sentence: how it stands, and its last seven days. */
function lsLine(one) {
  if (one.work?.ended) return `Over <time data-at="${esc(one.work.ended)}"></time>`;

  return [
    ...(one.on === false ? [lsOff(one)] : lsNow(one)),
    one.did ? `In the last week: ${esc(one.did)}` : one.on === false ? '' : 'Nothing in the last week',
  ]
    .filter(Boolean)
    .join(' · ');
}

// ---- the page -------------------------------------------------------------------------------------------------------------
function lsRowHtml(id, one) {
  const asks = isGoal(one) ? lgIn(one, 'ask').length : 0;
  const waits = lpWaiting().some(run => run.loop === id);
  const over = !!one.work?.ended;
  const on = one.on !== false;
  const name = one.name || { looks: 'Looks again', pickup: 'Picked up', early: 'Read early' }[id] || 'A standing yes';

  return `<section class="lps${on && !over ? '' : ' off'}" data-id="${esc(id)}" aria-label="${esc(name)}"><p class="alsent">${lsSentence(id, one)}</p><button type="button" class="lpwk" data-ls-open title="What it did, and what it may do">${lsLine(one)}${ICON.forward}</button><span class="lpsr">${asks ? `<button type="button" class="lgn" data-ls-ask title="Answer ${asks === 1 ? 'it' : 'them'} here">${asks === 1 ? 'Asks you' : `${asks} ask you`}</button>` : waits ? '<b class="lgn">Waits on you</b>' : ''}${over ? '' : `<input type="checkbox" class="sw" role="switch" data-switch="${esc(id)}"${on ? ' checked' : ''} aria-label="${esc(`${name}, on`)}" title="${on ? 'On — click to turn it off' : 'Off — click to turn it on'}">`}</span></section>`;
}

/** Everything that goes on without you, in the order it is said: the board's own, your yeses, the loops; what is off
 *  under what is on. */
function lsAll() {
  const auto = lsAuto();

  const all = [
    ...(auto
      ? [
          ['looks', auto.looks],
          ['pickup', auto.pickup],
          ['early', auto.early],
          ...auto.always.map(rule => [rule.id, rule]),
        ]
      : []),
    ...(lp.data?.loops || []).filter(loop => !lsAside(loop) || !trialOn('kinds')).map(loop => [loop.id, loop]),
  ];

  const at = ([, one]) => (one.work?.ended ? 2 : one.on === false ? 1 : 0);

  return all.sort((left, right) => at(left) - at(right));
}

const lsFound = ([id, one]) =>
  narrowed('loops', one.name, one.words, one.prompt, one.cmd, one.cwd, one.work?.say, bareText(lsRowHtml(id, one)));

/** The page's parts. */
function lsParts() {
  if (!lp.data) return [{ key: 'none', html: '<p class="lpnone">Reading the loops…</p>' }];
  const finding = narrowing('loops');
  const all = lsAll().filter(lsFound);
  const live = all.filter(([, one]) => !one.work?.ended);
  const over = all.filter(([, one]) => one.work?.ended);
  const chats = lpChatRows().filter(row => narrowed('loops', bareText(row)));
  const open = finding || lp.open.has(':over');

  return [
    ...(finding
      ? []
      : [
          { key: 'top', html: `<header class="lpstop"><h2>What goes on without you</h2>${sitOffer(' main')}</header>` },
        ]),
    ...live.map(([id, one]) => ({ key: `s:${id}`, html: lsRowHtml(id, one) })),
    ...(over.length
      ? [
          {
            key: 'over',
            html: `<button type="button" class="lgq2 lpsover" data-lg="rest" data-kind="over" aria-expanded="${!!open}">${over.length} that ${over.length === 1 ? 'is' : 'are'} over</button>`,
          },
          ...(open ? over.map(([id, one]) => ({ key: `s:${id}`, html: lsRowHtml(id, one) })) : []),
        ]
      : []),
    ...(chats.length
      ? [
          {
            key: 'chats',
            html: `<section class="lpschats"><h3 class="lgsh">In chats, and gone with them</h3>${chats.join('')}</section>`,
          },
        ]
      : []),
    ...(finding
      ? all.length || chats.length
        ? []
        : [{ key: 'none', html: '<p class="lpnone">None matches: by its words, its folder or its chat.</p>' }]
      : [
          {
            key: 'say',
            html: '<form class="lpsayf" data-ls-say><input type="text" data-f="another" placeholder="Say another, in your own words" aria-label="Say another, in your own words" autocomplete="off" spellcheck="false"></form>',
          },
        ]),
  ];
}

/** What came of a run of theirs: for you, for nobody, or not at all. */
const lsCame = (id, run) =>
  !run.end
    ? 'at work'
    : run.ok === false
      ? 'failed'
      : id === 'looks'
        ? run.landed === 'told'
          ? 'had something for you'
          : 'nothing new'
        : id === 'early'
          ? run.sends === 'approve'
            ? 'ready as it was'
            : 'read'
          : id === 'pickup'
            ? 'went on'
            : 'sent';

/** Their runs, newest first: a look opens its chat, the others their PR. */
function lsRunsHtml(id) {
  const runs = [...(lp.runsOf.get(id) || [])].reverse();

  if (!runs.length) return '<p class="lpnone">Nothing yet.</p>';

  return `<div class="lptable">${runs
    .map(run => {
      const chat = run.chat && state.sessions.get(run.chat);
      const of = chat ? chat.title : (run.url && lpRef(run.url)) || '';
      const goes = chat ? ` data-ls-chat="${esc(chat.id)}"` : run.url ? ` data-url="${esc(run.url)}"` : ' disabled';
      const mark = !run.end ? 'run' : run.ok === false ? 'fail' : lsCame(id, run) === 'nothing new' ? '' : 'found';

      return `<button type="button" class="lprunrow auto"${goes}><i class="lpst ${mark}" aria-hidden="true"></i><span class="when">${esc(lpAt(run.at))}</span><span class="said">${of && !run.said?.includes(of) ? `<b>${esc(of)}</b> ` : ''}${esc(run.said || run.title || '')}</span><span class="landed">${lsCame(id, run)}</span></button>`;
    })
    .join('')}</div>`;
}

/** The history of one of the board's own, or of a standing yes: its sentence, and its runs. */
function lsPageHtml(id) {
  const one = lsHabit(id);
  const off = one.on === false;
  const key = `auto:${id}`;
  const week = off && (id === 'looks' || id === 'early') ? wkBtn(key) : ''; // the two a week of PRs says something of

  const says = one.where
    ? `You said yes to these${one.since ? ` ${lsDay(one.since).replace(/^(?=[A-Z\d])/, 'on ')}` : ''}. Each stands in the outbox first, over the chat list, and Stop there turns this off.${one.chats ? ' It types “yes” into the chat when all its question asks is this, about one PR; a word of yours there first, or a push to the PR, and it asks you.' : ''}`
    : id === 'looks'
      ? `It types “${esc(one.words)}” into a chat that waits on somebody, ${one.perDay} times a day at most over all of them. The words and the count are in <button type="button" class="sklink" data-ls-set="loops">Settings › Loops</button>, and each chat has its own switch at its foot.`
      : id === 'pickup'
        ? 'It types “continue” into the chat, ten seconds after saying so at its foot, where Not now stops it. Only for a Claude still open in its drawer, and never after a plan’s limit, a refusal or a login; cut off three times in a row, it is yours.'
        : `What Claude found waits in PRs, to edit and post. It reads ${one.perDay} a day at most, and only what is asked of you from the day it is on: <button type="button" class="sklink" data-ls-set="prs">Settings › PRs</button>.`;

  return `<div class="lpph"><div class="lpph-top"><h2>${LP_GLYPH.loop}${{ looks: 'A chat that waits looks again', pickup: 'A reply cut off goes on', early: 'Read before you open it' }[id] || 'A standing yes'}</h2><span class="grow"></span>${week}<button type="button" class="btn" data-ls-act="${off ? 'on' : 'off'}">${off ? 'Turn on' : 'Turn off'}</button>${one.where ? '<button type="button" class="btn quiet" data-ls-act="forget">Take it back</button>' : ''}</div><section class="lpsone" data-id="${esc(id)}"><p class="alsent">${lsSentence(id, one)}</p></section><p class="lpsays">${says}</p>${week ? wkHtml(key) : ''}</div><div class="lpruns"><h3 class="lph3">What it did</h3>${lsRunsHtml(id)}</div>`;
}

/** The page of the one that is open, when it is one of these. False for a loop's. */
function lsDraw() {
  const page = $('#lppage');

  if (!lp.sel || (lp.data && !lpLoop(lp.sel) && !lsHabit(lp.sel))) {
    lp.sel = null;

    // the page of every sentence goes with the kinds it was for (2026-12-31): Settings › Loops has those there are
    if (lp.data && !trialOn('kinds')) {
      lpClose();
      return true;
    }

    lgKids(page, lsParts());
  } else if (lsHabit(lp.sel) && !lpLoop(lp.sel)) {
    lpRunsFresh(lp.sel, lsHabit(lp.sel).did);
    setHtml(page, lsPageHtml(lp.sel));
  } else return false;

  fillAges(page);
  return true;
}

// ---- its blanks, its switches ------------------------------------------------------------------------------------------------
/** A loop with one of its blanks changed: what the server is told. */
function lsChange(loop, blank, value) {
  if (blank === 'land' || blank === 'cwd') return { [blank]: value };
  if (blank === 'asking') return { when: { asking: Number(value) } };

  if (blank === 'effort') {
    // your own words follow it, where they say one
    const say = loop.say?.replace(/\bat (?:low|medium|high|xhigh|max) effort\b/, `at ${value} effort`);

    return { args: { ...loop.args, effort: value }, ...(say && { say }) };
  }

  if (blank === 'asks') {
    return { args: { ...loop.args, asks: value === 'post' || value === 'conflict' ? undefined : value } };
  }

  if (blank === 'ping' || blank === 'most') {
    return { args: { ...loop.args, [blank === 'ping' ? 'every' : 'most']: Number(value) } };
  }

  if (blank === 'pace') return { when: { cron: loop.when.cron.replace(/^\S+/, value) } };
  const blanks = lcWhen(loop.when);

  if (blank === 'every') blanks.every = Number(value);
  else if (blank === 'at') blanks.at = value;
  else Object.assign(blanks, /^\d$/.test(value) ? { form: 'weekly', day: Number(value) } : { form: value });
  return { when: lcCron(blanks) };
}

/** Kept: a habit in the setup's `auto`, a standing yes, or a loop. Throws what the server said no to. */
async function lsKeep(id, patch) {
  if (lpLoop(id)) return api('PUT', `/api/loops/${encodeURIComponent(id)}`, patch);
  if (lsRule(id)) return api('PUT', `/api/always/${encodeURIComponent(id)}`, patch);
  state.config.auto = (await api('PUT', '/api/auto', { [id]: patch })).auto;
  lkDraw();
}

/** A sentence changed, or switched: kept, then drawn as it stands — what was refused goes back to what it was. */
async function lsSave(id, patch, el) {
  try {
    await lsKeep(id, patch);
  } catch (error) {
    note(el.closest('.lps, .lpsone, .lgtop, .lpph') || el, `Not changed: ${error.message}`, true);
    const row = el.closest('.lrown') || el.closest('.lps, .lgtop');

    if (row) row._drawn = null;
    else $('#lppage')._drawn = null;
  }

  await lpLoad();
}

/** A blank of a sentence chosen, on the page or in Settings › Loops. @param {HTMLSelectElement} box */
function lsBlank(box) {
  const blank = box.dataset.ls;

  if (!blank) return;
  const id = /** @type {HTMLElement} */ (box.closest('[data-id]')).dataset.id;
  const loop = lpLoop(id);

  void lsSave(
    id,
    loop ? lsChange(loop, blank, box.value) : { [blank]: blank === 'hold' ? Number(box.value) : box.value },
    box,
  );
}

$('#lppage').addEventListener('change', event => lsBlank(/** @type {HTMLSelectElement} */ (event.target)));

/** A button of one of the board's own pages. */
async function lsAct(act, el) {
  const id = lp.sel;

  if (act !== 'forget') return lsSave(id, { on: act === 'on' }, el);

  try {
    await api('DELETE', `/api/always/${encodeURIComponent(id)}`);
    lpSelect(null);
  } catch (error) {
    note(el, `Not done: ${error.message}`, true);
  }

  await lpLoad();
}

$('#lppage').addEventListener('click', event => {
  const target = /** @type {HTMLElement} */ (event.target);
  const act = /** @type {HTMLElement} */ (target.closest('[data-ls-act]'))?.dataset.lsAct;

  if (act) return void lsAct(act, target);
  const pane = /** @type {HTMLElement} */ (target.closest('[data-ls-set]'))?.dataset.lsSet;

  if (pane) return settingsAt(pane, pane === 'prs' ? '#erOn' : '#lkOn');
  if (target.closest('[data-go="sit"]')) return sitOpen();
  const chat = /** @type {HTMLElement} */ (target.closest('[data-ls-chat]'))?.dataset.lsChat;

  if (chat) return void openSession(chat, { locate: true });
  const row = /** @type {HTMLElement} */ (target.closest('.lps'));

  if (!row) return;
  if (target.closest('[data-ls-ask]')) return sitOpen(row.dataset.id);
  if (target.closest('select, input, .lslink, .ssel')) return; // a blank, its switch, a PR's link
  lpSelect(row.dataset.id);
});

$('#lppage').addEventListener('submit', event => {
  if (!(/** @type {HTMLElement} */ (event.target).matches('[data-ls-say]'))) return;
  event.preventDefault();
  const say = (lp.another || '').trim();

  lp.another = '';
  lgBox(null, say);
  if (say) void lgRead();
});

// ↑↓ go from one sentence to the next; from the page itself, which has the keys as it opens, to the first or the last
$('#lppage').addEventListener('keydown', event => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  const page = event.target === event.currentTarget;

  if (!step || !(page || /** @type {HTMLElement} */ (event.target).matches('.lpwk'))) return;
  const rows = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('#lppage .lpwk')]);

  if (!rows.length) return;

  const next = page ? rows.at(step > 0 ? 0 : -1) : rows[rows.indexOf(/** @type {HTMLElement} */ (event.target)) + step];

  event.preventDefault();
  next?.focus();
  next?.scrollIntoView({ block: 'nearest' });
});

// ---- behind ＋ -----------------------------------------------------------------------------------------------------------------
/** What comes with the board and is not on the page: never wanted, or let go of. */
const lsBehind = () =>
  (lp.data?.recipes || []).filter(recipe => {
    const had = lp.data.loops.filter(loop => loop.do === recipe.do);

    return !had.length || had.every(lsAside);
  });

function lsBehindHtml() {
  const rows = lsBehind();

  return rows.length
    ? `<section class="lpsaside"><h3 class="lgsh">Or one that is ready</h3>${rows
        .map(
          recipe =>
            `<div><p><b>${esc(recipe.name)}</b> ${esc(recipe.says)}</p><button type="button" class="btn" data-ls-add="${esc(recipe.id)}">Switch it on</button></div>`,
        )
        .join('')}</section>`
    : '';
}

$('#lppage').addEventListener('click', async event => {
  const button = /** @type {HTMLButtonElement} */ (/** @type {HTMLElement} */ (event.target).closest('[data-ls-add]'));

  if (!button) return;
  const recipe = lp.data.recipes.find(one => one.id === button.dataset.lsAdd);
  const had = lp.data.loops.find(loop => loop.do === recipe.do);

  button.disabled = true;

  try {
    if (had) await api('PUT', `/api/loops/${encodeURIComponent(had.id)}`, { on: true });
    else {
      const { id, name, when, do: what, land } = recipe;

      await api('POST', '/api/loops', { loop: { name, when, do: what, land, recipe: id } });
    }

    lp.box = null;
    lp.sel = null;
    await lpLoad();
  } catch (error) {
    button.disabled = false;
    note(button, `Not switched on: ${error.message}`, true);
  }
});
