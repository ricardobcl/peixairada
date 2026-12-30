// ---- an open PR (2026-12-22): what it needs, in front of you, and what you can do about it at its foot -------------
// Its row says what there is to do, GitHub's whole answer (GET /api/prs/look) what there is to read: the comments that
// wait on you with a box under each, what a check said as it failed, what changed since you last looked, the review
// Claude wrote. One lead line, the thing itself, then the foot: one solid button, the others quiet, Not now at its end.
// What you are writing lives in pp.words and pp.work, so news redraws the rest and never a box you are in (lgKids).
const PP_LINES = 160; // of a diff shown where something is decided; the rest on Changes
const PP_VERDICTS = { REQUEST_CHANGES: 'Changes', COMMENT: 'Comment', APPROVE: 'Approve' };
const PP_MERGES = { rebase: 'Rebase and merge', squash: 'Squash and merge', merge: 'Merge with a commit' };

const ppLook = url => pp.looks.get(url)?.data || null;
const ppWord = (url, field) => pp.words.get(`${url}|${field}`);
const ppWaiting = look => (look?.talks || []).filter(talk => talk.waits);

const ppMany = (count, one, many = `${one}s`) =>
  `${['No', 'One', 'Two', 'Three', 'Four'][count] || count} ${count === 1 ? one : many}`;

/** Why a row is here, begun as a sentence: a person's name stays as they write it. */
const ppCap = why =>
  /^(?:an? |it[’ ]|its |changed |no |waiting |still )/.test(why) ? why[0].toUpperCase() + why.slice(1) : why;

const ppLow = text => text[0].toLowerCase() + text.slice(1);
const ppAgo = at => `<time data-at="${esc(at)}"></time> ago`;
const ppNames = list => (list.length > 2 ? `${list[0]} and ${list.length - 1} others` : list.join(' and '));

const ppBtn = (act, text, { main = false, title = '', arg = '', off = false } = {}) =>
  `<button type="button" class="btn${main ? ' main' : ''}" data-pp="${act}"${arg !== '' ? ` data-arg="${esc(arg)}"` : ''}${title ? ` title="${esc(title)}"` : ''}${off ? ' disabled' : ''}>${esc(text)}</button>`;

const ppLead = (html, cls = '') => ({ key: 'lead', html: `<p class="pplead${cls}" role="status">${html}</p>` });

/** Words as their writer meant them: marked up, their code in boxes, as in the transcript. */
const ppMd = (text, cls = 'text', tag = 'div') => {
  const said = md(text);

  return `<${tag} class="${cls} ${said.cls}">${said.html}</${tag}>`;
};

const ppText = (key, text) => ({ key, html: ppMd(text, 'pptext text') });

// ---- what there is to read ---------------------------------------------------------------------------------------------
/** GitHub's whole answer for the open PR: asked when it opens, when its row moved, and after anything you did. */
function ppFresh(url, now = false) {
  const row = ppRow(url);
  const had = pp.looks.get(url);

  if (!had?.data || now || (row && (row.head !== had.data.head || row.updated > had.data.updated))) {
    return void ppRead(url, now);
  }

  if (!row || had.row === ppSays(row)) return;

  // Claude's part of it is the board's own to say; anything else that changed, GitHub is asked
  const claude = JSON.stringify(row.claude) !== JSON.stringify(had.data.row?.claude ?? null);

  had.row = ppSays(row);
  if (claude) void ppHear(url);
  else void ppRead(url);
}

/** What a row says that its look is drawn by. */
const ppSays = row => JSON.stringify([row.tab, row.group, row.why, row.state, row.claude]);

/** What Claude has on the open PR, read off the board alone. */
async function ppHear(url) {
  const look = ppLook(url);
  const now = await api('GET', `/api/prs/claude?url=${encodeURIComponent(url)}`).catch(() => null); // the next one asks again

  if (!now || !look || ppLook(url) !== look) return;
  look.claude = now.claude;
  if (now.row) look.row = now.row;
  if (url === pp.sel) ppDraw();
}

async function ppRead(url, now = false) {
  const had = pp.looks.get(url) || { data: null, error: '' };

  if (had.asking && !now) return;
  const asking = Symbol(url);

  pp.looks.set(url, { ...had, asking });
  const row = ppRow(url);
  let next;

  try {
    const data = await api('GET', `/api/prs/look?url=${encodeURIComponent(url)}`);

    next = { data, error: '', row: ppSays(data.row || row || {}) };
  } catch (error) {
    next = { data: had.data, error: error.message, row: row ? ppSays(row) : '' };
  }

  if (pp.looks.get(url)?.asking !== asking) return; // a later one is on its way
  pp.looks.set(url, next);
  if (had.data && next.data) ppMoved(url, had.data, next.data);

  // what it was read for: a check's last lines, what changed since you looked
  if (next.data) {
    for (const check of ppFailing(next.data).slice(0, 1)) if (check.job) void ppLog(url, check.job);
    if (ppSince(url, next.data)) void ppDiff(url, ppSince(url, next.data));
    else if (next.data.row?.group === 'merge') void ppDiff(url);
    if (url === pp.sel && pp.view === 'diff') void ppDiff(url);
  }

  if (url === pp.sel) ppDraw();
  sitDraw(); // it may be in the sitting (home/sitting-prs.js)
}

/** A look over another you had in front of you: a merge at its second press is asked anew when GitHub would not have it
 *  now, or when a commit came in; that one is said, the one you were reading kept, and your next yes held (ppHeld). */
function ppMoved(url, had, look) {
  const came = look.head !== had.head;

  if (pp.sure?.url === url && (came || look.merge.why)) pp.sure = null;
  if (!came || (look.pusher === look.me && pp.pushed.delete(url))) return;
  if (!ppSince(url, look)) pp.since.set(url, had.head); // after a review of yours, all there is since it stands
  pp.moved.add(url);
}

