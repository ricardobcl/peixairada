// ---- the tour: the board's main parts, one at a time (2026-10-14) ------------------------------------------------
// A modal dialog the size of the window (#tour): a hole in a dim veil round one part of the board and a card beside
// it saying what the part is and its keys — ← → or the buttons, esc or Skip to leave. It comes up on its own once,
// after the first run's question is answered (welcomeAnswer, unless prefs.toured), and whenever asked: Settings'
// head, the launcher (⌥⌘L), home's keys line and the ? sheet. A step's part is looked for on the
// board as it stands — a chat open or not, the list hidden or not —: one that is not
// there shows the card in the middle, or is left out when the step is about it alone (`need`). Look, don't touch: the
// board under the veil is inert, and nothing is opened, folded or moved for the tour but a card brought into view.
const tour = { steps: [], i: 0, els: [], drawn: '', timer: 0, done: false };

/** An element with a box on screen, else null. */
const onScreen = el => {
  const rect = el?.getBoundingClientRect();

  return rect &&
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.top < innerHeight &&
    rect.right > 0 &&
    rect.left < innerWidth
    ? el
    : null;
};

/** The card the tour points at: one that is doing something, else the open chat's, else the top one. */
const tourCard = () => {
  const cs = [...document.querySelectorAll('#slist > .card')];

  return (
    cs.find(card => card.matches('.asking, .working, .watching')) ||
    cs.find(card => card.classList.contains('active')) ||
    cs[0] ||
    null
  );
};

/** A step's keys as rows: what you press, what it does. */
const tourKeys = rows =>
  `<div class="tkeys">${rows
    .map(
      ([press, does]) =>
        `<span>${press
          .split(' ')
          .map(key => `<kbd>${key}</kbd>`)
          .join(' ')}</span><span>${does}</span>`,
    )
    .join('')}</div>`;

