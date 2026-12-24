// ---- loops with a goal (2026-12-14): everything under way, a loop's page, and what each thing asks ------------------
// A goal loop works on things — a PR, a branch, an error, a thread — and each stands somewhere: it asks you, a round is
// at work on it, it waits on someone else, it is done, or it is left alone. Loops opens on all of them, questions first;
// a loop's page is its own, with what it was told to remember. A question is answered where it is read: its points
// reworded or dropped, its buttons, or your words instead. The chats behind them are off the list (runOf); one row per
// loop that asks stands over the list instead (#lpasks).
//
// What you are writing lives in lp.drafts, never in the markup: a thing's node is kept while its markup is what it was
// (lgKids), so the stream's news never takes the keys from you, and a box drawn anew is filled from its draft.
const LG_ALL = '*'; // the overview's place among the loops' ids

const LG_STATES = {
  ask: 'Asks you',
  out: 'In the outbox',
  work: 'At work',
  wait: 'Waits on someone else',
  done: 'Done',
  off: 'Left alone',
};

const LG_ORDER = Object.keys(LG_STATES);
const LG_OVER = new Set(['done', 'off']);
const LG_OVER_MAX = 6; // the overview's newest of a state that is over, the rest behind a press

const isGoal = loop => loop?.do === 'goal';
const lgLoops = () => (lp.data?.loops || []).filter(isGoal);
const lgIn = (loop, kind) => loop.work.items.filter(item => item.state === kind);

/** The goal loops that ask you something, the one that asked first leading. */
const lgAsking = () =>
  lgLoops()
    .filter(loop => lgIn(loop, 'ask').length)
    .sort((left, right) => lgSince(left).localeCompare(lgSince(right)));

/** Since when a loop asks: its oldest question. */
const lgSince = loop =>
  lgIn(loop, 'ask')
    .map(item => item.at)
    .sort()[0] || '';

const lgNames = items =>
  items.length > 3
    ? `${items
        .slice(0, 2)
        .map(item => item.title)
        .join(', ')} and ${items.length - 2} more`
    : items.map(item => item.title).join(', ');

// ---- the list ---------------------------------------------------------------------------------------------------------
/** What a goal loop's row says under its name: what stands first — a question, work, a hold, its next look. */
function lgRowSays(loop) {
  const bits = [];
  const asks = lgIn(loop, 'ask').length;
  const work = lgIn(loop, 'work').length;
  const waits = lgIn(loop, 'wait').length;
  const out = lgIn(loop, 'out').length;

  if (loop.work.ended) return `Over · <time data-at="${esc(loop.work.ended)}"></time>`;
  if (!loop.on) bits.push('off');
  if (asks) bits.push('Asks you');
  if (out) bits.push(`${out > 1 ? `${out} ` : ''}in the outbox`);
  if (work) bits.push(`${work} at work`);

  if (loop.on && loop.holding) bits.push(`<span class="warn">${esc(loop.holding.said)}</span>`);
  else if (loop.on && loop.work.lookError) bits.push('<span class="warn">could not look</span>');
  else if (loop.work.looking) bits.push('looking now');
  else if (!asks && !work && !out && waits) bits.push(`waits on ${waits === 1 ? 'someone else' : `${waits} others`}`);
  if (loop.on && !asks && !work && loop.next) bits.push(`next look ${lpNext(loop.next)}`);

  return bits.join(' · ') || 'nothing to do';
}

function lgRowHtml(loop) {
  const asks = lgIn(loop, 'ask').length;

  return `<div class="lprow goal${loop.id === lp.sel && !lp.box ? ' sel' : ''}${loop.on && !loop.work.ended ? '' : ' off'}" role="option" aria-selected="${loop.id === lp.sel}" data-id="${esc(loop.id)}"><span class="lpg">${LP_GLYPH.loop}</span><span class="lpn">${esc(loop.name)}</span><span class="lpr">${asks ? `<b class="lgn" title="${asks === 1 ? 'A question' : `${asks} questions`}">${asks}<span class="vh"> ${asks === 1 ? 'question' : 'questions'}</span></b>` : ''}${loop.work.ended ? '' : `<input type="checkbox" class="sw" role="switch" data-switch="${esc(loop.id)}"${loop.on ? ' checked' : ''} aria-label="${esc(`${loop.name} on`)}" title="${loop.on ? 'On — click to turn it off' : 'Off — click to turn it on'}">`}</span><span class="lpm">${lgRowSays(loop)}</span></div>`;
}