/** Who pushed, begun as a sentence: yours may be another chat's Claude's. */
const ppCame = look => (look.pusher === look.me ? 'A push of yours came in' : `${look.pusher} pushed`);

const ppChanged = look =>
  `This is what ${look.pusher === look.me ? 'a push of yours' : esc(look.pusher)} changed while you were reading:`;

/** That it moved, where nothing else on the page says so. */
const ppCamePart = (url, look) =>
  pp.moved.has(url)
    ? [{ key: 'came', html: `<p class="ppwrong" role="status">${esc(ppCame(look))} while you were reading.</p>` }]
    : [];

const ppFailing = look => look.checks.filter(check => check.s === 'fail');

/** The commit to show the changes since, or '': the one you were reading as it moved, else your last review's. */
function ppSince(url, look = ppLook(url)) {
  if (!look || look.row?.mine) return pp.since.get(url) || '';
  const since = pp.since.get(url) || (look.reviewed?.oid !== look.head && look.reviewed?.oid) || '';

  return since === look.head ? '' : since;
}

const ppDiffKey = (url, since) => `${url}@${ppLook(url)?.head || ''}^${since}`;

async function ppDiff(url, since = '') {
  const key = ppDiffKey(url, since);

  if (pp.diffs.has(key)) return;
  pp.diffs.set(key, null); // on its way

  try {
    const { diff } = await api('GET', `/api/prs/diff?url=${encodeURIComponent(url)}${since ? `&since=${since}` : ''}`);

    pp.diffs.set(key, { diff });
  } catch (error) {
    pp.diffs.set(key, { error: error.message });
  }

  if (pp.diffs.size > 60) pp.diffs.delete(pp.diffs.keys().next().value);
  if (url === pp.sel) ppDraw();
}

async function ppLog(url, job) {
  const key = `${url}:${job}`;

  if (pp.logs.has(key)) return;
  pp.logs.set(key, null);

  const said = await api('GET', `/api/prs/log?url=${encodeURIComponent(url)}&job=${job}`).then(
    ({ log }) => log,
    () => '', // GitHub keeps a log only so long: the check's own words stand alone
  );

  pp.logs.set(key, said);
  if (url === pp.sel) ppDraw();
}

// ---- a diff ------------------------------------------------------------------------------------------------------------------
/** A patch's files, each with its lines; past `max` lines the rest is counted, not drawn. */
function ppFilesHtml(diff, max = Infinity) {
  const texts = new Map(splitDiff(diff.patch).map(chunk => [chunk.path, chunk.text]));
  let left = max;
  let rest = 0;

  const files = (diff.files || []).map(file => {
    if (left <= 0) {
      rest++;
      return '';
    }

    const lang = DIFF_LANG[(file.path.split('.').pop() || '').toLowerCase()];
    const lines = diffLines(texts.get(file.path) || '');
    const shown = lines.slice(0, left);
    const cut = lines.length - shown.length;

    left -= shown.length;

    const none = file.binary ? 'a binary file' : lines.length ? '' : 'too long to show here';

    return `<section class="ppfile"><h4><code>${esc(file.path)}</code><span class="a">+${file.add}</span><span class="d">−${file.del}</span></h4>${none ? `<p class="ppnone">${none}</p>` : `<div class="ppcode" tabindex="0">${shown.map(line => ppLineHtml(line, lang)).join('')}</div>`}${cut ? `<p class="ppnone">${cut} more lines</p>` : ''}</section>`;
  });

  return files.join('') + (rest ? `<p class="ppnone">${ppMany(rest, 'more file')}</p>` : '');
}

const ppLineHtml = (line, lang) =>
  line.t === 'hunk'
    ? `<code class="hunk">${esc(line.text.replace(/^@@ [^@]*@@ ?/, '') || '…')}</code>`
    : `<code class="${line.t}"><i>${line.t === 'add' ? '+' : line.t === 'del' ? '−' : ' '}</i>${line.t === 'meta' ? esc(line.text) : hlLine(line.text, lang)}</code>`;

/** The lines a remark is on, as a hunk's: their signs in front. */
function ppCodeHtml(code, path) {
  if (!code) return '';
  const lang = DIFF_LANG[(path?.split('.').pop() || '').toLowerCase()];
  const kinds = { '+': 'add', '-': 'del' };

  return `<div class="ppcode small" tabindex="0">${code
    .replace(/^(?:\s*\n)+/, '') // the hunk's own blank lines, first and last, say nothing
    .trimEnd()
    .split('\n')
    .map(text => ppLineHtml({ t: kinds[text[0]] || 'ctx', text: text.slice(1) }, lang))
    .join('')}</div>`;
}

/** A diff as a part of the page: on its way, not to be had, nothing in it, or its files. */
function ppDiffPart(url, since = '', max = PP_LINES) {
  const got = pp.diffs.get(ppDiffKey(url, since));
  const part = html => ({ key: `diff${since}`, html });

  if (!got) return part('<p class="ppquiet" role="status">Reading its changes…</p>');

  if (got.error) {
    return part(
      `<p class="ppquiet">Its changes were not read: ${esc(got.error)}. ${`<button type="button" class="pptxt" data-pp="diffagain">Try again</button>`}</p>`,
    );
  }

  const { diff } = got;

  const note = since
    ? diff.whole
      ? 'GitHub no longer has the commit you read, so this is all of it.'
      : !diff.files.length
        ? diff.rebased
          ? 'Only its base moved: nothing of its own changed.'
          : 'Nothing in its files changed.'
        : ''
    : '';

  const lines = String(diff.patch || '').split('\n').length;

  return part(
    `<div>${note ? `<p class="ppquiet">${note}</p>` : ''}${ppFilesHtml(diff, max)}${lines > max && !since ? '<button type="button" class="pptxt" data-view="diff">All its changes</button>' : ''}</div>`,
  );
}