const TOUR = [
  {
    id: 'hello',
    mid: true,
    logo: true,
    title: 'Every Claude Code chat on this Mac, on one board',
    text: () =>
      'The terminal’s, VS Code’s and the board’s own — read from what Claude Code already writes, and never written to. Here are the main parts, in a couple of minutes.',
    how: () =>
      '<kbd>←</kbd> <kbd>→</kbd> to move · <kbd>esc</kbd> to leave — Settings, <kbd>⌥⌘L</kbd> and home take you round again',
  },
  {
    id: 'list',
    at: () => ($('#slist > .card') ? $('#slist') : $('#sessions')),
    title: 'The one waiting for you is on top',
    text: () =>
      `${prefs.listHidden ? 'Hidden for now — <kbd>⌥⌘B</kbd>, or the rail’s list switch, brings it back. ' : $('#slist > .card') ? '' : 'Empty for now — <kbd>⌥⌘N</kbd> starts a chat. '}Every chat sorts into lanes by what it needs: <b>Asking you</b>, <b>Clauding</b>, <b>Watching</b>, <b>Ready</b>, then <b>Idle</b> and <b>Done</b>, folded. In each lane the newest word leads; a lane’s head folds it.`,
  },
  {
    id: 'card',
    need: true,
    at: tourCard,
    title: 'A card is a chat',
    text: () =>
      'You see what it is doing without opening it: its glyph turns while Claude works, a light goes slowly round the card while a monitor watches, its edge pings red while it asks you something. Its PRs sit at the top right. <b>✓</b> ticks it done; a right-click has the rest.',
  },
  {
    id: 'rail',
    side: 'right',
    at: () => onScreen($('#rail')),
    title: 'Places, down the left',
    text: () =>
      'The fish on top is <b>Home</b> — what wants you; it turns belly-up while the server is not answering —, then every chat, <b>PRs</b> (<kbd>⌥⌘Y</kbd>), <b>Skills</b>, <b>Loops</b> and <b>Find</b>: <kbd>⌥⌘K</kbd> finds any chat, a skill or an agent, by any letters in order (<em>chk rtr</em> finds <em>checkout retry</em>). Then your saved views, the switches for Space (<kbd>⌥⌘X</kbd>, experimental: every chat as a node of its agents, in the list’s place) and the list (<kbd>⌥⌘B</kbd>), and at the foot <kbd>⌥⌘L</kbd> and the settings, About their last part.',
  },
  {
    id: 'find',
    side: 'below',
    at: () => onScreen($('#gbar')),
    title: 'Narrow the list',
    text: () =>
      'The bar atop the list says what it shows and how many. <b>Filter</b> narrows it — the chats with a new reply, the pinned alone in your order (its pin and count on the bar too, <kbd>⌥⌘U</kbd>), a person on their PRs —, a project’s chip is <kbd>⌥⌘P</kbd>’s, and each × lets one go; <b>Save view</b> keeps them as a place on the rail. <b>Display</b> sets how a chat is drawn; <b>＋</b> starts one.',
  },
  {
    id: 'new',
    mid: true,
    title: 'A new chat, anywhere',
    text: () =>
      '<kbd>⌥⌘N</kbd> asks where — nowhere in particular, the project in view, another, any repo in your folders, or one to clone — then offers its open chats, or a new one: in the folder, or <b>in a new worktree</b>, on a branch of its own. Claude starts in a terminal on the board, and the chat has its card at once. <kbd>⌥⌘O</kbd> goes straight to your quick project.',
    pic: () =>
      `<div class="tmock"><div class="hd"><kbd>⌥⌘N</kbd> › widgets</div><div class="r on">＋ new chat</div><div class="r">＋ new chat in a new worktree<small>a branch of its own</small></div><div class="r"><i style="--c: var(--idle)"></i>Fix the checkout retry<small>ready</small></div><div class="r"><i style="--c: var(--working)"></i>Bump the SDK<small>clauding</small></div></div>`,
  },
  {
    id: 'chat',
    at: () => (state.current ? [$('#groups'), $('#resume')] : $('#chat')),
    title: () => (state.current ? 'The chat, live' : 'The chat you open comes up here'),
    text: () =>
      `${state.current ? 'Its transcript, as Claude writes it.' : 'With none open, this is home: what wants you, and why. Click a card and its transcript comes up, live.'} When its claude runs on the board it is a real terminal to type into, and a chat whose claude has ended offers to resume it here.`,
  },
  {
    id: 'props',
    need: true,
    side: 'left',
    at: () => (state.current ? [onScreen($('#propsBtn')), onScreen($('#props'))].filter(Boolean) : null), // its switch, over it
    title: 'Everything about the chat, beside it',
    text: () =>
      'Its state, project, folder, branch and model; its PRs with their checks and whose move it is, its tickets, agents, skills and what runs behind the turn. A value with a menu changes it — done, snoozed, pinned, muted —, a PR or a ticket opens. The switch at the right end of the chat’s header puts the column away, and brings it back.',
  },
  {
    // tabs and panes, one step (2026-12-14; the keys to its tabs and the split were two): the header's ＋ and the layout
    // control with one pane; split, the strip of the pane the keys are in, whose + is that pane's, and the layout
    id: 'panes',
    side: 'below',
    at: () =>
      state.current
        ? [
            onScreen($('#plusBtn')) || (splitNow() ? onScreen($(GEL[focusG].tabs)) : null),
            onScreen($('#layoutBtn')),
          ].filter(Boolean)
        : null,
    title: 'Tabs and panes',
    text: () =>
      `${state.current ? 'Everything the chat has' : 'Once a chat is open, everything it has'} opens on a tab beside it: <b>＋</b> lists each kind with its key, and the layout control splits the column into panes — side by side or stacked — and makes it one again. Split, each pane's strip has its own +; a tab's right-click moves it, splits with it or fills the column with its pane.${inApp ? '' : ' In a browser, GitHub and VS Code Web open in tabs of their own.'}`,
    pic: () =>
      tourKeys([
        ['⌥⌘C', 'its Claude, in a terminal here — or taken over from where it runs'],
        ['⌥⌘T', 'a shell in its folder · <kbd>⌘T</kbd> another'],
        ['⌥⌘G', 'its PR on GitHub, or the repo'],
        ['⌥⌘E', `its folder in ${inEdName()} · <kbd>⌥⌘V</kbd> in ${editor().name} itself`],
        ['⌥⌘D', 'what it changed: the last turn, the uncommitted tree, the branch, a PR'],
        ['⌘2', 'side by side · <kbd>⌥⌘2</kbd> stacked · <kbd>⌘0</kbd> one pane · <kbd>⇧⌘⏎</kbd> fills the column'],
      ]),
  },
  {
    id: 'prs',
    side: () => (state.current ? 'below' : 'right'),
    at: () =>
      (state.current && onScreen($('#prToggle'))) ||
      [...document.querySelectorAll('#slist > .card .tmx')].find(onScreen) ||
      null,
    title: 'PRs and tickets link themselves',
    text: () =>
      'Every PR the chat names is put on it once GitHub finds it there — a link, <em>#12</em> or <em>widgets#12</em> in what you or Claude wrote, one Claude opened — and Jira tickets by their key or the branch’s name. A square says its state, in the header its CI too, and the pointer on one brings up the rest; the git mark beside the header’s lists them, each with its diff, the editor at its branch and a chat on it. Right-click one that doesn’t belong to take it off. The PRs need <b>gh</b>, signed in.',
    pic: () =>
      `<div class="tlink"><span class="tq">“…#12 is the base, and acme/widgets#13 depends on it”</span><span class="tto">→ <b>#12</b><span class="tchip" data-state="open"></span><span class="tchip" data-state="draft"></span><span class="tchip tk"></span></span></div>`,
  },
  {
    id: 'move',
    side: () => (onScreen($('#shead .hmove')) ? 'below' : 'above'),
    at: () => onScreen($('#shead .hmove')) || onScreen($('#slist > .card .prmove')) || onScreen($('#gbar')),
    title: 'What each PR needs',
    text: () =>
      'Every PR has one next step: <b>reply</b> when someone wrote or pushed after your last word, <b>fix</b> when its checks fail or it conflicts, <b>review</b> when yours is asked, <b>merge</b> when it is approved and green — else it waits. The card and the header say the most pressing one and count the rest; the properties list them by step. A reply or a review brings the chat back from Done and sends a notification; ⌥-click its tag lets that round go.',
    pic: () =>
      `<div class="tlink"><span class="tto"><b class="stg" data-step="reply">${stepIcon('reply')}reply</b><span class="tq">#12 · changes asked by alex</span></span><span class="tto"><b class="stg" data-step="fix">${stepIcon('fix')}fix</b><span class="tq">#14 · checks failing</span></span><span class="tto"><b class="stg" data-step="merge">${stepIcon('merge')}merge</b><span class="tq">#9 · approved by sam</span></span></div>`,
  },
  {
    id: 'timeline',
    side: () => (onScreen($('#tv .tvl')) ? 'left' : 'below'),
    at: () => onScreen($('#tv .tvl')) || (state.current && onScreen($('#moreBtn'))) || null,
    title: 'The chat and its PRs, in one order',
    text: () =>
      '<kbd>⌥⌘J</kbd> opens its timeline on a tab: your prompts, each of Claude’s turns as one line, and every PR’s reviews, comments, pushes and CI between them, a lane per stack or loose PR. The chips at its head narrow it — you, Claude, each PR with its step, the ones with nothing to do folded into one; ⌥-click one for it alone. Its foot says what is needed now, a line a step. A click on a <b>reply</b> or a <b>review</b>, or its notification, lands on that PR’s move.',
    pic: () =>
      onScreen($('#tv .tvl'))
        ? ''
        : `<div class="tmock"><div class="hd"><kbd>⌥⌘J</kbd> › timeline</div><div class="r"><i style="--c: var(--muted)"></i>You · address joel’s two comments</div><div class="r"><i style="--c: var(--accent)"></i>Claude · worked 17m · pushed #482<small>answers joel</small></div><div class="r on"><i style="--c: var(--pr-open)"></i>#482 · mara commented<small>your move</small></div></div>`,
  },
  {
    id: 'subagents',
    side: () => (onScreen($('#agv .agsl')) ? 'left' : 'below'),
    at: () => onScreen($('#agv .agsl')) || (state.current && onScreen($('#moreBtn'))) || null,
    title: 'Its sub-agents, on one tab',
    text: () =>
      'When a chat sends agents out, <kbd>⇧⌘A</kbd> lists them: its team, then its rounds, the newest first, a quiet one on top in amber. Pick one for what it was asked, what it did, its report, its PR and its files. <b>Tell it…</b> and <b>Stop</b> are typed into the chat’s Claude and left for you to send. <b>Reports</b> puts what they found one after another.',
    pic: () =>
      onScreen($('#agv .agsl'))
        ? ''
        : `<div class="tmock"><div class="hd"><kbd>⇧⌘A</kbd> › sub-agents</div><div class="r"><i style="--c: var(--working)"></i>Load-test the queue<small>quiet 17m</small></div><div class="r on"><i style="--c: var(--accent)"></i>Test the client<small>20m</small></div><div class="r"><i style="--c: var(--idle)"></i>Write the queue’s client<small>#12 · 22m</small></div></div>`,
  },
  {
    id: 'prsplace',
    side: 'right',
    at: () => onScreen($('#rail [data-place="prs"]')) || null,
    title: 'Every PR that waits on you',
    text: () =>
      '<kbd>⌥⌘Y</kbd> lists what waits on you on GitHub, a chat on it or none, by what there is to do: <b>Reply</b>, <b>Fix</b>, <b>Review</b>, <b>Merge</b>. Open one and do it there: answer the comments, have Claude review it or fix it, approve, run a failed check again, merge. What Claude writes waits for your press, except where you said <b>Always</b>. A dot on the rail says something waits.',
  },
  {
    id: 'skills',
    side: 'right',
    at: () => onScreen($('#rail [data-place="skills"]')) || null,
    title: 'Skills, and agents',
    text: () =>
      '<kbd>⌥⌘A</kbd> puts Skills in the list’s place: every skill your chats can reach — the project’s, yours, claude.ai’s, the Claude Code plugins’, Claude Code’s own —, how chats used each and what its line in the listing costs. Its <b>Agents</b> tab does the same for agents: where each lives and who wins its name, what is off in its file, every run and the ones at work now. A project’s or yours is edited right on its page; <kbd>⌥⌘K</kbd> finds either.',
  },
  {
    id: 'loops',
    side: 'right',
    at: () => onScreen($('#rail [data-place="loops"]')) || null,
    title: 'Loops, which keep at it for you',
    text: () =>
      '<kbd>⌥⌘Z</kbd> says what goes on without you, a sentence each: chats that look again when their PR moves, a PR reviewed until it is ready to approve, the environment branches rebased each morning, a brief before you sit down. A sentence’s coloured words are yours to change, its switch is at the right, and the line under it opens what it did. Say another in your own words in the box at the foot. A loop asks before it posts, sends or pushes, but where you said it need not: a row over the list while it does.',
  },
  {
    id: 'bar',
    need: true,
    side: 'above',
    at: () => onScreen($('#sbar')),
    title: 'The machine, at the foot',
    text: () =>
      'On the left what waits on you: who is asking — a click lists them, longest wait first — and the quiet you are in: notifications off, or gone fishing. Then the people on your chats’ PRs — GitHub’s mark unfolds their faces, and a face narrows the list to that person’s chats — and the fish, which swims faster the more Claude is at work, and answers questions about the board once Settings, General has it on. On the right the machine: a clone or an update under way, the Mac’s CPU and memory, your plan’s limits window by window, the cup that keeps the Mac awake, and the clock.',
  },
  {
    id: 'keys',
    mid: true,
    title: 'Anything, from the keyboard',
    text: () =>
      '<kbd>⌥⌘L</kbd> finds anything — a chat, a project, a PR, a ticket, an action, a switch. <kbd>⌥⌘0</kbd> shows your day, and <kbd>?</kbd> every key.',
  },
  {
    id: 'bye',
    mid: true,
    title: 'That’s the board',
    text: () =>
      '<kbd>⌘,</kbd> has the settings — light or dark, card sizes and where your repos live. The tour is there too, in <kbd>⌥⌘L</kbd> and on home, whenever you want it again.',
  },
];