/** The list's first rows: everything under way, then the loops with a goal, the ones that are over last. */
function lgListHtml() {
  const loops = lgLoops();
  const all = loops.flatMap(loop => loop.work.items);
  const count = kind => all.filter(item => item.state === kind).length;

  const says = [
    count('ask') && `${count('ask')} ${count('ask') === 1 ? 'asks' : 'ask'} you`,
    count('out') && `${count('out')} in the outbox`,
    count('work') && `${count('work')} at work`,
    count('wait') && `${count('wait')} waiting on others`,
  ].filter(Boolean);

  const finding = narrowing('loops'); // ⌘F's word: by its name, its goal, what it works on

  const shown = loops.filter(loop =>
    narrowed(
      'loops',
      loop.name,
      loop.prompt,
      loop.work.items.map(item => [item.title, item.url]),
    ),
  );

  const live = shown.filter(loop => !loop.work.ended);
  const over = shown.filter(loop => loop.work.ended);
  const sel = lp.sel === LG_ALL && !lp.box;

  const first = finding
    ? ''
    : `<div class="lprow all${sel ? ' sel' : ''}" role="option" aria-selected="${sel}" data-id="${LG_ALL}"><span class="lpg"><svg class="ic st" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h7"/></svg></span><span class="lpn">Everything under way</span><span class="lpr"></span><span class="lpm">${says.join(', ') || 'nothing yet'}</span></div>`;

  const goals =
    finding && !live.length
      ? ''
      : `<div class="lpg-h"><span>With a goal</span><span class="n">${live.length}</span></div>${live.length ? live.map(lgRowHtml).join('') : '<p class="lpnone">None. <button type="button" class="sklink" data-act="new">Say what one should do</button></p>'}`;

  return `${first}${goals}${over.length ? `<div class="lpg-h"><span>Over</span><span class="n">${over.length}</span></div>${over.map(lgRowHtml).join('')}` : ''}`;
}

// ---- what you are writing ---------------------------------------------------------------------------------------------
/** What you have of a question so far: its points as you left them, and your words. A new question begins anew. */
function lgDraft(item) {
  const key = item.ask ? item.at : '';
  const had = lp.drafts.get(item.id);

  if (had?.key === key) return had;
  const draft = { key, text: {}, drop: new Set(), edit: new Set(), say: had?.say || '' };

  lp.drafts.set(item.id, draft);
  return draft;
}

/** A box's words, by its `data-f`: `say:<item>`, `point:<item>:<point>`, `note:<id>`, `box`. */
function lgField(name, value) {
  const [kind, id, point] = name.split(':');

  if (kind === 'always') return alwaysField(name, value);
  if (kind === 'sit') return sitField(id, value);

  if (kind === 'box') {
    if (value !== undefined) lp.box.say = value;
    return lp.box?.say ?? '';
  }

  if (kind === 'note') {
    if (value !== undefined) lp.noteDrafts.set(id, value);
    return lp.noteDrafts.get(id) ?? lpLoop(lp.sel)?.work?.notes.find(note => note.id === id)?.text ?? '';
  }

  const item = lgItem(id);

  if (!item) return '';
  const draft = lgDraft(item);

  if (kind === 'say') {
    if (value !== undefined) draft.say = value;
    return draft.say;
  }

  if (value !== undefined) draft.text[point] = value;
  return draft.text[point] ?? lgPointText(item, point);
}

const lgPointText = (item, point) =>
  (point === 'body' ? item.ask?.body : item.ask?.points?.find(one => one.id === point)?.text) || '';

const lgItem = id =>
  lgLoops()
    .flatMap(loop => loop.work.items)
    .find(item => item.id === id) ||
  lp.data?.desk.find(item => item.id === id) ||
  null;

/** A question drawn again wherever it is read: on its loop's page, in the sitting (home/sitting.js). */
function lgAgain() {
  lpPageDraw();
  sitDraw();
}

/** The page's parts in order, each by its key: one whose markup is what it was keeps its node, and a box filled from
 *  its draft keeps the keys. `field` reads a box's words by its `data-f`: the PRs place has its own (prs/pr.js). */
function lgKids(el, parts, field = lgField) {
  const active = /** @type {HTMLInputElement} */ (document.activeElement);
  const within = el.contains(active);
  const held = within && active.dataset.f;
  const pressed = within && active.tagName === 'BUTTON' && lgButtonAt(active);
  const caret = held && [active.selectionStart, active.selectionEnd];

  if (el._drawn != null || [...el.children].some(child => !child._key)) el.textContent = '';
  el._drawn = null;

  const had = new Map([...el.children].map(child => [child._key, child]));
  const keep = new Set(parts.map(part => part.key));
  const tpl = document.createElement('template');

  for (const [key, child] of had) if (!keep.has(key)) child.remove();
  let at = el.firstElementChild;

  for (const { key, html } of parts) {
    let node = had.get(key);

    if (node?._drawn !== html) {
      tpl.innerHTML = html;
      const fresh = tpl.content.firstElementChild;

      Object.assign(fresh, { _key: key, _drawn: html });

      for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (fresh.querySelectorAll('[data-f]'))) {
        box.value = field(box.dataset.f);
      }

      node?.replaceWith(fresh);
      if (node && at === node) at = fresh;
      node = fresh;
    }

    if (node === at) at = at.nextElementSibling;
    else el.insertBefore(node, at);
  }

  if (held && document.activeElement !== active) {
    const box = /** @type {HTMLInputElement} */ (el.querySelector(`[data-f="${CSS.escape(held)}"]`));

    box?.focus({ preventScroll: true });
    if (box && caret[0] != null) box.setSelectionRange(caret[0], caret[1]);
  } else if (pressed && document.activeElement !== active) {
    /** @type {HTMLElement} */ (el.querySelector(pressed))?.focus({ preventScroll: true });
  }
}