// ---- what was said ------------------------------------------------------------------------------------------------------
const ppFace = word =>
  word.avatar && /^(?:data:|https:\/\/avatars\.githubusercontent\.com\/)/.test(word.avatar)
    ? `<img class="ppface" src="${esc(word.avatar)}" alt="">`
    : `<i class="ppface" aria-hidden="true">${esc(word.by[0] || '?')}</i>`;

const ppWordHtml = word =>
  `<div class="ppword"><p class="ppwho">${ppFace(word)}<b>${esc(word.me ? 'you' : word.by)}</b><span>${ppAgo(word.at)}</span></p>${ppMd(word.body)}</div>`;

/** A conversation: where it is, the code, its words, and a box for yours while it waits on you, named `within` where it
 *  stands outside the place. */
function ppTalkHtml(row, talk, within = '') {
  const field = `answer:${talk.id}`;
  const to = talk.words.findLast(word => !word.me)?.by || row.author;
  const busy = pp.busy.get(row.url) === field;
  const older = talk.words.length > 3 && !pp.shows.has(`${row.url}|${talk.id}`);
  const words = older ? talk.words.slice(-2) : talk.words;

  const box = talk.waits
    ? `<div class="ppans"><textarea data-f="${esc(`${within}${field}`)}" rows="1" placeholder="${esc(`Answer ${to}`)}" aria-label="${esc(`Your answer to ${to}`)}"${busy ? ' disabled' : ''}></textarea>${ppBtn('answer', busy ? 'Sending…' : 'Send', { arg: talk.id, off: busy, title: `Posts it on ${ppShort(row)}${talk.to ? `, under ${to}’s comment` : ''} · ⌘⏎` })}</div>`
    : '';

  return `<article class="ppcard" data-talk="${esc(talk.id)}">${talk.path ? `<header><code>${esc(`${talk.path}${talk.line ? `:${talk.line}` : ''}`)}</code></header>` : ''}${ppCodeHtml(talk.code, talk.path)}${older ? `<button type="button" class="pptxt" data-pp="older" data-arg="${esc(talk.id)}">${ppMany(talk.words.length - 2, 'earlier word')}</button>` : ''}${words.map(ppWordHtml).join('')}${box}</article>`;
}

/** Everything said on it that asks nothing of you, folded; `all`: what waits on you too, on a page that draws it nowhere
 *  else. */
function ppRestPart(row, look, all = false) {
  const rest = look.talks.filter(talk => all || !talk.waits);

  if (!rest.length) return [];
  const open = pp.shows.has(`${row.url}|rest`);

  return [
    {
      key: 'rest',
      html: `<div class="pprest"><button type="button" class="ppfold" data-pp="rest" aria-expanded="${open}"><span class="chev" aria-hidden="true">›</span>What was said: ${rest.length}</button>${open ? rest.map(talk => ppTalkHtml(row, talk)).join('') : ''}</div>`,
    },
  ];
}

/** Checks, files, conflicts, in one quiet line. */
function ppFacts(look) {
  const failing = ppFailing(look).length;
  const running = look.checks.some(check => check.s === 'pending');

  const checks = failing
    ? `${ppMany(failing, 'check fails', 'checks fail')}`
    : running
      ? 'Checks are running'
      : look.checks.length
        ? 'Checks pass'
        : 'No checks';

  return {
    key: 'facts',
    html: `<p class="ppquiet">${checks}, ${ppLow(ppMany(look.files, 'file'))}, ${look.merge.conflict ? `<b>conflicts with ${esc(look.base)}</b>` : 'no conflicts'}.</p>`,
  };
}

// ---- Claude's work on it -----------------------------------------------------------------------------------------------------
/** What you did to Claude's work so far; a new round of its begins anew. */
function ppWork(url, claude) {
  const key = `${claude.item}:${claude.n}`;
  const had = pp.work.get(url);

  if (had?.key === key) return had;
  const work = { key, drop: new Set(), edit: new Set(), event: '' };

  for (const name of [...pp.words.keys()]) if (name.startsWith(`${url}|claude:`)) pp.words.delete(name);
  pp.work.set(url, work);
  return work;
}

/** What it is doing, off its newest tool. */
function ppDoing(claude) {
  const { doing } = claude;

  if (claude.state === 'line') {
    return claude.hold?.said ? `Waits: ${claude.hold.said}` : 'It starts as soon as there is room for it';
  }

  if (!doing) return claude.kind === 'fix' ? 'Reading what it needs' : 'Reading the change';
  const what = doing.text ? ` ${pathTail(doing.text).slice(0, 90)}` : '';

  if (/^(?:Read|NotebookRead)$/.test(doing.name)) return `Reading${what}`;
  if (/^(?:Edit|Write|MultiEdit)$/.test(doing.name)) return `Writing${what}`;
  if (/^(?:Grep|Glob)$/.test(doing.name)) return 'Looking through the code';
  if (/^(?:Task|Agent)$/.test(doing.name)) return 'Another agent is on a part of it';
  if (doing.name === 'Bash') return `Running${what}`;
  return 'Thinking it over';
}

/** A card of Claude's: where, its words, Edit and Drop. */
function ppPointHtml(url, work, point, { drops = true, always = false } = {}) {
  const field = `claude:${point.id}`;
  const gone = work.drop.has(point.id);
  const editing = !gone && (always || work.edit.has(point.id));
  const text = ppWord(url, field) ?? point.text;
  const about = point.path ?? point.where;

  const tools = [
    point.edit !== false && !gone && !always
      ? `<button type="button" class="pptxt" data-pp="edit" data-arg="${esc(point.id)}">${editing ? 'Done' : 'Edit'}</button>`
      : '',
    drops
      ? `<button type="button" class="pptxt" data-pp="drop" data-arg="${esc(point.id)}">${gone ? 'Put back' : 'Drop'}</button>`
      : '',
  ].join('');

  return `<article class="ppcard${gone ? ' gone' : ''}"><header><code>${esc(about || '')}</code>${tools}</header>${gone ? '' : `${point.quote ? ppMd(point.quote, 'text', 'blockquote') : ''}${editing ? `<textarea data-f="${esc(field)}" rows="2" aria-label="${esc(`Its words: ${about || ''}`)}"></textarea>` : ppMd(text)}${ppCodeHtml(point.code, about?.replace(/:[\d–]+$/, ''))}`}</article>`;
}

