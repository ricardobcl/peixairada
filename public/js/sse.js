// ---- SSE ----------------------------------------------------------------------------
// The open chat's transcript as the page holds it (2026-10-03): which reading of the file (`gen` — a re-read numbers
// its entries afresh), how many of them it has (`upto`), and what the stream said while a fetch was on its way
// (`pending`). The fetch and the stream raced: an entry pushed before the answer landed went into the last chat's
// array, one in both was drawn twice, one pushed while a long chat was read was lost.
// Each ask is numbered and only the newest answer is taken (2026-10-14): two for one chat (a double click on its card,
// A → B → A) took both, and the second, read before what the stream had brought since the first, put the log back.
// A long chat's answer is its end alone (`more`): `rest` until what comes before it is on the page (olderFill).
const logOf = { id: null, gen: null, upto: null, waiting: false, pending: [], ask: 0, rest: null };

/** Nothing more to wait for: the older part is in, or the page is on another reading or another chat. */
function restIn() {
  logOf.rest?.resolve();
  logOf.rest = null;
}

/** A fetch on its way for chat `id`: the stream's entries wait for it. Its number, for `newest()`. */
function awaitEntries(id) {
  if (logOf.id !== id) restIn();
  return Object.assign(logOf, { id, waiting: true, ask: logOf.ask + 1, pending: logOf.id === id ? logOf.pending : [] })
    .ask;
}

const newest = ask => logOf.ask === ask;

/** A fetch's answer — its entries and its count (none: whatever comes is taken whole) — then what the stream said
 *  meanwhile. */
function takeEntries(id, data) {
  const pending = logOf.id === id ? logOf.pending : [];

  state.entries = data.entries;
  Object.assign(logOf, { id, gen: data.gen ?? null, upto: data.upto ?? null, waiting: false, pending: [] });
  if (data.more) logOf.rest ??= Promise.withResolvers();
  else restIn();
  for (const batch of pending) mergeEntries(batch);
}

/** The stream's entries for the open chat: only those past what the page has; another reading or a gap is a fetch. */
function mergeEntries(batch) {
  if (logOf.id !== batch.sessionId) return;

  if (logOf.waiting) {
    logOf.pending.push(batch);
    return;
  } // the fetch is on its way: after it

  if (batch.upto == null || logOf.upto == null) {
    state.entries.push(...batch.entries);
    return;
  } // a server from before the numbers, or a fetch that failed

  if (batch.was != null && batch.was === logOf.gen) {
    Object.assign(logOf, { gen: batch.gen, upto: logOf.upto + batch.by });
    if (batch.worked) logWorked(state.entries[batch.worked.at], batch.worked.ms);
    const { rest } = logOf;

    olderFill(batch.from).finally(() => {
      if (logOf.rest === rest) restIn(); // another chat's, opened meanwhile, is its own
      logTop();
    });
  } // the long chat this is the end of, read whole: the same entries, numbered in it

  if (batch.gen !== logOf.gen) {
    refetchCurrent();
    return;
  }

  const from = batch.upto - batch.entries.length;

  if (batch.upto <= logOf.upto) return; // had them all

  if (from > logOf.upto) {
    refetchCurrent();
    return;
  } // some went missing between

  state.entries.push(...batch.entries.slice(logOf.upto - from));
  logOf.upto = batch.upto;
}

// …and the summary: an answer older than a `session` event that came while it was on its way does not undo it
const sessionSeen = new Map(); // chat id → how many session events have come for it

function takeSession(id, data, seen) {
  if ((sessionSeen.get(id) || 0) === seen) state.sessions.set(id, heldTick(data.session));
  return state.sessions.get(id) || data.session;
}

/** The open chat again — its summary, its entries, its tabs — without moving anything else on the page. */
async function refetchCurrent() {
  const id = state.current;

  if (!id) return;

  const was = { entries: state.entries, gen: logOf.gen, upto: logOf.upto };
  const seen = sessionSeen.get(id) || 0;

  const ask = awaitEntries(id);
  const data = await api('GET', `/api/sessions/${id}/messages`).catch(() => null);

  if (state.current !== id || !newest(ask)) return;

  if (!data) {
    takeEntries(id, was);
    renderLog();
    return;
  } // what it had stands, and what came meanwhile is added

  const session = takeSession(id, data, seen);

  logAsked(false);
  takeEntries(id, data);
  renderHead(session);
  renderLog();
  syncTerm(session);
}