/** A button found again once its part is drawn anew: the keys stay on it. */
function lgButtonAt(button) {
  const said = [...button.attributes].filter(one => one.name.startsWith('data-'));
  const item = button.closest('.lgi')?.dataset.item;

  return `${
    item ? `.lgi[data-item="${CSS.escape(item)}"] ` : ''
  }button${said.map(one => `[${one.name}="${CSS.escape(one.value)}"]`).join('')}`;
}

// ---- one thing a loop works on ------------------------------------------------------------------------------------------
const lgButton = (act, label, title = '', cls = '') =>
  `<button type="button" class="btn${cls}" data-lg="${act}"${title ? ` title="${esc(title)}"` : ''}>${label}</button>`;

/** A point of a question: where it goes, its exact words, and — when they may change — Edit and Drop. */
function lgPointHtml(item, point, draft, { drops, plain }) {
  const name = `point:${item.id}:${point.id}`;
  const dropped = draft.drop.has(point.id);
  const editing = draft.edit.has(point.id) && !dropped;
  const text = draft.text[point.id] ?? point.text ?? '';

  const words = editing
    ? `<textarea data-f="${esc(name)}" rows="3" aria-label="${esc(`Its words: ${point.where || ''}`)}"></textarea>`
    : text
      ? `<div class="lgpt${plain ? ' plain' : ' text'}">${plain ? esc(text) : md(text, item.cwd).html}</div>`
      : '';

  const tools = [
    point.edit && !dropped
      ? `<button type="button" class="lgq2" data-lg="edit" data-point="${esc(point.id)}">${editing ? 'Done' : 'Edit'}</button>`
      : '',
    drops
      ? `<button type="button" class="lgq2" data-lg="drop" data-point="${esc(point.id)}" aria-pressed="${dropped}">${dropped ? 'Put it back' : 'Drop'}</button>`
      : '',
  ].join('');

  return `<li class="lgp${dropped ? ' gone' : ''}"><div class="lgph"><code>${esc(point.where || '')}</code>${tools}</div>${words}</li>`;
}

/** The first button's words, after what you dropped. */
function lgMainWords(ask, choice, draft) {
  const points = ask.points || [];
  const left = points.filter(point => !draft.drop.has(point.id)).length;

  if (!points.length || left === points.length) return choice.t;
  if (ask.kind === 'stale') return left ? `Rebase ${left}` : '';
  if (ask.event === 'APPROVE') return choice.t;
  return left ? `Post ${left}` : ask.body ? 'Post the summary alone' : '';
}

const LG_MORE = { push: 'How it was done', send: 'What it looked into', plain: 'What it found' };

/** What a thing asks: its question, what would be posted, sent or pushed to the letter, its answers. */
function lgAskHtml(item) {
  const { ask } = item;
  const draft = lgDraft(item);
  const acting = lp.acting.get(item.id);
  const drops = ask.kind === 'review' || ask.kind === 'stale';
  const plain = ask.kind === 'send' || ask.kind === 'stale' || ask.kind === 'push';
  const opens = key => lp.open.has(`${item.id}:${key}`);

  const points = [
    ...(ask.body ? [{ id: 'body', where: 'the review’s own words', text: ask.body, edit: true, body: true }] : []),
    ...(ask.points || []),
  ];

  const buttons = ask.choices
    .map(choice => {
      const words = choice.main ? lgMainWords(ask, choice, draft) : choice.t;

      return `<button type="button" class="btn${choice.main ? ' main' : ''}" data-choice="${esc(choice.k)}"${acting || !words ? ' disabled' : ''}${choice.k === 'diff' ? ` aria-expanded="${opens('diff')}"` : ''}>${esc(acting === choice.k ? `${words || choice.t}…` : choice.k === 'diff' && opens('diff') ? 'Hide the diff' : words || 'Nothing left to post')}</button>`;
    })
    .join('');

  const extra = [
    ask.more
      ? `<button type="button" class="lgq2" data-lg="more" aria-expanded="${opens('more')}">${LG_MORE[ask.kind] || 'More'}</button>`
      : '',
    ask.dropped?.length
      ? `<button type="button" class="lgq2" data-lg="dropped" aria-expanded="${opens('dropped')}">${ask.dropped.length} ${ask.dropped.length === 1 ? 'finding it dropped itself' : 'findings it dropped itself'}</button>`
      : '',
  ].join('');

  const about = item.always;

  const answers =
    about && alwaysAt(item.id, about)
      ? `${alwaysHtml(about)}<button type="button" class="btn main" data-lg="alwaysyes"${acting ? ' disabled' : ''}>${about.what === 'push' ? 'Always, and push this one' : 'Always, and post this one'}</button><button type="button" class="btn" data-lg="alwaysno">Back</button>`
      : `${buttons}${about ? `<button type="button" class="btn" data-lg="always" title="Let ones like this go without asking you"${acting ? ' disabled' : ''}>Always…</button>${alwaysOffer(about)}` : ''}${lgSayHtml(item, 'or say what to do instead')}`;

  const diff = opens('diff') && (lp.views.get(`${item.id}:${item.at}:diff`) || '<p class="lpnone">Reading…</p>');

  return `<div class="lgq" role="group" aria-label="${esc(`${item.title} asks`)}"><p class="lgqq">${ticks(esc(ask.q))}</p>${points.length ? `<ul class="lgps">${points.map(point => lgPointHtml(item, point, draft, { drops: drops && !point.body, plain })).join('')}</ul>` : ''}${extra ? `<div class="lgx">${extra}</div>` : ''}${opens('more') && ask.more ? `<div class="lgmd text">${md(ask.more, item.cwd).html}</div>` : ''}${opens('dropped') && ask.dropped?.length ? `<ul class="lgdr">${ask.dropped.map(one => `<li>${ticks(esc(one))}</li>`).join('')}</ul>` : ''}${diff ? `<div class="lgdiff">${diff}</div>` : ''}${lgWrongHtml(item)}<div class="lgbs">${answers}</div></div>`;
}