/** The verdict a review goes with: yours, else Claude's, else what is left of it says. */
function ppEvent(ask, work) {
  const left = ask.points.filter(point => !work.drop.has(point.id)).length;

  if (work.event) return work.event;
  if (!left && !ask.body) return 'APPROVE';
  return PP_VERDICTS[ask.event] ? ask.event : 'COMMENT';
}

function ppReviewReady(row, look, claude) {
  const { ask } = claude;
  const work = ppWork(row.url, claude);
  const left = ask.points.filter(point => !work.drop.has(point.id));
  const event = ppEvent(ask, work);
  const says = left.length || ask.body;
  const stale = claude.head && claude.head !== look.head;
  const busy = pp.busy.get(row.url) === 'post';

  const found = ask.points.length
    ? `Claude found ${ppLow(ppMany(ask.points.length, 'thing'))} worth saying. Nothing is posted on ${esc(ppShort(row))} yet.`
    : `Claude read it and found nothing ${claude.first ? 'worth saying' : 'left to say'}.`;

  const lead = stale
    ? `${esc(row.author)} pushed after Claude read it, so this may be about code that is gone. Have Claude read what changed first.`
    : found;

  const body = [
    ...(stale ? [] : ppCamePart(row.url, look)),
    ppLead(lead),
    ...(ask.body
      ? [
          {
            key: 'words',
            html: ppPointHtml(
              row.url,
              work,
              { id: 'body', where: 'The review’s own words', text: ask.body },
              { drops: false },
            ),
          },
        ]
      : []),
    ...ask.points.map(point => ({ key: point.id, html: ppPointHtml(row.url, work, point) })),
    ...(ask.dropped?.length
      ? [
          {
            key: 'dropped',
            html: `<details class="ppmore"><summary>${ppMany(ask.dropped.length, 'other did', 'others did')} not hold up</summary><ul>${ask.dropped.map(one => `<li>${ticks(esc(one))}</li>`).join('')}</ul></details>`,
          },
        ]
      : []),
    ...(says ? [] : [ppFacts(look)]),
  ];

  const words = {
    APPROVE: says ? 'Post and approve' : `Approve ${ppShort(row)}`,
    REQUEST_CHANGES: 'Post and ask for changes',
    COMMENT: left.length > 1 ? 'Post as comments' : 'Post as a comment',
  };

  const nothing = !says && event !== 'APPROVE';

  const verdicts = `<span class="ppseg" role="group" aria-label="Post it as">${Object.entries(PP_VERDICTS)
    .map(
      ([key, name]) =>
        `<button type="button" data-pp="verdict" data-arg="${key}" aria-pressed="${key === event}">${name}</button>`,
    )
    .join('')}</span>`;

  const foot = stale
    ? ppBtn('review', 'Review what changed', { main: true }) + ppChatBtn(claude)
    : ppAlways(
        claude,
        ppBtn('post', busy ? 'Posting…' : nothing ? 'Nothing left to post' : words[event], {
          main: true,
          off: busy || nothing,
          title: `On ${row.repo}#${row.number}, as you`,
        }) +
          (ask.event === 'THREADS' ? '' : verdicts) +
          ppChatBtn(claude),
      );

  return { body, foot };
}

const ppChatBtn = claude =>
  claude.session
    ? '<button type="button" class="pptxt" data-pp="chat" title="Opens the chat it wrote this in">Ask Claude about it</button>'
    : '';

function ppFixReady(row, look, claude) {
  const { ask } = claude;
  const work = ppWork(row.url, claude);
  const answers = (ask.answers || []).filter(one => !work.drop.has(one.id));
  const pushes = ask.kind === 'push';
  const busy = pp.busy.get(row.url) === 'push';
  const open = pp.shows.has(`${row.url}|fixed`);
  const commits = pushes ? ask.points || [] : [];

  const lead = pushes
    ? `Claude fixed it${commits.length > 1 ? ` in ${commits.length} commits` : ''}${ask.answers?.length ? ` and wrote ${ask.answers.length === 1 ? 'the answer' : 'the answers'}` : ''}. Nothing is pushed to <code>${esc(look.branch)}</code>${ask.answers?.length ? ' or sent' : ''} yet.`
    : `Claude wrote ${ask.answers.length === 1 ? 'an answer' : 'the answers'}. Nothing is sent on ${esc(ppShort(row))} yet.`;

  const text = !pushes
    ? answers.length > 1
      ? `Send ${answers.length} answers`
      : 'Send it'
    : !answers.length
      ? 'Push it'
      : answers.length === 1
        ? 'Push it and send the answer'
        : `Push it and send ${answers.length === 2 ? 'both' : `the ${answers.length}`} answers`;

  return {
    body: [
      ppLead(lead),
      ...(claude.said ? [ppText('saidit', claude.said)] : []),
      ...(commits.length
        ? [
            {
              key: 'commits',
              html: `<div class="ppfix"><ul class="ppcommits">${commits.map(one => `<li>${ticks(esc(one.text))}</li>`).join('')}</ul><button type="button" class="ppfold" data-pp="fixed" aria-expanded="${open}"><span class="chev" aria-hidden="true">›</span>What it changed</button>${open ? ppPatchHtml(row.url) : ''}</div>`,
            },
          ]
        : []),
      ...(ask.answers || []).map(one => ({
        key: one.id,
        html: ppPointHtml(
          row.url,
          work,
          { ...one, where: [one.by, one.where].filter(Boolean).join(' · ') },
          { always: true },
        ),
      })),
    ],
    foot: ppAlways(
      claude,
      ppBtn('push', busy ? (pushes ? 'Pushing…' : 'Sending…') : text, {
        main: true,
        off: busy || (!pushes && !answers.length),
        title: pushes ? `To ${look.branch} of ${row.repo}` : `On ${row.repo}#${row.number}, as you`,
      }) + ppChatBtn(claude),
    ),
  };
}

