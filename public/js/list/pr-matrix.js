/** The card's PRs as a matrix (2026-11-01, round XVI's M5; the one way since 2026-11-03): a square a PR in its state's colour, in stack order — the PRs that chain base to head in
 *  one repo (GitHub's stacks, read off each PR's refs) together, base first, joined by a line; a PR on its own apart.
 *  Up to MX_SQUARES; past them the most pressing four and how many more (2026-12-18). Before them a number only
 *  where it is news: a chat with one PR, which its line does not already name. Each square is a link to its PR, as a
 *  chip is (its click, its right-click menu); under the pointer it springs up and its PR's card comes (#mxtip) — no
 *  tooltip of the system's besides —, the number's the PR it names. The pointer at rest on the card shows every PR
 *  (#rpop). */
const MX_PX = { q: 9, c: 4, g: 4 }; // a square, a stack's line, the gap: the CSS's --q --c --g
const MX_PAD = 3; // the box's padding, a square's lift's room
const CK_SAID = { pass: 'checks passed', fail: 'checks failing', pending: 'checks running' };
const prRepo = pr => (pr.url || '').match(/github\.com\/([^/]+\/[^/]+)\/pull\//)?.[1] || '';

/** A PR's stack among the chat's PRs, base first: each the one whose head is the next one's base, in one repo, no fork's. */
function prChain(prs, pr) {
  const ok = other => other.refs?.head && other.refs.base && !other.refs.fork && prRepo(other) === prRepo(pr);

  if (!ok(pr)) return [pr];

  const same = prs.filter(ok);
  const chain = [pr];
  const seen = new Set(chain);

  for (
    let current = pr, next;
    (next = same.find(other => !seen.has(other) && other.refs.head === current.refs.base));
    current = next
  ) {
    chain.unshift(next);
    seen.add(next);
  }

  for (
    let current = pr, next;
    (next = same.find(other => !seen.has(other) && other.refs.base === current.refs.head));
    current = next
  ) {
    chain.push(next);
    seen.add(next);
  }

  return chain;
}

/** The chat's PRs in the matrix's order: its own first, the ones it only names after them (farPr, 2026-12-14); by repo
 *  and number, each stack whole where its first PR comes, base first. */
function prGroups(prs) {
  const sorted = [...prs].sort(
    (left, right) =>
      Number(farPr(left)) - Number(farPr(right)) ||
      prRepo(left).localeCompare(prRepo(right)) ||
      (left.number || 0) - (right.number || 0),
  );

  const placed = new Set();
  const out = [];

  for (const pr of sorted) {
    if (placed.has(pr)) continue;

    const chain = prChain(
      sorted.filter(other => !placed.has(other) && farPr(other) === farPr(pr)),
      pr,
    );

    for (const member of chain) placed.add(member);
    out.push(chain);
  }

  return out;
}

/** When GitHub last updated a PR (its updatedAt), else the newest time the board knows of it — before GitHub has
 *  answered, when the chat last named it. */
const prUpdatedAt = pr =>
  pr.updated
    ? Date.parse(pr.updated) || 0
    : Math.max(
        0,
        ...[
          pr.turn?.at,
          pr.turn?.movedAt,
          pr.lastAt,
          ...(pr.people || []).map(person => person.at),
          ...(pr.rounds || []).flatMap(round => [round.from, round.end]),
        ].map(time => Date.parse(time) || 0),
      );

// Merged and closed PRs off the squares (2026-12-07; Settings › Chat list, `prefs.prsSettle`): a chat kept for one
// person's reviews piled up its merged PRs, squares that say nothing any more. A day after GitHub last updated one —
// when it merged or closed, near enough: it is not asked about again —, at once, or never, a merged or closed PR leaves
// the card's and the header's squares and the card's PR list at rest (#rpop) for the folded end of the header's PR
// list (`.pgrows`); the timeline tab, the git mark's count and every search keep it. A chat that would have no square
// left keeps its newest, so a finished chat still says how it ended. One GitHub has no time for stays.
const SETTLE_MS = { day: 24 * 60 * 60_000, now: 0 };

const settledPr = (pr, now = Date.now()) =>
  (pr.state === 'merged' || pr.state === 'closed') &&
  Object.hasOwn(SETTLE_MS, prefs.prsSettle) &&
  !!Date.parse(pr.updated) &&
  now - Date.parse(pr.updated) >= SETTLE_MS[prefs.prsSettle];

/** A chat's PRs as its squares show them (`shown`, in the chat's order), and those put away (`gone`, newest first). */
function matrixPrs(session) {
  const prs = session.prs || [];
  const now = Date.now();
  const away = prs.filter(pr => settledPr(pr, now)).sort((left, right) => prUpdatedAt(right) - prUpdatedAt(left));

  if (!away.length) return { shown: prs, gone: away };
  if (away.length === prs.length) return { shown: away.slice(0, 1), gone: away.slice(1) };
  return { shown: prs.filter(pr => !away.includes(pr)), gone: away };
}

/** The PR the matrix numbers, of those it shows: the one the card's line names (needing: the most pressing step, the
 *  newest move), else the one updated last (the chat's first of a tie) — of its own, while it has one: a PR it only
 *  names leads nothing. */
function mxLead(session, all = session.prs || []) {
  const move = needing(session)[0];

  if (move) return { pr: move, you: true };

  const prs = all.some(candidate => !farPr(candidate)) ? all.filter(candidate => !farPr(candidate)) : all;
  let pr = prs[0];
  let at = pr ? prUpdatedAt(pr) : 0;

  for (const candidate of prs) {
    const updated = prUpdatedAt(candidate);

    if (updated > at) {
      pr = candidate;
      at = updated;
    }
  }

  return { pr, you: false };
}

const prNum = pr => (pr.number != null ? `#${pr.number}` : pr.label);

// a square in its step's colour, the four that need you with their mark (2026-12-14; its state's colour before): what
// the colour says, the hidden words say too
const mxSquare = (pr, lead, cls = '', attrs = '') =>
  `<a class="mxs${pr === lead.pr ? ' lead' : ''}${farPr(pr) ? ' far' : ''}${cls}" data-state="${esc(pr.state || '')}" data-step="${stepK(pr)}" data-turn="${turnOf(pr)}" data-url="${esc(pr.url)}"${attrs}>${STEP_NEEDS.includes(stepK(pr)) && !farPr(pr) ? '<i class="mxk" aria-hidden="true"></i>' : ''}<span class="vh">${esc(prNum(pr))}${pr.title ? ` ${esc(pr.title)}` : ''}, ${esc(pr.state || 'not known yet')}${prCk(pr) ? `, ${CK_SAID[prCk(pr)]}` : ''}${stepK(pr) && STEP_NEEDS.includes(stepK(pr)) ? `, to ${STEP_SAY[stepK(pr)].toLowerCase()}${stepWhy(pr) ? `: ${esc(stepWhy(pr))}` : ''}` : ''}${farPr(pr) ? ', only named here' : ''}</span></a>`;

/** A chain's box: `far` for the PRs the chat only names, `gap` on the first of them. */
const mxChainCls = (chain, index, groups) =>
  farPr(chain[0]) ? ` far${index && !farPr(groups[index - 1][0]) ? ' gap' : ''}` : '';

// `cls` ' said' (2026-12-18): a card's one PR that its line names, the number hidden while that line is a card part
const mxNumber = (lead, count, ck = '', gone = 0, cls = '') =>
  `<a class="mxn${lead.you ? ' you' : ''}${cls}"${lead.you ? ` data-step="${stepK(lead.pr)}"` : ''} data-url="${esc(lead.pr.url)}"><span class="mxt">${esc(prNum(lead.pr))}</span>${ck}<span class="vh">${lead.you ? ', needs you' : ', updated last'} — ${count} PR${count === 1 ? '' : 's'}${gone ? ` (${gone} more merged or closed, in the chat header’s PR list)` : ''}: </span></a>`;

// Past four PRs a card draws the four most pressing and counts the rest (2026-12-18, "card PRs, summed up"; picked as
// N3 G5 T4): four squares are seen at a glance, past that each one is counted, and twelve ran past the row behind a
// fade. The number went where it said nothing new: the PR the card's line already names (hidden by CSS while the line
// is a card part, .mxn.said), or one of several that GitHub happened to update last. The count (.mxmore) says what it
// stands for under the pointer, and a click lists them in the properties, at the step of the first it holds.
const MX_SQUARES = 4;

/** A card's PRs, the most pressing first: the chat's own before those it only names, each lot by step. */
const mxPressing = prs =>
  [...prs].sort((left, right) => Number(farPr(left)) - Number(farPr(right)) || byStep(left, right));

/** The count past the four, and what it holds by step under the pointer: the chat's own, then those it only names. */
function mxMore(prs) {
  const own = prs.filter(pr => !farPr(pr));
  const named = prs.length - own.length;

  const held = [
    ...stepCounts(own).map(
      ([kind, count]) => `${count} ${STEP_NEEDS.includes(kind) ? 'to ' : ''}${STEP_SAY[kind].toLowerCase()}`,
    ),
    ...(named ? [`${named} only named here`] : []),
  ];

  return `<button type="button" class="mxmore" data-step="${stepK(prs[0])}" title="${esc(`${prs.length} more PR${prs.length === 1 ? '' : 's'} — ${held.join(', ')}\nclick: list them`)}">+${prs.length}<span class="vh"> more</span></button>`;
}

function cardMatrix(session) {
  const { shown: prs, gone } = matrixPrs(session);

  if (!prs.length) return '';

  const lead = mxLead(session, prs);
  const pressing = prs.length > MX_SQUARES ? mxPressing(prs) : null;
  const groups = pressing ? pressing.slice(0, MX_SQUARES).map(pr => [pr]) : prGroups(prs);
  const said = `${prs.length} PR${prs.length === 1 ? '' : 's'}${gone.length ? ` (${gone.length} more merged or closed, in the chat header’s PR list)` : ''}: `;

  return (
    `<span class="tmx">${prs.length === 1 ? mxNumber(lead, prs.length, '', gone.length, lead.you ? ' said' : '') : `<span class="vh">${said}</span>`}` +
    `<span class="mxg">${groups.map((chain, index) => `<span class="mxc${mxChainCls(chain, index, groups)}">${chain.map(pr => mxSquare(pr, lead)).join('<s></s>')}</span>`).join('')}</span>` +
    `${pressing ? mxMore(pressing.slice(MX_SQUARES)) : ''}</span>`
  );
}

/** The chat header's PRs (2026-11-03): the card's matrix, its squares, order and number, in as many rows as fitHeadPrs finds room for; what only
 *  the header says, each PR's CI — the number's badge, data-checks on its square — and the chat's tickets, dots after the squares. A click on
 *  a square opens its PR, its card comes under the pointer, as on a card; the git mark beside it (#prToggle) lists them. */
// Past HEAD_SQUARES PRs the header counts them by step and draws no square (2026-12-14): fifteen wrapped into two rows
// beside a chip cut short, and said less than "2 to reply, 2 to fix".
const HEAD_SQUARES = 8;
const headCounts = session => matrixPrs(session).shown.length > HEAD_SQUARES;

function headMatrix(session) {
  const { shown: prs, gone } = matrixPrs(session);
  const tks = session.tickets || [];

  if (!prs.length && !tks.length && !session.slack) return '';

  const dots = tks
    .map(
      ticket =>
        `<a class="mxs tk" data-cat="${esc(ticket.cat)}" data-key="${esc(ticket.key)}" title="${esc(`${ticketTip(ticket)}\nClick: open it`)}"><span class="vh">${esc(ticket.key)}</span></a>`,
    )
    .concat(slackDot(session))
    .join('');

  // the counts, and the tickets' dots as a chat with tickets alone has them
  if (prs.length > HEAD_SQUARES) {
    const needs = prs.filter(needsYou);

    return `<span class="hsteps" role="group" aria-label="${esc(`${prs.length} PRs, by what each needs`)}">${needs.length ? stepCountsHtml(needs, true) : `<span class="hsnone" title="None of this chat’s PRs needs you">${ICON.tick}</span>`}</span>${dots ? `<span class="tmx"><span class="mxg">${dots}</span></span>` : ''}`;
  }

  const lead = prs.length ? mxLead(session, prs) : null;
  const said = lead?.pr.url === needing(session)[0]?.url ? ' said' : ''; // by the move's line beside it (headMove)

  return `<span class="tmx">${lead ? mxNumber(lead, prs.length, ckHtml(lead.pr), gone.length, said) : ''}<span class="mxg">${prGroups(
    prs,
  )
    .map(
      chain =>
        `<span class="mxc">${chain.map((pr, index) => mxSquare(pr, lead, index ? ' j' : '', prCk(pr) ? ` data-checks="${prCk(pr)}"` : '')).join('')}</span>`,
    )
    .join('')}${dots}</span></span>`;
}

/** A PR's card (2026-11-01, later; #mxtip): what a square's tooltip said, drawn — the repo and its state, the number
 *  and title, its CI and its place in a stack (the stack's squares, its own lit), whose move and why, who had a hand
 *  in it (its faces, the newest first) and when GitHub last updated it. */
const MX_STATE = { open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed' };

/** The chats that hold a PR, its home first. */
const holdersOf = url =>
  [...state.sessions.values()]
    .filter(session => (session.prs || []).some(pr => pr.url === url))
    .sort(
      (left, right) =>
        Number(right.prs.find(pr => pr.url === url).home === true) -
        Number(left.prs.find(pr => pr.url === url).home === true),
    );

/** Where its review stands, in a line: the decision and whose, the reviews asked and of whom. */
function reviewSaid(pr) {
  const review = pr.review;

  if (!review || !(pr.state === 'open' || pr.state === 'draft')) return '';
  const by = review.by?.length ? ` by ${review.by.join(', ')}` : '';

  return [
    review.decision === 'changes'
      ? `<b>changes asked</b>${esc(by)}`
      : review.decision === 'approved'
        ? `<b>approved</b>${esc(by)}`
        : review.decision === 'required'
          ? 'review required'
          : '',
    review.asked ? `asked of ${esc(review.askedOf?.length ? review.askedOf.join(', ') : `${review.asked}`)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Its review threads, counted three ways once the second look has said who wrote last: waiting on you, answered,
 *  resolved — and those whose code has moved. */
function threadsSaid(pr) {
  const review = pr.review;
  const total = (review?.open || 0) + (review?.resolved || 0);

  if (!total) return '';

  return [
    `<b>${total} thread${total === 1 ? '' : 's'}</b>`,
    review.wait ? `<span class="tw">${review.wait} wait${review.wait === 1 ? 's' : ''} on you</span>` : '',
    review.answered ? `${review.answered} answered` : '',
    review.wait == null && review.open - (review.outdated || 0) > 0
      ? `${review.open - (review.outdated || 0)} open`
      : '',
    review.outdated ? `${review.outdated} outdated` : '',
    review.resolved ? `${review.resolved} resolved` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Whether it can merge, in a word: what GitHub says stands in its way. None for a PR merged or closed. */
const mergeSaid = pr =>
  !pr.merge
    ? ''
    : pr.merge.queued
      ? ['in the merge queue', '']
      : pr.merge.auto
        ? ['merges itself', '']
        : pr.merge.conflict
          ? ['conflicts', 'bad']
          : pr.merge.behind
            ? ['behind its base', 'bad']
            : pr.merge.s === 'clean' || pr.merge.s === 'unstable'
              ? ['mergeable', 'ok']
              : pr.merge.s === 'blocked'
                ? ['blocked', '']
                : '';

/** Its place in a stack: GitHub's own where a repo has them, else the chain of the chat's PRs (prChain). */
const stackOf = (pr, chain) =>
  pr.stack
    ? { at: pr.stack.at, size: pr.stack.size }
    : chain.length > 1
      ? { at: chain.indexOf(pr) + 1, size: chain.length }
      : null;

function mxCardHtml(pr, chain, session) {
  const ck = prCk(pr);
  const turn = pr.turn;
  const people = (pr.people || []).slice(0, 4);
  const at = pr.updated || '';
  const kind = stepK(pr);
  const why = stepWhy(pr);

  // the step first, in its colour, and why (2026-12-14): a round let go says so, a PR the chat only names where its
  // move is said
  const move = turn?.waived
    ? `<div class="mtm">${RTAG.let}<span>${esc(turn.why)}</span></div>`
    : kind
      ? `<div class="mtm step" data-step="${kind}">${stepTag(kind)}<span>${esc(why)}</span></div>`
      : '';

  const review = reviewSaid(pr);
  const threads = threadsSaid(pr);
  const merge = mergeSaid(pr);
  const stack = stackOf(pr, chain);

  const stackHtml = stack
    ? `<span class="mtk">${chain.length > 1 ? `<span class="mtc">${chain.map(member => `<i class="rsq${member === pr ? ' on' : ''}" data-state="${esc(member.state || '')}" data-step="${stepK(member)}"></i>`).join('<s></s>')}</span>` : ''}${stack.at} of ${stack.size} in a stack</span>`
    : '';

  const who = people.length
    ? `<span class="mtp">${people.map(person => faceHtml(person)).join('')}</span><span class="mtw">${esc(people.map(person => person.login).join(', '))}</span>`
    : '';

  // the other chats that hold it, its home first: each a way to that chat (a hollow mark, one that only names it)
  const others = holdersOf(pr.url).filter(holder => holder.id !== session?.id);

  const chats = others.length
    ? `<div class="mtl"><span>${farPr(pr) ? 'only named here — its home: ' : pr.home === false ? 'its home: ' : 'also on: '}</span>${others
        .map(holder => {
          const theirs = holder.prs.find(entry => entry.url === pr.url);

          return `<button type="button" class="mtchat${theirs.home ? ' home' : ''}${farPr(theirs) ? ' far' : ''}" data-sid="${esc(holder.id)}" style="${repoStyle(chatColor(holder))}" title="${esc(`${theirs.home ? 'Its home' : farPr(theirs) ? 'Only names it' : 'Works on it too'} — open that chat`)}"><i></i>${ticks(esc(holder.title))}</button>`;
        })
        .join('')}</div>`
    : '';

  // what a reader said of this chat and the PR, where you let one be asked (2026-12-14, the server's opinion.mjs):
  // its verdict and why — and, where it made the chat's tie, the way back
  const said = pr.opinion;

  const opinion = said
    ? `<div class="mto"><span>${said.undone ? 'Haiku read it as work on this PR — undone' : said.verdict === 'works' ? '<b>Works on it</b> — by Haiku' : '<b>Only refers to it</b> — by Haiku'}${said.why ? `: ${esc(said.why)}` : ''}</span>${said.verdict === 'works' && session ? `<button type="button" class="mtundo" data-sid="${esc(session.id)}" data-url="${esc(pr.url)}" data-undo="${!said.undone}" title="${said.undone ? 'Take Haiku’s reading after all' : 'The rules’ own reading again: only named here'}">${said.undone ? 'Redo' : 'Undo'}</button>` : ''}</div>`
    : '';

  return (
    `<div class="mth"><span class="mtr">${esc(prRepo(pr) || pr.label)}</span><span class="mts" data-state="${esc(pr.state || '')}">${esc(MX_STATE[pr.state] || 'Not heard from GitHub')}</span></div>` +
    `<div class="mtt"><b>${esc(prNum(pr))}</b>${pr.title ? esc(pr.title) : '<i>its title on its way from GitHub…</i>'}</div>${move}${
      review ? `<div class="mtv">${review}</div>` : ''
    }${threads ? `<div class="mtv">${threads}</div>` : ''}${
      ck || merge || stackHtml
        ? `<div class="mtx">${ck ? `<span class="mtck" data-ck="${ck}"><i></i>${CK_SAID[ck]}</span>` : ''}${merge ? `<span class="mtmg ${merge[1]}">${merge[0]}</span>` : ''}${stackHtml}</div>`
        : ''
    }${chats}${opinion}${
      who || at
        ? `<div class="mtf">${who}${at ? `<span class="mtu">updated <span data-at="${esc(at)}"></span> ago</span>` : ''}</div>`
        : ''
    }`
  );
}

// The pointer on a square or the number (2026-11-01, later): its PR's card after MXT_IN, at once from one square to
// the next while a card is up; off them MXT_OUT, it goes. The square it is for is lifted (.hot) — the number's too.
const MX_AT = '.tmx [data-url], .card .agr[data-ag], #space .spa[data-ag], #space .spbt';
const MXT_IN = 120;
const MXT_CHAT = 450;
const MXT_OUT = 140;
const MXT_W = 290;

const mxt = { el: null, a: null, sq: null, timer: 0, out: 0 };

function mxtShow() {
  const anchor = mxt.a;
  const card = anchor?.isConnected && anchor.closest('#slist > .card');
  const head = anchor?.isConnected && anchor.closest('#shead');
  const inSpace = anchor?.isConnected && anchor.closest('#space'); // Space's marks name their chat (2026-11-18)

  const chat = inSpace && anchor.matches('.spbt') ? state.sessions.get(anchor.closest('.spt')?.dataset.id) : null; // a node's title: its chat's card (2026-11-24)

  const session =
    chat ||
    (card
      ? state.sessions.get(card.dataset.id)
      : inSpace
        ? state.sessions.get(anchor.dataset.sid)
        : head && state.sessions.get(state.current));

  const ag =
    !chat &&
    anchor?.dataset.ag &&
    (inSpace ? spRows(session) : session?.agentRows || []).find(row => row.id === anchor.dataset.ag); // a row of its agents': that one's card (2026-11-02); Space's, any round's

  const pr = !ag && !chat && session?.prs?.find(chatPr => chatPr.url === anchor.dataset.url);

  if (!pr && !ag && !chat) return mxtHide();
  rpopHide();
  restOff();
  const el = (mxt.el ||= Object.assign(document.createElement('div'), { id: 'mxtip', role: 'tooltip' }));

  if (!el.isConnected) {
    document.body.append(el);

    if (!el._own) {
      el._own = true;
      mxtOwn(el);
    }
  }

  if (ag) agInfoSoon(session, ag, anchor);
  if (inSpace && prefs.spCard === false) return mxtHide(); // Settings › Space: no card

  const html = chat
    ? spChatHtml(chat)
    : ag
      ? inSpace
        ? spCardHtml(ag, session)
        : agCardHtml(ag, session)
      : mxCardHtml(pr, prGroups(session.prs).find(chain => chain.includes(pr)) || [pr], session);

  if (el._drawn !== html) {
    el.innerHTML = el._drawn = html;
    el.classList.toggle('links', !!el.querySelector('.mtchat, .mtundo')); // chats to go to, a reading to undo: the card takes the pointer
    fillAges(el);
  }

  const sq =
    ag || chat ? null : anchor.classList.contains('mxs') ? anchor : anchor.closest('.tmx')?.querySelector('.mxs.lead');

  if (mxt.sq !== sq) {
    mxt.sq?.classList.remove('hot');
    sq?.classList.add('hot');
    mxt.sq = sq;
  }

  const rect = anchor.getBoundingClientRect();
  const list = (head || (inSpace ? $('#space') : $('#sessions'))).getBoundingClientRect();
  const width = Math.min(inSpace ? SP_CARD_W : MXT_W, list.width - 12);

  el.style.setProperty('--w', `${width}px`);

  const height = el.offsetHeight;
  const cx = rect.left + rect.width / 2;
  const left = Math.max(list.left + 6, Math.min(cx - width / 2, list.right - 6 - width));

  const above = rect.top - 10 - height >= 8;
  const top = above ? rect.top - 10 - height : rect.bottom + 10;

  // from the header, in the app: a pane page under it would cover the card, so over the list, beside the column
  const far =
    !!head &&
    list.left - width - 8 >= 8 &&
    paneRects().some(
      pane =>
        pane.left < left + width &&
        left < pane.left + pane.width &&
        pane.top < top + height &&
        top < pane.top + pane.height,
    );

  el.classList.toggle('below', !above);
  el.classList.toggle('far', far);
  el.style.setProperty('--ax', `${Math.round(Math.max(14, Math.min(width - 14, cx - left)))}px`);
  Object.assign(el.style, { left: `${Math.round(far ? list.left - width - 8 : left)}px`, top: `${Math.round(top)}px` });

  if (!el.classList.contains('on')) {
    void el.offsetWidth;
    el.classList.add('on');
  } // where it stands first, then the spring
}

function mxtHide() {
  clearTimeout(mxt.timer);
  clearTimeout(mxt.out);
  mxt.a = null;
  mxt.sq?.classList.remove('hot');
  mxt.sq = null;
  mxt.el?.classList.remove('on');
}

const mxtOver = event => {
  const anchor = event.target.closest?.(MX_AT);

  if (!anchor || event.pointerType === 'touch') return;
  clearTimeout(mxt.out);
  if (anchor === mxt.a) return;
  mxt.a = anchor;
  clearTimeout(mxt.timer);
  if (mxt.el?.classList.contains('on')) mxtShow();
  else mxt.timer = setTimeout(mxtShow, anchor.matches('.spbt') ? MXT_CHAT : MXT_IN); // a node's title: a moment's rest first
};

const mxtOut = event => {
  const anchor = event.target.closest?.(MX_AT);

  if (!anchor || anchor.contains(event.relatedTarget) || event.relatedTarget?.closest?.(MX_AT)) return;
  clearTimeout(mxt.timer);
  mxt.out = setTimeout(mxtHide, MXT_OUT);
};

// The card is the pointer's too (2026-12-14): the chats that hold the PR are buttons on it, so it stays while the
// pointer is on it — on its way there as well, a moment — and goes when it leaves for anywhere but its square.
function mxtOwn(el) {
  el.addEventListener('pointerenter', () => clearTimeout(mxt.out));

  el.addEventListener('pointerleave', event => {
    if (/** @type {Element} */ (event.relatedTarget)?.closest?.(MX_AT)) return;
    mxt.out = setTimeout(mxtHide, MXT_OUT);
  });

  el.addEventListener('click', event => {
    const target = /** @type {Element} */ (event.target);
    const undo = /** @type {HTMLElement} */ (target.closest('.mtundo[data-sid]'));

    // Haiku's reading undone, or taken after all: the server settles the tie, and the card goes with the square's look
    if (undo) {
      api('PUT', `/api/sessions/${undo.dataset.sid}/pr-opinion`, {
        url: undo.dataset.url,
        undo: undo.dataset.undo === 'true',
      }).catch(error => note(undo, `Not changed: ${error.message}`, true));

      return mxtHide();
    }

    const chat = /** @type {HTMLElement} */ (target.closest('.mtchat[data-sid]'));

    if (!chat) return;
    mxtHide();
    openSession(chat.dataset.sid, { locate: true });
  });
}

for (const box of [$('#slist'), $('#shead'), $('#space')]) {
  box.addEventListener('pointerover', mxtOver);
  box.addEventListener('pointerout', mxtOut);
}

const SP_CARD_W = 320; // Space's agent card: what it was asked wants the room