/** What goes without you, as it will read there: when, Stop, and Send now. */
function lgOutHtml(item) {
  const { ask } = item;

  const points = [
    ...(ask.body ? [{ id: 'body', where: 'the review’s own words', text: ask.body }] : []),
    ...(ask.points || []),
  ].map(point => ({ ...point, edit: false }));

  return `<div class="lgq" role="group" aria-label="${esc(`${item.title}, in the outbox`)}"><p class="lgqq">Goes <span class="outgo" data-goes="${esc(item.goes)}"></span></p>${points.length ? `<ul class="lgps">${points.map(point => lgPointHtml(item, point, lgDraft(item), { drops: false, plain: ask.kind === 'push' })).join('')}</ul>` : ''}<div class="lgbs">${outBtns(item.id)}</div></div>`;
}

const lgWrongHtml = item =>
  lp.wrong.has(item.id) ? `<p class="lgerr" role="alert">${esc(lp.wrong.get(item.id))}</p>` : '';

/** Your own words to it: the next round's first. */
const lgSayHtml = (item, hint) =>
  `<form class="lgsay" data-say="${esc(item.id)}"><input type="text" data-f="say:${esc(item.id)}" placeholder="${esc(hint)}" aria-label="${esc(`Say something to the loop about ${item.title}`)}" autocomplete="off"${lp.acting.has(item.id) ? ' disabled' : ''}></form>`;

const LG_WHY = {
  new: 'it was new',
  news: 'there was news',
  answer: 'your answer',
  hand: 'by hand',
  clock: 'on time',
  early: 'before you opened it',
};

/** Its rounds, newest first: when, why, how long, what came of each. */
function lgRoundsHtml(item) {
  const rounds = lp.rounds.get(item.id);

  if (!rounds) return '<p class="lpnone">Reading its rounds…</p>';
  if (!rounds.length) return '<p class="lpnone">No round yet.</p>';

  return `<ol class="lgrs">${rounds
    .map(
      run =>
        `<li><b>Round ${run.round}</b><span class="when">${esc(lpAt(run.at))}</span><span class="why">${esc([LG_WHY[run.why] || run.why, lpTookWords(lpTook(run))].join(', '))}</span><span class="said${run.ok === false ? ' err' : ''}">${ticks(esc(run.ok === false ? run.error || run.said || 'It failed' : (run.said || '').replace(/^Round \d+[:.]\s*/, '')))}</span></li>`,
    )
    .join('')}</ol>`;
}

/** Where an address goes, as a button says it. */
const lgWhere = url =>
  /^https:\/\/github\.com\//.test(url)
    ? 'Open it on GitHub'
    : /\.slack\.com\//.test(url)
      ? 'Open it in Slack'
      : /\/browse\//.test(url)
        ? 'Open the ticket'
        : 'Open it';

/** A thing opened: what you can do with it any time, and its rounds. */
function lgMoreHtml(item) {
  const over = LG_OVER.has(item.state);

  const acts = [
    item.url ? lgButton('link', lgWhere(item.url)) : '',
    item.session && !item.running
      ? lgButton('chat', 'Open its chat', 'Its one chat, through every round: on your list till the next one begins')
      : '',
    item.running ? lgButton('stop', 'Stop this round', 'What it did so far is in its chat') : '',
    item.state === 'wait' ? lgButton('back', 'Another round now') : over ? lgButton('back', 'Take it up again') : '',
    item.running || over ? '' : lgButton('leave', 'Leave it alone', 'The loop does nothing more on it'),
  ].join('');

  return `<div class="lgmore"><div class="lgbs">${acts}${item.state === 'ask' || item.state === 'out' || item.state === 'work' ? '' : lgSayHtml(item, 'say something to it')}</div>${item.state === 'ask' ? '' : lgWrongHtml(item)}${lgRoundsHtml(item)}</div>`;
}

/** What it says of itself now. */
function lgSaid(loop, item) {
  const said = item.said === 'Next in line.' ? '' : item.said;

  if (item.running) return [said, `Round ${item.round} is at work.`].filter(Boolean).join(' ');

  if (item.line) {
    if (!loop.on && item.said === 'Next in line.') return 'Waits: the loop is off.';

    return item.hold === 'open'
      ? `${said} Its chat is open here: the next round waits for you to close it.`.trim()
      : `${said} Next in line.`.trim();
  }

  return item.news ? `${said} There is news: the next round begins once it settles.` : said;
}