/** The commit Claude made here, before it is pushed. */
function ppPatchHtml(url) {
  const got = pp.diffs.get(`${url}!fixed`);

  if (!got) return '<p class="ppquiet" role="status">Reading it…</p>';
  if (got.error) return `<p class="ppquiet">Not read: ${esc(got.error)}.</p>`;

  const files = splitDiff(got.patch).map(({ path, text }) => {
    const lines = diffLines(text);

    return {
      path,
      add: lines.filter(line => line.t === 'add').length,
      del: lines.filter(line => line.t === 'del').length,
    };
  });

  return ppFilesHtml({ patch: got.patch, files });
}

/** What goes without you: as it will read there, when, and the two ways to have it otherwise. */
function ppOutHtml(row, claude) {
  const { ask } = claude;

  const goes = `<span class="outgo" data-goes="${esc(claude.goes)}"></span>`;

  return {
    body: [
      ppLead(`You said Always to ones like this. It goes ${goes}.`),
      ...(ask?.body ? [ppText('words', ask.body)] : []),
      ...[...(ask?.points || []), ...(ask?.answers || [])].map(point => ({
        key: point.id,
        html: ppPointHtml(row.url, ppWork(row.url, claude), { ...point, edit: false }, { drops: false }),
      })),
      ...(ask && !ask.event && ask.kind === 'review'
        ? [{ key: 'none', html: '<p class="ppquiet">Claude read it and found nothing to say: it approves it.</p>' }]
        : []),
    ],
    foot: `${outBtns(claude.item)}${ask ? ppChatBtn(claude) : ''}`,
  };
}

/** Always… beside an answer, or the sentence it unfolds into with its two buttons in the answer's place. */
function ppAlways(claude, foot) {
  const about = claude.always;

  if (!about) return foot;

  if (!alwaysAt(claude.item, about)) {
    return `${foot}${ppBtn('always', 'Always…', { title: 'Let ones like this go without asking you' })}${alwaysOffer(about)}`;
  }

  return `${alwaysHtml(about)}${ppBtn('alwaysyes', about.what === 'push' ? 'Always, and push this one' : 'Always, and post this one', { main: true })}${ppBtn('alwaysno', 'Back')}`;
}

/** Claude has a hand in it: at work, a question, something ready, or a round that did not end well. */
function ppClaude(row, look, claude) {
  const what = claude.kind === 'fix' ? 'fixing' : 'reviewing';
  const busy = pp.busy.get(row.url);

  if (claude.state === 'work' || claude.state === 'line') {
    return {
      body: [
        ppLead(
          `Claude is ${claude.state === 'line' ? `next in line for ${what}` : what} it. Go on with something else; the row says when it’s ready.`,
        ),
        {
          key: 'steps',
          html: `<p class="ppstep" role="status"><i class="ppspin"></i><span>${ticks(esc(ppDoing(claude)))}</span></p>`,
        },
        {
          key: 'promise',
          html: `<p class="ppquiet">${ppYeses(row, claude.kind) || `Nothing is ${claude.kind === 'fix' ? 'pushed or sent' : 'posted'} before you say so`}.</p>`,
        },
      ],
      foot: ppBtn('stop', busy === 'stop' ? 'Stopping…' : 'Stop', { off: !!busy }),
    };
  }

  if (claude.state === 'out') return ppOutHtml(row, claude);

  if (claude.state === 'ready') {
    return claude.kind === 'fix' ? ppFixReady(row, look, claude) : ppReviewReady(row, look, claude);
  }

  const failed = claude.state === 'failed';
  const { ask } = claude;

  const say = `<form class="ppsay" data-ppsay><input type="text" data-f="claude:say" placeholder="${failed ? 'or say what to do instead' : 'or in your own words'}" aria-label="Say something to Claude about it" autocomplete="off"></form>`;

  return {
    body: [
      ...ppCamePart(row.url, look),
      ppLead(failed ? `Claude’s ${claude.kind} did not finish.` : ticks(esc(ask.q))),
      ...(failed
        ? [{ key: 'why', html: `<p class="ppquiet">${ticks(esc(ask.q.replace(/ Try again\?$/, '')))}</p>` }]
        : []),
      ...(ask.more ? [ppText('more', ask.more)] : []),
    ],
    foot: failed
      ? ppBtn('say', busy === 'say' ? 'Starting…' : 'Try again', { main: true, arg: 'again', off: !!busy }) +
        (claude.kind === 'review' ? ppBtn('approve', `Approve ${ppShort(row)}`) : '') +
        say
      : (ask.choices || [])
          .filter(choice => choice.k !== 'no' && choice.k !== 'leave')
          .map((choice, index) => ppBtn('say', choice.t, { main: !index, arg: choice.k, off: !!busy }))
          .join('') + say,
  };
}

/** What of Claude's goes on this PR without your press, by the yeses you gave: a sentence, or '' when all of it waits. */
function ppYeses(row, kind) {
  const yes = row.yeses || {};

  if (kind === 'fix') {
    return yes.push
      ? `You said Always here: it is pushed, and its answers sent, after ${yes.push} min in the outbox`
      : '';
  }

  const does = { changes: 'asks for changes', comment: 'only comments', approve: 'approves' };

  if (row.claude?.alone) return 'Your loop posts what it finds by itself, after 5 min in the outbox';
  const given = Object.keys(does).filter(what => yes[what]);
  const holds = new Set(given.map(what => yes[what]));

  if (!given.length) return '';
  return `You said Always here: a review that ${given.map(what => does[what]).join(' or ')} is posted by itself, after ${holds.size === 1 ? `${[...holds][0]} min` : 'its time'} in the outbox`;
}