/** A step's part as it stands: its elements on screen — one, or a few drawn round as one (the chat and its resume bar). */
const tourAt = step => {
  try {
    return [step.at?.()].flat().filter(el => {
      const rect = el?.getBoundingClientRect();

      return rect && rect.width > 0 && rect.height > 0;
    });
  } catch {
    return [];
  }
};

const tourVal = value => (typeof value === 'function' ? value() : value);

function tourStart() {
  for (const dialog of /** @type {NodeListOf<HTMLDialogElement>} */ (document.querySelectorAll('dialog[open]'))) {
    if (dialog.id !== 'tour') dialog.close();
  }

  document.querySelectorAll('.note').forEach(stale => stale.remove()); // a word left from before — the last tour's, say
  const dlg = $('#tour');

  if (inApp) post({ type: 'focus' }); // from the pane's keys, the board needs the keyboard back

  if (!dlg.open) {
    tour.steps = TOUR.filter(step => !step.need || tourAt(step).length);
    tour.done = false;
    tour.drawn = '';
    dlg.classList.add('still');
    dlg.showModal();
    repostPane();
    tour.timer = setInterval(tourPlace, 400);
    addEventListener('resize', tourPlace); // the board goes on under it: a card moved, a chat opened elsewhere
  }

  tourShow(0);
  $('#tour .tcard').getBoundingClientRect();
  dlg.classList.remove('still'); // the first place taken before the glide is on
}