/** A thing a loop works on: where it stands, what it says, its question; opened, its rounds too. `named`: its loop's
 *  name, where several loops' are together. */
function lgItemHtml(loop, item, named) {
  const open = lp.open.has(item.id);
  const sub = [item.sub, named && loop.name !== item.title ? loop.name : ''].filter(Boolean);

  return `<article class="lgi" data-loop="${esc(loop.id)}" data-item="${esc(item.id)}" data-s="${item.state}"><i class="lgd" aria-hidden="true"></i><button type="button" class="lgt" data-lg="open" aria-expanded="${open}" title="${open ? 'Less' : 'Its rounds, its chat'}"><b>${esc(item.title)}</b>${sub.length ? ` <span>${sub.map(esc).join(' · ')}</span>` : ''}<span class="vh">, ${LG_STATES[item.state]}</span></button><time data-at="${esc(item.since || item.at)}"></time><p class="lgs">${ticks(esc(lgSaid(loop, item)))}</p>${item.state === 'ask' && item.ask ? lgAskHtml(item) : item.state === 'out' ? lgOutHtml(item) : ''}${open ? lgMoreHtml(item) : ''}</article>`;
}

/** Things by where they stand, as the page's parts: a head for each state, what is over folded past the newest few. */
function lgStateParts(entries, named) {
  return LG_ORDER.flatMap(kind => {
    const here = entries
      .filter(([, item]) => item.state === kind)
      .sort(([, left], [, right]) =>
        kind === 'ask' ? left.at.localeCompare(right.at) : right.at.localeCompare(left.at),
      );

    if (!here.length) return [];
    const whole = !LG_OVER.has(kind) || here.length <= LG_OVER_MAX || lp.open.has(`:${kind}`);
    const shown = whole ? here : here.slice(0, LG_OVER_MAX);

    return [
      { key: `h:${kind}`, html: `<h3 class="lgsh">${LG_STATES[kind]} <span>${here.length}</span></h3>` },
      ...shown.map(([loop, item]) => ({ key: `i:${item.id}`, html: lgItemHtml(loop, item, named) })),
      ...(whole
        ? []
        : [
            {
              key: `m:${kind}`,
              html: `<button type="button" class="lgq2 lgall" data-lg="rest" data-kind="${kind}">${here.length - shown.length} more</button>`,
            },
          ]),
    ];
  });
}

// ---- the overview, and a loop's page ------------------------------------------------------------------------------------
/** Everything under way, over every loop: what Loops opens on. */
function lgOverview() {
  const entries = lgLoops().flatMap(loop => loop.work.items.map(item => [loop, item]));

  return [
    { key: 'top', html: '<header class="lgtop"><h2>Everything under way</h2></header>' },
    ...(entries.length
      ? lgStateParts(entries, true)
      : [
          {
            key: 'none',
            html: lgLoops().length
              ? '<p class="lpnone lgnone">Nothing yet: your loops have found nothing to work on.</p>'
              : '<p class="lpnone lgnone">What your loops work on is listed here, what asks you first. <button type="button" class="sklink" data-lg="new">Say what one should keep doing</button></p>',
          },
        ]),
  ];
}

/** When it looked last and looks next, and what came of it. */
function lgLookHtml(loop) {
  const { work } = loop;
  const bits = [];

  if (work.looking) bits.push('Looking now…');

  if (work.lookError) {
    bits.push(`<span class="err">Its last look failed: ${esc(work.lookError.replace(/\.$/, ''))}.</span>`);
  } else if (work.lookedAt) {
    bits.push(`${esc(work.lookSaid || 'Looked')} <time data-at="${esc(work.lookedAt)}"></time>`);
  }

  if (loop.on && loop.next && !work.ended) bits.push(`Next look ${lpNext(loop.next)}`);
  return bits.length ? `<p class="lglook">${bits.join(' · ')}</p>` : '';
}

/** What holds it, or that it is off or over. */
function lgHoldHtml(loop) {
  if (loop.work.ended) {
    return '<div class="lphold over">It is over: nothing of it is left to do. It goes in a few days.</div>';
  }

  if (!loop.on) {
    return `<div class="lphold off">It is off: nothing new begins. <button type="button" class="btn" data-page-act="onoff">Turn it on</button></div>`;
  }

  return loop.held
    ? '<div class="lphold">Held after two failures in a row. <button type="button" class="btn" data-page-act="resume">Resume it</button></div>'
    : loop.holding
      ? `<div class="lphold">Holding: ${esc(loop.holding.said)}${loop.holding.until ? `, till <span data-in="${esc(loop.holding.until)}"></span>` : ''}. What you answer still goes.${lpCapButton(loop)}</div>`
      : '';
}