// The stream is opened again by hand, never by the browser's own retry (2026-11-27): that sends its keyed address to
// whatever answers next on the port. A drop doubts the server, and the next stream waits for its proof (keySafe).
let stream = null;
let streamTries = 0;

const connectSoon = () => setTimeout(connect, Math.min(5000, 250 * 2 ** streamTries++)); // a stream that keeps failing waits longer

/** Whether this page shows an alert itself, a tab allowed to or a Linux's window: the server is told, and on Linux shows
 *  none beside it. */
const showsBanners = () => (inApp ? onLinux : window.Notification?.permission === 'granted');

// allowed or refused with the page open: the stream says it as it opens, so another one
navigator.permissions
  ?.query({ name: 'notifications' })
  .then(status => {
    status.onchange = () => {
      if (!stream) return; // the next one says it
      stream.close();
      stream = null;
      connect();
    };
  })
  .catch(() => {}); // a browser that does not say: told at the next load

async function connect() {
  await keySafe();
  const es = (stream = new EventSource(keyed(`/events?page=${PAGE_NAME}${showsBanners() ? '&banners=1' : ''}`)));

  es.onopen = () => {
    streamTries = 0;
    bar.conn = true;
    bar.lost = false;
    renderBar();
    aboutLinkSay();
    railLink();
    fishDraw();
  };

  es.onerror = () => {
    if (stream !== es) return;
    bar.conn = false;
    bar.lost = es.readyState === EventSource.CLOSED;
    renderBar();
    aboutLinkSay();
    railLink();
    fishDraw(); // a word of yours on its way waits for it, and its box says so
    es.close();
    stream = null;
    doubtServer();
    if (bar.lost) {
      api('GET', '/api/key').then(connectSoon, () => {});
    } // turned away: for want of the key, the lock; else again
    else connectSoon();
  };

  es.addEventListener('snapshot', event => {
    const snapshot = JSON.parse(event.data);

    state.snapshots++;
    if ($('#lock').open) $('#lock').close(); // the stream let in: the key holds
    state.sessions = new Map(snapshot.sessions.map(session => [session.id, heldTick(session)]));
    // before anything draws the bar, which keeps since when they are off (quietSeg)
    state.notifications = snapshot.notifications !== false;
    state.gather = snapshot.gather === true;
    trialsNews(snapshot.trials || {}, true);
    sharesHeld(snapshot.shares);
    goalsNews(snapshot.goals, true);
    state.projects = snapshot.projects || [];
    state.pins = snapshot.pins || [];
    state.priority = snapshot.priority || [];
    state.hidden = snapshot.hidden || [];
    state.repos = snapshot.repos || {};

    for (const map of [
      tabs,
      tabOrder,
      homes,
      splits,
      autoSplit,
      stacked,
      zoomed,
      trees,
      tileSeen,
      focusView,
      state.unread,
      state.paneGh,
      state.paneWt,
      changesOpen,
      timelineOpen,
      tvNarrow,
      blanks,
      diffStats,
      changes.commit,
      changes.own,
      changes.tops,
      reviews,
      edits,
      agentsOpen,
      agentsAt,
      xTabs,
      fileTabs,
      closedTabs,
      waits,
    ]) {
      for (const id of [...map.keys()]) if (!state.sessions.has(id)) map.delete(id);
    }

    for (const id of Object.keys(prefs.agentCards)) if (!state.sessions.has(id)) delete prefs.agentCards[id]; // a chat gone from the board takes its page state with it
    state.about = snapshot.about || {};
    if (snapshot.config) state.config = snapshot.config;
    if (colorsSync(state.config.colors)) retheme(); // your accent and ground (2026-12-13)
    iconSync();
    renderSetup();
    showNotify();
    takeFindIndex(snapshot.findIndex || state.findIndex);
    state.autoIcons = snapshot.autoIcons === true;
    showAutoIcons();
    state.unsaved = snapshot.unsaved || null;
    state.blind = snapshot.github || null;
    state.jiraRefused = snapshot.jira || null;
    bornIs(snapshot.unborn || []);
    state.lost = snapshot.lost || null;
    state.tracking = snapshot.tracking || {};
    state.usagePoll = snapshot.usagePoll || 2;
    planNews(snapshot.plan === true);
    showTracking();
    // the usage answered before this snapshot found the switch unknown, and its loadTokens kept nothing (2026-12-01)
    if (state.tracking.tokens && !tokens.data) loadTokens();
    takeUpdate(snapshot.update);
    pageFollows(snapshot);
    if (snapshot.awake) state.awake = awakeOf(snapshot.awake);

    if (snapshot.chat) {
      state.chat = snapshot.chat;
      chatChanged(true);
    }

    if (snapshot.loops) loopsNews(snapshot.loops);
    if (snapshot.desk) deskNews(snapshot.desk);
    fishNews(snapshot.fish || null);
    if (snapshot.plugins) pluginsNews(snapshot.plugins);

    slackNews(snapshot.slackLook);

    if (snapshot.lunch) {
      state.lunch = snapshot.lunch;
      lunchChanged();
    }

    state.clones = new Map((snapshot.clones || []).map(clone => [clone.dir, clone])); // the clones under way, a reload in the middle of one
    state.editors = snapshot.editors || null;
    edSay(); // whether Zed is on this Mac, and its install
    state.key = snapshot.key || null;
    showKey();
    state.serverNotify = snapshot.notify === 'native' && !showsBanners(); // the server posts its own banners: the app must not double them
    renderBoard();
    welcomeSync();
    const want = hashId();

    if (want && !state.current && state.sessions.has(want) && noneLeft(state.sessions.get(want))) {
      leaveEmpty(state.sessions.get(want));
    } else if (want && !state.current && state.sessions.has(want)) {
      tvFromHash(state.sessions.get(want));
      void openSession(want).then(() => placeAgain(state.current === want));
    } else if (!state.current) {
      showHome();
      placeAgain();
    } // nothing to open: the home (2026-10-10)
    // A snapshot with a chat already open is a reconnect — the server restarted, the stream dropped — and the entries
    // pushed while the stream was down never came (2026-09-27): fetch the open chat again, in place. Not openSession,
    // which would close the PR in the pane and scroll the list.
    else if (state.current && state.sessions.has(state.current)) refetchCurrent();
  });

  es.addEventListener('session', event => {
    const session = heldTick(JSON.parse(event.data));
    const was = state.sessions.get(session.id);

    state.sessions.set(session.id, session);
    sessionSeen.set(session.id, (sessionSeen.get(session.id) || 0) + 1);
    const landed = was?.status === 'working' && session.status === 'idle' && !session.done;

    if (landed) {
      landedAt.set(session.id, performance.now());
      noteMotion(session.id, 'landed');
    } // the reply landed: the card flares once (flareLanded)

    const woke = !!was && !!session.wokeAt && session.wokeAt !== was.wokeAt; // back from a snooze: its card flares once as it arrives (2026-11-24, round XXX's H4)

    if (woke) {
      landedAt.set(session.id, performance.now());
      noteMotion(session.id, 'woke');
    }

    const heard = was && asking(was) && !asking(session) && session.alive && !session.done;

    if (heard) {
      heardAt.set(session.id, performance.now());
      noteMotion(session.id, 'heard');
    } // the question answered: its card hears it (flareLanded)

    if (session.id === state.current && session.removed) {
      if (!was?.removed) moveOn(session.id);
    } // deleted from another page; found by ⌥⌘K, it stays open
    else if (session.id === state.current && !onBoard(session) && session.done) {
      leaveChat();
    } // an empty chat ticked done: its card is gone, and so is the chat
    else if (session.id === state.current && noneLeft(session)) leaveEmpty(session);

    if (session.id === state.current && String(session.lastUserAt || '') > String(was?.lastUserAt || '')) {
      followCard.id = session.id;
    } // your word: the next draw takes the list to its card

    if (landed || heard || woke) renderBoard();
    else renderBoardSoon(); // a landing is drawn as it is said, flare and all
    homeSoon(landed); // the home its facts, the day again when a turn lands

    if (session.id === state.current) {
      renderHead(session);
      syncTerm(session);
      renderPresence();
    } else if (state.sessions.get(state.current)?.links?.some(link => link.id === session.id)) {
      renderResume(state.sessions.get(state.current));
      agsKidsSoon(state.sessions.get(state.current));
    } else if (partOfGoal(session.id)?.goal.chat === state.current) {
      syncTerm(state.sessions.get(state.current));
      renderFoot(state.sessions.get(state.current));
    } // where it went on may have only just come up (2026-11-04); a chat it started moved

    // The chats step follows its chats — one ticked there leaves, one that stopped clauding says ready.
    if (
      $('#pick').open &&
      pick.mode === 'chats' &&
      (pick.list.some(chat => chat.id === session.id) || scopeChats(pick.ctx).some(chat => chat.id === session.id))
    ) {
      pickRender(true);
    }
  });

  es.addEventListener('entries', event => {
    const batch = JSON.parse(event.data);

    if (batch.sessionId === state.current) {
      mergeEntries(batch);
      renderLog();
    }
  });

  es.addEventListener('projects', event => {
    state.projects = JSON.parse(event.data).projects || [];
    renderBoardSoon();
  });

  es.addEventListener('repos', event => {
    state.repos = JSON.parse(event.data).repos || {};
  });

  es.addEventListener('pins', event => {
    state.pins = JSON.parse(event.data).pins || [];
    renderBoardSoon();
  });

  es.addEventListener('priority', event => {
    state.priority = JSON.parse(event.data).priority || [];
    renderBoardSoon();
  }); // Top priority's order (2026-11-24), another page's or a /clear's

  es.addEventListener('hidden', event => {
    state.hidden = JSON.parse(event.data).hidden || [];
    renderBoard();
    if ($('#pick').open) pickRender();
  });

  es.addEventListener('notifications', event => {
    const { on, gather } = JSON.parse(event.data);

    state.notifications = on !== false;
    state.gather = gather === true;
    showNotify();
  });

  es.addEventListener('findIndex', event => takeFindIndex(JSON.parse(event.data)));

  es.addEventListener('unsaved', event => {
    state.unsaved = JSON.parse(event.data).why;
    renderBar();
  });

  es.addEventListener('github', event => {
    state.blind = JSON.parse(event.data).blind;
    renderBar();
    homeSoon();
  });

  es.addEventListener('jira', event => {
    state.jiraRefused = JSON.parse(event.data).refused;
    renderBar();
  });

  es.addEventListener('lost', event => {
    state.lost = JSON.parse(event.data);
    renderBar();
  });

  es.addEventListener('autoIcons', event => {
    state.autoIcons = JSON.parse(event.data).on === true;
    showAutoIcons();
  });

  es.addEventListener('tokens', () => loadTokens()); // the tokens' scan is done (2026-12-01): the counts as they are

  es.addEventListener('tracking', event => {
    const data = JSON.parse(event.data);

    planNews(data.plan === true);
    state.usagePoll = data.poll || state.usagePoll; // how often to ask: one select, no race to mind

    if (track.out) {
      // a switch's save is out here: its answer says the switches, newer than this word (2026-12-01) — but not a
      // Forget… elsewhere, which its answer never says (2026-12-02, the review)
      if (data.forgot) trackingMoved(state.tracking, true);
      return;
    }

    const before = state.tracking;

    state.tracking = data.tracking || {};
    showTracking();
    trackingMoved(before, !!data.forgot); // off or forgotten elsewhere: this page's copies go too (2026-12-02)
  }); // Settings › Usage, from this page or another

  es.addEventListener('update', event => takeUpdate(JSON.parse(event.data)));

  es.addEventListener('awake', event => {
    state.awake = awakeOf(JSON.parse(event.data));
    awakeChanged();
  });

  es.addEventListener('clone', event => cloneEvent(JSON.parse(event.data)));
  es.addEventListener('removefail', event => removeFailed(JSON.parse(event.data)));

  es.addEventListener('editor', event => {
    state.editors = JSON.parse(event.data);
    edSay();
  });

  es.addEventListener('key', event => {
    state.key = JSON.parse(event.data);
    showKey();
  });

  es.addEventListener('config', event => {
    const config = JSON.parse(event.data);

    if (JSON.stringify(config) === JSON.stringify(state.config)) return;
    state.config = config;
    configChanged();
  }); // the echo of a save made here is no news

  es.addEventListener('terminal', event => {
    const termNews = JSON.parse(event.data);

    bornHeard(termNews);
    const term = termFor(termNews.id);

    if (!term) return;

    // The holder's chat changed: a new chat just registered, or /clear (or /resume) in the drawer gave the same
    // process a new session id and the server re-linked the holder (2026-09-20). Follow it — the drawer stays
    // attached, the pane shows the chat it now runs; the old card is a stale chat now, and opening it again would
    // resume the old context in a second process.
    if (termNews.sessionId && termNews.sessionId !== term.sessionId) {
      const was = term.sessionId;

      term.sessionId = termNews.sessionId;
      if (was) carryChat(was, termNews.sessionId);
      ppcCarry(was, termNews.sessionId); // beside its PR, it stays there
      // a part's drawer beside its goal's main chat goes on where it is (2026-12-29)
      const beside = !!was && was !== state.current && [was, termNews.sessionId].some(id => goalsIn.get(id)?.part);

      if (state.current !== termNews.sessionId && !beside) openSession(termNews.sessionId);
    }

    if (termNews.exited !== null) termEnded(term, termNews.exited, termNews.why);
  });

  // The process's column goes on with it (2026-10-14): its tabs, its split and how it stands, its pages, its changes
  // tab, its /focus — the per-chat page state, keyed by the chat it left, moved to the one it runs now; not onto a
  // chat that has a layout of its own (a /resume into a chat the board has shown), and never its unread count.
  function carryChat(from, to) {
    const maps = [
      tabs,
      tabOrder,
      homes,
      zoomed,
      trees,
      tileSeen,
      focusView,
      state.paneGh,
      state.paneWt,
      blanks,
      changes.pr,
      changes.commit,
      changes.own,
      changes.tops,
      tvNarrow,
      reviews,
      edits,
      agentsAt,
      xTabs,
      fileTabs,
      closedTabs,
      waits,
    ];

    const sets = [splits, autoSplit, stacked, changesOpen, timelineOpen, agentsOpen];

    if (![...maps, ...sets].some(store => store.has(from)) || [...maps, ...sets].some(store => store.has(to))) return;

    for (const map of maps) {
      if (map.has(from)) {
        map.set(to, map.get(from));
        map.delete(from);
      }
    }

    for (const set of sets) {
      if (set.has(from)) {
        set.add(to);
        set.delete(from);
      }
    }

    for (const gone of closedTabs.get(to) || []) gone.sid = to;
  }

  es.addEventListener('alert', event => onAlert(JSON.parse(event.data)));

  es.addEventListener('chat', event => {
    state.chat = JSON.parse(event.data);
    chatChanged();
  });

  es.addEventListener('loops', event => loopsNews(JSON.parse(event.data))); // the loops (2026-12-14): every change

  es.addEventListener('goals', event => goalsNews(JSON.parse(event.data).goals)); // the goals, whole (2026-12-29)

  es.addEventListener('trials', event => trialsNews(JSON.parse(event.data))); // a part on trial, on or off

  es.addEventListener('desk', event => deskNews(JSON.parse(event.data))); // the PRs that wait on you (2026-12-22)

  es.addEventListener('fish', event => fishNews(JSON.parse(event.data))); // who has waited on you, its talk (2026-12-24)

  es.addEventListener('share', event => shareNews(JSON.parse(event.data))); // a page Claude looks at by itself (2026-12-24)
  es.addEventListener('slack', event => slackNews(JSON.parse(event.data))); // Home's catch-up (2026-12-24)
  es.addEventListener('slackGive', event => slackGive(JSON.parse(event.data))); // Give to Claude, there too (2026-12-28)
  es.addEventListener('slackOpen', event => slackAsk(JSON.parse(event.data))); // Open in Slack, in a chat (2026-12-27)

  es.addEventListener('lunch', event => {
    state.lunch = JSON.parse(event.data);
    lunchChanged();
  });

  es.addEventListener('chatmsgs', event => chatMsgs(JSON.parse(event.data)));
  es.addEventListener('plugins', event => pluginsNews(JSON.parse(event.data)));
  es.addEventListener('x', event => pluginEvent(JSON.parse(event.data))); // a plugin's own
  es.addEventListener('pluginReload', pluginReload); // a watched plugin's file saved
}

connect(); // a ticket in the address first, and the server proven: the stream wants the key