function tourShow(stepIndex) {
  const stepCount = tour.steps.length;

  tour.i = Math.max(0, Math.min(stepCount - 1, stepIndex));

  const step = tour.steps[tour.i];
  const last = tour.i === stepCount - 1;

  tour.els = tourAt(step);

  const el = tour.els[0];
  const list = el?.closest('#slist'); // a card out of the list's sight comes into it — the one thing moved for the tour

  if (list && el !== list) {
    const rect = el.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();

    if (rect.top < listRect.top || rect.bottom > listRect.bottom) el.scrollIntoView({ block: 'nearest' });
  }

  $('#tour .tcard').classList.toggle('mid', !!step.mid);
  const logo = $('#tourLogo');

  logo.hidden = !step.logo;
  if (step.logo && !logo.firstChild) logo.innerHTML = appIcon('tour');

  $('#tour .tdots').innerHTML = tour.steps
    .map((_, index) => `<i class="${index === tour.i ? 'on' : index < tour.i ? 'past' : ''}"></i>`)
    .join('');

  $('#tourNum').textContent = `${tour.i + 1} of ${stepCount}`;
  $('#tourTitle').textContent = tourVal(step.title);
  $('#tourText').innerHTML = tourVal(step.text);
  $('#tourPic').innerHTML = step.pic ? step.pic() : '';
  $('#tourHow').innerHTML = step.how ? step.how() : '';
  $('#tourBack').hidden = !tour.i;
  $('#tourSkip').hidden = last;
  $('#tourNext').textContent = !tour.i ? 'Show me round' : last ? 'Done' : 'Next';
  $('#tourSay').textContent = `Step ${tour.i + 1} of ${stepCount}: ${$('#tourTitle').textContent}`;
  const tin = $('#tour .tin');

  tin.classList.remove('in');
  void tin.offsetWidth;
  tin.classList.add('in');
  tour.drawn = '';
  tourPlace();
  $('#tourNext').focus({ preventScroll: true });
}