/** What it was told to remember: yours, and what it wrote down from your answers. Read before every round. */
function lgNotesHtml(loop) {
  const { notes } = loop.work;

  return `<section class="lgnotes"><h3 class="lgsh">What it remembers <span>${notes.length || ''}</span></h3><p class="lpsays">Read before every round. It writes some down from what you drop and say; change any of them.</p><ul>${notes
    .map(note =>
      lp.noteEdit === note.id
        ? `<li><form data-note="${esc(note.id)}"><textarea data-f="note:${esc(note.id)}" rows="2" aria-label="The note"></textarea><button type="submit" class="btn">Save</button></form></li>`
        : `<li><span>${ticks(esc(note.text))}</span><button type="button" class="lgq2" data-note-act="edit" data-note="${esc(note.id)}">Edit</button><button type="button" class="lgq2" data-note-act="drop" data-note="${esc(note.id)}">Forget</button></li>`,
    )
    .join(
      '',
    )}</ul><form class="lgsay" data-note="new"><input type="text" data-f="note:new" placeholder="add a note: no remarks on naming, for one" aria-label="A new note" autocomplete="off"></form></section>`;
}

/** A goal loop's page: its sentence, what it does and never does, what it works on, what it remembers. */
function lgPage(loop) {
  const { facts, items, say } = loop.work;

  const fact = (name, text) => `<div><dt>${name}</dt><dd>${esc(text)}</dd></div>`;

  const top = `<header class="lgtop"><h2>${LP_GLYPH.loop}${esc(loop.name)}</h2><span class="lpkind">${esc(facts.kind)}</span><span class="grow"></span>${loop.work.ended ? '' : `<button type="button" class="btn" data-page-act="look"${loop.work.looking ? ' disabled' : ''}>${loop.work.looking ? 'Looking…' : 'Look now'}</button><button type="button" class="btn" data-page-act="onoff">${loop.on ? 'Pause' : 'Turn on'}</button>${loop.on ? '' : wkBtn(`loop:${loop.id}`)}<button type="button" class="btn" data-page-act="edit">Edit</button>`}<button type="button" class="btn quiet" data-page-act="delete">${lp.delArmed === loop.id ? 'Delete it?' : 'Delete'}</button><p class="lggoal">${esc(say)}</p><dl class="lgfacts">${fact('Looks', facts.looks)}${fact('Each round', facts.round)}${fact('Asks you', facts.asks)}${fact('Alone', facts.alone)}${fact('Never', facts.never)}${fact('Ends', facts.ends)}${fact('Runs a day', lpCapWords(loop))}</dl>${loop.on ? '' : wkHtml(`loop:${loop.id}`)}${lgLookHtml(loop)}${lgHoldHtml(loop)}</header>`;

  return [
    { key: `top:${loop.id}`, html: top },
    ...(items.length
      ? lgStateParts(
          items.map(item => [loop, item]),
          false,
        )
      : [
          {
            key: 'none',
            html: `<p class="lpnone lgnone">${loop.work.looking ? 'Looking…' : 'Nothing found yet.'}</p>`,
          },
        ]),
    { key: 'notes', html: lgNotesHtml(loop) },
  ];
}

/** The page drawn when it is a goal's: the overview or one loop. False for a loop of the other sort. */
function lgDraw() {
  const page = $('#lppage');
  const loop = lpLoop(lp.sel);

  if (lp.sel !== LG_ALL && !isGoal(loop)) return false;
  lgKids(page, loop ? lgPage(loop) : lgOverview());

  for (const id of lp.open) if (!id.includes(':') && !lp.rounds.has(id)) lgRounds(id);
  fillAges(page);
  highlight(page);
  return true;
}

/** An open thing's rounds, read again when it moved. */
async function lgRounds(id) {
  const loop = lgLoops().find(one => one.work.items.some(item => item.id === id));

  if (!loop) return void lp.open.delete(id);
  const had = lp.rounds.get(id);

  if (!had) lp.rounds.set(id, null);

  try {
    const { rounds } = await api('GET', `/api/loops/${encodeURIComponent(loop.id)}/items/${id}`);

    lp.rounds.set(id, rounds);
  } catch {
    lp.rounds.set(id, had || []); // what it had: the next news asks again
  }

  if (lp.on) lpPageDraw();
}

/** The stream's news: an open thing whose rounds moved is asked for them again, one gone is let go. */
function lgNews() {
  const items = new Map([...lgLoops().flatMap(loop => loop.work.items), ...lp.data.desk].map(item => [item.id, item]));

  for (const id of [...lp.open]) {
    const [item] = id.split(':');

    if (!item) continue; // a state's rest, unfolded
    if (!items.has(item)) lp.open.delete(id);
    else if (item === id && lp.rounds.get(id) && lp.rounds.get(id).length !== items.get(id).rounds) lgRounds(id);
    else if (item === id && lp.rounds.get(id)?.[0]?.end == null && !items.get(id).running) lgRounds(id);
  }

  for (const map of [lp.drafts, lp.wrong, lp.rounds]) for (const id of map.keys()) if (!items.has(id)) map.delete(id);
}