// ---- each thing there is to do -------------------------------------------------------------------------------------------------
const ppFixBtn = (row, text, main = true) =>
  ppBtn('fix', pp.busy.get(row.url) === 'fix' ? 'Starting…' : text, {
    main,
    off: pp.busy.has(row.url),
    title: `In a worktree of its own. ${ppYeses(row, 'fix') || 'Nothing is pushed or sent before you say so'}`,
  });

const ppReviewBtn = (row, text, main = true) =>
  ppBtn('review', pp.busy.get(row.url) === 'review' ? 'Starting…' : text, {
    main,
    off: pp.busy.has(row.url),
    title: `It writes the review here. ${ppYeses(row, 'review') || 'Nothing is posted before you press Post'}`,
  });

const ppApproveBtn = (row, text, main = false) =>
  ppBtn('approve', pp.busy.get(row.url) === 'approve' ? 'Approving…' : text, {
    main,
    off: pp.busy.has(row.url),
    title: `Approves ${row.repo}#${row.number} on GitHub as you see it here`,
  });

/** Your last review of it approved it, whatever became of that since. */
const ppHadYes = look => /^(?:APPROVED|DISMISSED)$/.test(look.reviewed?.state || '');

/** What there is to do on someone else's PR: Claude's review of it, and your approval, the first of them after a yes. */
function ppReviewFoot(row, look, since) {
  return since && ppHadYes(look)
    ? ppApproveBtn(row, `Approve ${ppShort(row)} again`, true) + ppReviewBtn(row, 'Review with Claude', false)
    : ppReviewBtn(row, 'Review with Claude') + ppApproveBtn(row, `Approve ${ppShort(row)}`);
}

function ppReply(row, look) {
  const talks = ppWaiting(look);
  const why = `${esc(ppCap(row.why))}.`;
  const since = !row.mine && ppSince(row.url, look);
  const reading = pp.since.has(row.url);

  return {
    body: [
      ppLead(talks.length ? `${why} ${ppMany(talks.length, 'comment waits', 'comments wait')} on you.` : why),
      ...talks.map(talk => ({ key: talk.id, html: ppTalkHtml(row, talk) })),
      ...(since
        ? [
            {
              key: 'since',
              html: `<p class="ppquiet">${reading ? ppChanged(look) : 'All that changed since your review:'}</p>`,
            },
            ppDiffPart(row.url, since),
          ]
        : []),
      ...(row.mine ? [] : [ppFacts(look), ...(reading ? [] : ppCamePart(row.url, look))]),
      ...ppRestPart(row, look),
    ],
    foot: row.mine
      ? ppFixBtn(
          row,
          `Have Claude fix ${talks.length === 2 ? 'both' : talks.length > 2 ? `all ${talks.length}` : 'it'}`,
        )
      : ppReviewFoot(row, look, since),
  };
}

function ppFix(row, look) {
  const failing = ppFailing(look);
  const [first] = failing;
  const running = !failing.length && look.checks.some(check => check.s === 'pending');
  const log = first?.job ? pp.logs.get(`${row.url}:${first.job}`) : '';
  const rerun = failing.some(check => check.run);
  const names = `<b>${esc(ppNames(failing.map(check => check.name)))}</b>`;

  const lead = failing.length
    ? `${ppMany(failing.length, 'check fails', 'checks fail')}: ${names}.`
    : running
      ? 'Its checks are running again.'
      : `${esc(ppCap(row.why))}.`;

  return {
    body: [
      ppLead(`${lead}${failing.length && look.merge.conflict ? ` It conflicts with ${esc(look.base)} too.` : ''}`),
      ...(first
        ? [
            {
              key: 'log',
              html: `<div>${log ? `<pre class="pplog" tabindex="0">${esc(log)}</pre>` : first.said ? `<p class="ppquiet">${esc(first.said)}</p>` : log == null ? '<p class="ppquiet" role="status">Reading what it said…</p>' : ''}${first.url ? `<button type="button" class="pptxt" data-out="${esc(first.url)}">Its whole log on GitHub ↗</button>` : ''}</div>`,
            },
          ]
        : []),
      ...ppWaiting(look).map(talk => ({ key: talk.id, html: ppTalkHtml(row, talk) })),
      ...ppRestPart(row, look),
    ],
    foot: running
      ? ''
      : ppFixBtn(row, 'Have Claude fix it') +
        (rerun
          ? ppBtn('rerun', pp.busy.get(row.url) === 'rerun' ? 'Asking…' : 'Run it again', {
              off: pp.busy.has(row.url),
              title: `Runs the failed ${failing.length === 1 ? 'job' : 'jobs'} of ${row.repo}#${row.number} again`,
            })
          : ''),
  };
}

function ppReview(row, look) {
  const since = ppSince(row.url, look);
  const author = esc(row.author);

  if (since) {
    const reading = pp.since.has(row.url);

    const lead = reading
      ? ppChanged(look)
      : ppHadYes(look)
        ? `${author} pushed after you approved${look.reviewed.state === 'DISMISSED' ? ', so GitHub took your approval back' : ''}. This is all that changed since:`
        : `${author} pushed after your review. This is all that changed since:`;

    return {
      body: [
        ...(reading ? [] : ppCamePart(row.url, look)),
        ppLead(lead),
        ppDiffPart(row.url, since),
        ...(reading && !look.reviewed && look.body.trim() ? [ppText('body', look.body)] : []), // you may not have read it all
        ppFacts(look),
        ...ppRestPart(row, look, true),
      ],
      foot: ppReviewFoot(row, look, since),
    };
  }

  const lead =
    row.tab === 'teams'
      ? `${author} asked your team for a review.`
      : row.tab === 'yours'
        ? row.why.startsWith('changed ')
          ? `${author} pushed ${ppAgo(row.at)}, after your last word on it.` // you answered in it, and never read it whole
          : `${author} asked for your review ${ppAgo(row.at)}.`
        : `${esc(ppCap(row.why))}.`;

  return {
    body: [
      ppLead(lead),
      ...(look.body.trim()
        ? [ppText('body', look.body)]
        : [{ key: 'body', html: '<p class="ppquiet">Its author wrote nothing about it.</p>' }]),
      ppFacts(look),
      ...ppRestPart(row, look, true),
      {
        key: 'promise',
        html: `<p class="ppquiet">Claude reads it and writes the review here. ${ppYeses(row, 'review') || 'Nothing is posted before you press Post'}.</p>`,
      },
    ],
    foot: ppReviewFoot(row, look, since),
  };
}