/** The hole round the step's part and the card beside it, on whichever side has the room — the step's own first —,
 *  else inside the part at its foot; a step with none, the card centred. Reads first, then writes, and only what moved. */
function tourPlace() {
  const dlg = $('#tour');

  if (!dlg.open) return;
  const step = tour.steps[tour.i];

  if (!step) return;
  if (step.at) tour.els = tourAt(step); // the board goes on under it: the part found again, wherever it is now

  const card = $('#tour .tcard');
  const WIDTH = innerWidth;
  const HEIGHT = innerHeight;
  const MARGIN = 12;
  const GAP = 14;
  const PADDING = 6;
  const top = (state.notch?.top || 0) + MARGIN;

  const cw = card.offsetWidth;
  const ch = card.offsetHeight;
  const rs = tour.els.map(el => el.getBoundingClientRect());

  const bounds = rs.length
    ? {
        left: Math.min(...rs.map(rect => rect.left)),
        top: Math.min(...rs.map(rect => rect.top)),
        right: Math.max(...rs.map(rect => rect.right)),
        bottom: Math.max(...rs.map(rect => rect.bottom)),
      }
    : null;

  let spot = null;
  let cardLeft = (WIDTH - cw) / 2;
  let cardTop = (HEIGHT - ch) / 2;

  if (bounds && bounds.right > 0 && bounds.left < WIDTH && bounds.bottom > 0 && bounds.top < HEIGHT) {
    // off the window (a card scrolled away since), none
    const left = Math.max(2, bounds.left - PADDING);
    const tp = Math.max(2, bounds.top - PADDING);
    const rt = Math.min(WIDTH - 2, bounds.right + PADDING);
    const bottom = Math.min(HEIGHT - 2, bounds.bottom + PADDING);

    spot = { x: left, y: tp, w: rt - left, h: bottom - tp };

    const room = {
      right: WIDTH - rt - GAP - MARGIN,
      left: left - GAP - MARGIN,
      below: HEIGHT - bottom - GAP - MARGIN,
      above: tp - GAP - top,
    };

    const side = [tourVal(step.side), 'right', 'left', 'below', 'above'].find(
      place => place && room[place] >= (place === 'right' || place === 'left' ? cw : ch),
    );

    const cx = (left + rt - cw) / 2;
    const cy = (tp + bottom - ch) / 2;

    [cardLeft, cardTop] =
      side === 'right'
        ? [rt + GAP, cy]
        : side === 'left'
          ? [left - GAP - cw, cy]
          : side === 'below'
            ? [cx, bottom + GAP]
            : side === 'above'
              ? [cx, tp - GAP - ch]
              : [cx, bottom - ch - 24];
  }

  cardLeft = Math.round(Math.max(MARGIN, Math.min(WIDTH - cw - MARGIN, cardLeft)));
  cardTop = Math.round(Math.max(top, Math.min(HEIGHT - ch - MARGIN, cardTop)));

  const hh = spot
    ? { x: Math.round(spot.x), y: Math.round(spot.y), w: Math.round(spot.w), h: Math.round(spot.h) }
    : { x: Math.round(WIDTH / 2), y: Math.round(HEIGHT / 2), w: 0, h: 0 };

  const key = `${hh.x},${hh.y},${hh.w},${hh.h},${cardLeft},${cardTop}`;

  if (key === tour.drawn) return;
  tour.drawn = key;
  const hole = $('#tour .thole');

  hole.classList.toggle('none', !spot);
  hole.style.translate = `${hh.x}px ${hh.y}px`;
  hole.style.width = `${hh.w}px`;
  hole.style.height = `${hh.h}px`;
  card.style.translate = `${cardLeft}px ${cardTop}px`;
}