/** An answer sent: the question stays, its buttons still, till the board has said what came of it. Whether it went. */
async function lgAnswer(loopId, item, body) {
  if (lp.acting.has(item.id)) return false;
  lp.acting.set(item.id, body.choice);
  lp.wrong.delete(item.id);
  lgAgain();
  let went = true;

  try {
    if (item.desk) await lgDeskAnswer(item, body);
    else await api('POST', `/api/loops/${encodeURIComponent(loopId)}/items/${item.id}/answer`, body);
    lp.drafts.delete(item.id);
    await lpLoad();
  } catch (error) {
    went = false;
    lp.wrong.set(item.id, `${error.message[0].toUpperCase()}${error.message.slice(1).replace(/\.?$/, '.')}`);
  }

  lp.acting.delete(item.id);
  lgAgain();
  return went;
}

/** …of the PRs place's own, by the calls its buttons there make: a PR that moved since is refused. */
function lgDeskAnswer({ desk: url, head, ask }, { choice, ...body }) {
  const act = { post: 'post', push: 'push', no: 'away', review: 'review' }[choice] || 'say';

  return api('POST', `/api/prs/${act}`, {
    url,
    head,
    ...(act === 'post' && { event: ask.event, points: body.points, body: body.body ?? ask.body }),
    ...(act === 'push' && { answers: body.points }),
    ...(act === 'say' && { choice, ...body }),
  });
}

/** One of a question's answers pressed. */
function lgChoose(loopId, item, choice) {
  const draft = lgDraft(item);

  if (choice === 'read') return item.desk ? ppGo(item.desk) : lpOpenPage(item.url, item.title);
  if (choice === 'diff') return lgDiff(loopId, item);

  const points = (item.ask.points || [])
    .map(point => ({
      id: point.id,
      ...(draft.text[point.id] !== undefined && { text: draft.text[point.id] }),
      ...(draft.drop.has(point.id) && { drop: true }),
    }))
    .filter(point => point.drop || point.text !== undefined);

  return lgAnswer(loopId, item, { choice, points, ...(draft.text.body !== undefined && { body: draft.text.body }) });
}

/** Always, and this one: the yes that lasts is kept first, then the answer goes as it was. */
async function lgAlways(loopId, item) {
  const main = item.ask.choices.find(choice => choice.main);

  try {
    await alwaysGive();
  } catch (error) {
    lp.wrong.set(item.id, error.message);
    return lgAgain();
  }

  return lgChoose(loopId, item, main.k);
}

async function lgDiff(loopId, item) {
  const key = `${item.id}:${item.at}:diff`;

  lgToggle(`${item.id}:diff`);
  if (lp.views.has(key)) return;

  try {
    const { diff, patch } = await api(
      'GET',
      item.desk
        ? `/api/prs/fixed?url=${encodeURIComponent(item.desk)}`
        : `/api/loops/${encodeURIComponent(loopId)}/items/${item.id}/diff`,
    );

    lp.views.set(key, lpDiffHtml(diff ?? patch));
  } catch (error) {
    lp.views.set(key, `<p class="lpnone">Could not read it: ${esc(error.message)}</p>`);
  }

  lgAgain();
}

function lgToggle(key) {
  if (!lp.open.delete(key)) lp.open.add(key);
  lgAgain();
}

/** Its one chat, opened: on the list till the loop's next round. */
async function lgOpenChat(loopId, item, el) {
  try {
    const { session } = await api('POST', `/api/loops/${encodeURIComponent(loopId)}/items/${item.id}/open`);

    await waitForChat(session);
    await openSession(session, { locate: true });
  } catch (error) {
    note(el, error.message, true);
  }
}

async function lgSaveNotes(loop, notes, el) {
  try {
    await api('PUT', `/api/loops/${encodeURIComponent(loop.id)}/notes`, { notes });
    lp.noteEdit = null;
    lp.noteDrafts.clear();
    await lpLoad();

    // the box for a new one, empty again
    const box = /** @type {HTMLInputElement} */ ($('#lppage [data-f="note:new"]'));

    if (box) box.value = '';
  } catch (error) {
    note(el, `Not saved: ${error.message}`, true);
  }
}

// ---- its clicks and keys --------------------------------------------------------------------------------------------------
/** A button of a question's, in `root`: the loop's page or the sitting. False when it is none of a question's. */
function lgPress(button, root) {
  const row = button.closest('.lgi');
  const item = row && lgItem(row.dataset.item);

  if (!item) return false;
  const act = button.dataset.lg;
  const draft = lgDraft(item);
  const point = button.dataset.point;
  const at = `[data-item="${CSS.escape(item.id)}"]`;
  const focus = selector => /** @type {HTMLElement} */ (root.querySelector(selector))?.focus();

  if (button.dataset.choice) lgChoose(row.dataset.loop, item, button.dataset.choice);
  else if (button.dataset.outAct) void outAct(button.dataset.id, button.dataset.outAct, button);
  else if (act === 'open') {
    lp.rounds.delete(item.id);
    lgToggle(item.id);
  } else if (act === 'always' || act === 'alwaysno') {
    alwaysOpen(act === 'always' ? item.id : '', act === 'always' ? item.always : null);
    lgAgain();
    focus(`${at} .alsent select`);
  } else if (act === 'alwaysyes') lgAlways(row.dataset.loop, item);
  else if (act === 'more' || act === 'dropped') lgToggle(`${item.id}:${act}`);
  else if (act === 'link') lpOpenPage(item.url, item.title);
  else if (act === 'chat') lgOpenChat(row.dataset.loop, item, button);
  else if (act === 'leave' || act === 'back' || act === 'stop') lgAnswer(row.dataset.loop, item, { choice: act });
  else if (act === 'drop' || act === 'edit') {
    const set = draft[act];

    if (!set.delete(point)) set.add(point);
    lgAgain();

    if (act === 'edit' && set.has(point)) focus(`[data-f="point:${item.id}:${CSS.escape(point)}"]`);
    else focus(`${at} [data-lg="${act}"][data-point="${CSS.escape(point)}"]`);
  } else return false;

  return true;
}