function ppMerge(row, look) {
  const { method, why, signed } = look.merge;
  const since = ppSince(row.url, look);
  const yes = `${esc(ppCap(row.why))}`;
  const sure = pp.sure?.url === row.url;
  const busy = pp.busy.get(row.url) === 'merge';

  return {
    body: [
      ppLead(
        (why && !signed
          ? `${yes}. ${esc(why)}`
          : `${yes}${look.checks.length ? ', and its checks pass' : ''}.${signed || since || pp.wrong.has(row.url) ? '' : ' Nothing is in its way.'}`) +
          (since ? ` ${ppChanged(look)}` : ''),
      ),
      ppDiffPart(row.url, since),
      ...ppRestPart(row, look),
    ],
    foot: signed
      ? `<span class="ppsure">${esc(why)}</span>` // where the button would be
      : why
        ? ppBtn('look', 'Look again')
        : sure || busy
          ? `<span class="ppsure" role="status">${PP_MERGES[method]} ${esc(`${row.repo}#${row.number}`)} into <b>${esc(look.base)}</b>?</span>${ppBtn('merge', busy ? 'Merging…' : 'Yes, merge it', { main: true, off: busy })}${busy ? '' : ppBtn('unsure', 'Cancel')}`
          : ppBtn('sure', PP_MERGES[method], { main: true, title: 'It asks once more' }),
  };
}

/** Someone else has the turn. */
function ppWait(row, look) {
  if (!row.mine) return ppReview(row, look);
  const why = row.why ? `${esc(ppCap(row.why))}.` : 'Nobody waits on you.';

  return {
    body: [
      ppLead(row.group === 'draft' ? 'Still a draft. Nobody waits on it.' : why),
      ...(look.body.trim() ? [ppText('body', look.body)] : []),
      ppFacts(look),
      ...ppRestPart(row, look),
    ],
    foot: '',
  };
}

const ppDone = (row, look) => ({
  body: [
    ppLead(row.state === 'merged' ? `Merged into ${esc(look?.base || 'its base')}.` : 'Closed without a merge.'),
    ...(look ? ppRestPart(row, look) : []),
  ],
  foot: '',
});

/** Once something was done on it, the way on: the row that stands where it stood, else the first after or before. */
function ppNext(row) {
  if (!pp.said.has(row.url)) return null;
  const walk = ppWalkNext(row.url);

  if (walk) return { lead: walk };
  if (pp.tab !== 'yours') return null;

  const units = ppParts()
    .filter(part => !part.fold)
    .flatMap(part => part.units);

  const after = new Set(ppOrder().slice(Math.max(pp.at, 0)));

  return [...units.filter(unit => after.has(unit.lead.url)), ...units].find(
    unit => !unit.rows.some(one => one.url === row.url) && !ppAtWork(unit.lead),
  );
}

/** What you did, said where you did it, and the way on to the next. */
function ppSaidHtml(row, said) {
  const next = ppNext(row);

  return {
    body: [ppLead(ticks(esc(said.text))), ...ppWalkOver(row.url)],
    foot:
      (next ? ppBtn('next', `Next: ${next.lead.title}`, { main: true, arg: next.lead.url }) : '') +
      (said.back ? ppBtn('back', 'Bring it back') : ''),
  };
}

const PP_DOES = { reply: ppReply, fix: ppFix, review: ppReview, merge: ppMerge };

/** The open PR's page, by what it needs first: what you just did, Claude's hand in it, then its step. */
function ppAbout(row, look) {
  const said = pp.said.get(row.url);

  if (said) return ppSaidHtml(row, said);
  if (row.tab === 'done') return ppDone(row, look);
  if (!look) return null;
  const claude = ppAtWork(row) && !ppAtWork(look) ? { ...row.claude } : row.claude && look.claude;

  if (row.claude && !claude) return { body: [{ key: 'bones', html: ppBones }], foot: '' }; // written, on its way here

  const out = claude
    ? ppClaude(row, look, claude)
    : (row.tab === 'yours' && PP_DOES[row.group] ? PP_DOES[row.group] : ppWait)(row, look);

  const here = row.tab === 'yours' && !ppAtWork(row);

  if (here && pp.sure?.url !== row.url) {
    out.foot += row.away
      ? ppBtn('back', 'Bring it back')
      : `<button type="button" class="pptxt late" data-pp="away" title="It comes back when something new happens · E">Not now</button>`;
  }

  return out;
}

// ---- drawn -----------------------------------------------------------------------------------------------------------------------
/** The stack the open PR is in, first to merge on top. */
function ppStackHtml(row) {
  const unit = ppUnits((pp.list?.rows || []).filter(one => one.tab !== 'done')).find(one =>
    one.rows.some(layer => layer.url === row.url),
  );

  if (!unit || unit.rows.length < 2) return '';

  return `<div class="ppstack" role="group" aria-label="The stack, first to merge on top">${unit.rows
    .map(
      layer =>
        `<button type="button" data-layer="${esc(layer.url)}" aria-pressed="${layer.url === row.url}">${ppMark(layer.tab === 'yours' ? layer.group : 'wait')}<span>${ticks(esc(layer.title))}</span><small>${esc(layer.why)}</small></button>`,
    )
    .join('')}</div>`;
}