$('#tourNext').onclick = () => {
  if (tour.i < tour.steps.length - 1) return tourShow(tour.i + 1);
  tour.done = true;
  $('#tour').close();
};

$('#tourBack').onclick = () => tourShow(tour.i - 1);
$('#tourSkip').onclick = () => $('#tour').close();

$('#tour').addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;

  if (event.key === 'ArrowRight' && tour.i < tour.steps.length - 1) {
    event.preventDefault();
    tourShow(tour.i + 1);
  } else if (event.key === 'ArrowLeft' && tour.i) {
    event.preventDefault();
    tourShow(tour.i - 1);
  }
});

// Left before the end — Skip, esc, a key that closes dialogs —, it says where it waits.
$('#tour').addEventListener('close', () => {
  clearInterval(tour.timer);
  tour.timer = 0;
  removeEventListener('resize', tourPlace);
  prefs.toured = true;
  savePrefs();
  $('#tourPic').innerHTML = '';
  news.hold = false; // its pictures borrow the board's own classes (.ymove): none left behind

  if (!tour.done) {
    note(
      onScreen($('#home .hgo[data-go="tour"]')) || $('#shead'),
      'The tour waits in Settings (⌘,), ⌥⌘L and home, whenever you want it',
    );
  }
});

for (const selector of ['#tourBtn', '#ksTour']) $(selector).onclick = tourStart;
$('#ksNews').onclick = () => newsOpen(0);