/** Your words to a thing sent, from its box. False when the form is another's. */
function lgSaySent(form) {
  const item = form.dataset.say && lgItem(form.dataset.say);
  const words = item && lgDraft(item).say.trim();

  if (!item) return false;
  if (words) lgAnswer(form.closest('.lgi').dataset.loop, item, { choice: 'say', words });
  return true;
}

$('#lppage').addEventListener('click', event => {
  const button = event.target.closest('button');

  if (!button) return;
  const loop = lpLoop(lp.sel);

  if (button.dataset.lg === 'new') return lgBox();
  if (button.dataset.lg === 'rest') return lgToggle(`:${button.dataset.kind}`);
  if (!button.dataset.noteAct || !loop) return void lgPress(button, $('#lppage'));
  const id = button.dataset.note;

  if (button.dataset.noteAct === 'drop') {
    return lgSaveNotes(
      loop,
      loop.work.notes.filter(one => one.id !== id),
      button,
    );
  }

  lp.noteEdit = id;
  lpPageDraw();
  $(`#lppage [data-f="note:${CSS.escape(id)}"]`)?.focus();
});

$('#lppage').addEventListener('input', event => {
  const name = event.target.dataset?.f;

  if (name) lgField(name, event.target.value);
});

$('#lppage').addEventListener('submit', event => {
  event.preventDefault();
  const form = /** @type {HTMLElement} */ (event.target);
  const loop = lpLoop(lp.sel);

  if (lgSaySent(form)) return;

  if (form.dataset.note && loop) {
    const id = form.dataset.note;
    const text = lgField(`note:${id}`).trim();
    const { notes } = loop.work;

    if (!text) return;

    lgSaveNotes(
      loop,
      id === 'new' ? [...notes, { text }] : notes.map(one => (one.id === id ? { ...one, text } : one)),
      form,
    );
  }
});

// ---- over the chat list, and on Home: one row per loop that asks -----------------------------------------------------------
/** The loops that ask, over the list: one row each, however many questions. No card, no lane: their chats are out of
 *  sight, and this is what stands for them. */
function lgAsksDraw() {
  const asking = placeBar() ? [] : lgAsking();
  const box = /** @type {HTMLElement} */ ($('#lpasks'));

  box.hidden = !asking.length;

  setHtml(
    box,
    asking.length
      ? `<h2 class="lgah">Your loops ask</h2>${asking
          .map(loop => {
            const asks = lgIn(loop, 'ask');

            return `<button type="button" class="lgar" data-loop="${esc(loop.id)}" title="${esc(`${asks.length === 1 ? asks[0].ask?.q || asks[0].said : `${asks.length} questions`} — answer it here`)}">${LP_GLYPH.loop}<b>${esc(loop.name)}</b><span class="lgn">${asks.length}<span class="vh"> ${asks.length === 1 ? 'question' : 'questions'}</span></span><small>${esc(asks.length === 1 ? [asks[0].title === loop.name ? '' : asks[0].title, asks[0].ask?.q || asks[0].said].filter(Boolean).join(': ') : lgNames(asks))}</small></button>`;
          })
          .join('')}`
      : '',
  );
}

$('#lpasks').addEventListener('click', event => {
  const row = event.target.closest('[data-loop]');

  if (row) sitOpen(row.dataset.loop);
});

/** To a loop's questions: its page, its first one in view. */
function lgGo(loopId, itemId = '') {
  loopsAt(loopId);

  requestAnimationFrame(() => {
    const row = itemId ? $(`#lppage .lgi[data-item="${CSS.escape(itemId)}"]`) : $('#lppage .lgi[data-s="ask"]');

    row?.scrollIntoView({ block: itemId ? 'center' : 'nearest' });
  });
}

/** A loop that asks, among what wants you on Home. */
const lgHomeRows = () =>
  lgAsking().map(loop => {
    const asks = lgIn(loop, 'ask');

    return `<button type="button" class="hitem" data-run="" data-loop="${esc(loop.id)}" data-k="loop" title="${esc(`${loop.name} — answer in Loops`)}"><i class="hlg" aria-hidden="true">${LP_GLYPH.loop}</i><span class="ht">${esc(loop.name)}</span><time data-at="${esc(lgSince(loop))}"></time><span class="hw">${asks.length === 1 ? `${asks[0].title === loop.name ? '' : `<b>${esc(asks[0].title)}</b> `}${ticks(esc(asks[0].ask?.q || asks[0].said))}` : `<b>${asks.length} questions</b>: ${esc(lgNames(asks))}`}</span></button>`;
  });