function ppHeadHtml(row, look) {
  const chat = ppcOwn(row.chat?.id);
  const side = ppcMode() === 'side';

  const views = [
    ['about', 'Overview'],
    ['diff', 'Changes'],
    ...(ppWebHere(row.url) ? [['gh', 'GitHub']] : []),
    ...(side ? [] : [['claude', 'Claude']]),
  ];

  const number = ppWebHere(row.url)
    ? `${row.url} — its page on GitHub, here · ⌥-click: in your browser`
    : `${row.url} — on GitHub`;

  return `<button type="button" class="pptxt ppall" data-pp="list">‹ All PRs</button>${ppWalkHtml(row.url)}<h2>${ticks(esc(row.title))}</h2><p class="ppby"><button type="button" class="ppref" data-gh title="${esc(number)}">${esc(ppShort(row))}</button>, by ${esc(row.mine ? 'you' : row.author)}${chat ? ` <button type="button" class="ppchat" data-chat="${esc(chat.id)}" style="${repoStyle(chatColor(chat))}" title="Its chat — open it"><i></i>${chatIcon(chat)}<span>${ticks(esc(chat.title))}</span></button>` : ''}</p>${ppStackHtml(row)}<div class="ppviews"><div role="tablist" aria-label="This PR">${views.map(([key, name]) => `<button type="button" role="tab" data-view="${key}" aria-selected="${pp.view === key}">${name}${key === 'diff' && look?.files ? ` <span>${look.files}</span>` : ''}</button>`).join('')}</div>${ppcRoom() ? `<button type="button" class="ppbeside" data-beside aria-pressed="${side}" aria-label="Its chat’s Claude beside it" title="${side ? 'Put its chat away · ⌘W' : 'Its chat’s Claude beside it · ⌘2'}">${ICON.side}</button>` : ''}</div>`;
}

/** Nothing open: that nothing waits, or that there is one to pick. */
function ppEmptyHtml() {
  if (ppPile.sel != null) return ppPileHtml();
  if (ppFirst()) return '<div class="ppempty"><p>Reading GitHub…</p></div>';
  const waits = pp.tab === 'yours' && !ppParts().some(part => !part.fold && part.units.length);

  if (!waits || pp.list?.error || pp.lost) return '<div class="ppempty"><p>Pick a PR.</p></div>';
  if (pp.list?.reading) return '<div class="ppempty"><p>Reading GitHub…</p></div>';

  const theirs = ppUnits(
    (pp.list?.rows || []).filter(row => row.tab === 'theirs' && !row.old && row.group !== 'draft'),
  ).length;

  return `<div class="ppempty"><b>Nothing waits on you</b>${theirs ? `<p>${theirs === 1 ? 'One PR waits' : `${theirs} PRs wait`} on someone else.</p><button type="button" class="btn" data-tab="theirs">See ${theirs === 1 ? 'it' : 'them'}</button>` : '<p>A PR you are asked to review, or one of yours that needs you, comes here.</p>'}</div>`;
}

function ppDrawPr() {
  const box = $('#pppr');
  const row = pp.sel && (ppRow(pp.sel) || (pp.row?.url === pp.sel ? pp.row : null));

  box.classList.toggle('none', !row);
  $('#ppempty').hidden = !!row;

  if (!row) {
    if (setHtml($('#ppempty'), ppEmptyHtml())) fillAges($('#ppempty'));
    ppWebDraw();
    ppcDraw();
    return;
  }

  const look = ppLook(row.url);
  const { error = '', asking } = pp.looks.get(row.url) || {};
  const page = ppAbout(row, look);
  const wrong = pp.wrong.get(row.url);

  setHtml($('#pphead'), ppHeadHtml(row, look));

  const parts =
    pp.view === 'diff'
      ? look
        ? [...ppCamePart(row.url, look), ppDiffPart(row.url, '', Infinity)]
        : []
      : page?.body || [];

  if (wrong) parts.unshift({ key: 'wrong', html: `<p class="ppwrong" role="alert">${esc(wrong)}</p>` });

  if (!page && !look) {
    parts.push(
      error && !asking
        ? {
            key: 'lost',
            html: `<p class="ppwrong" role="alert">It was not read: ${esc(error.replace(/\.$/, ''))}. <button type="button" class="pptxt" data-pp="look">Try again</button></p>`,
          }
        : { key: 'bones', html: ppBones },
    );
  }

  const body = $('#ppbody');
  const foot = $('#ppfoot');
  const keys = foot.contains(document.activeElement);
  const html = page?.foot || '';

  if (body.dataset.url !== `${row.url}|${pp.view}`) {
    body.dataset.url = `${row.url}|${pp.view}`;
    body.scrollTop = 0;
  }

  lgKids(body, parts, ppField);
  foot.hidden = !html;
  body.hidden = PP_OVER.includes(pp.view);
  ppWebDraw();

  if (setHtml(foot, html)) {
    for (const input of /** @type {NodeListOf<HTMLInputElement>} */ (foot.querySelectorAll('[data-f]'))) {
      input.value = ppField(input.dataset.f);
    }

    // the keys stay at the foot: on what is there to press now, or the list when nothing is
    if (keys) {
      /** @type {HTMLElement} */ (foot.querySelector('.btn:not(:disabled)') || $('#pplist')).focus({
        preventScroll: true,
      });
    }
  }

  fillAges(box);
  ppcDraw();
}

/** A box's words: what you wrote so far, else what it began with. */
function ppField(name, value) {
  if (name.startsWith('always:')) return alwaysField(name, value);
  const url = pp.sel;

  if (value !== undefined) pp.words.set(`${url}|${name}`, value);
  const said = ppWord(url, name);

  if (said !== undefined) return said;
  const [kind, id] = name.split(':');
  const ask = kind === 'claude' && ppLook(url)?.claude?.ask;

  if (!ask) return '';
  if (id === 'body') return ask.body || '';
  return [...(ask.points || []), ...(ask.answers || [])].find(point => point.id === id)?.text || '';
}
