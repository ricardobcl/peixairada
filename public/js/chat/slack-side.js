// ---- A Slack link opened (2026-12-24) ---------------------------------------------------------------------------------
// In Slack's app: the thread itself is drawn in the chat (2026-12-28). ⌥ opens it beside the chat instead, or the other
// way round by Settings › Slack: Slack's own page on a tab of the chat, signed in once as in a browser, the sign-in kept
// (the shell calls itself what its engine is there, a Safari: Pane.swift). One Slack tab a chat: another thread opens in
// it, for the page is a heavy one.
//
// A permalink's own page is a door to the app, so the address is Slack's client's: `/client/<team>/<conversation>/thread/…`.
// The team's id is not in a permalink: until it is known the workspace's `/messages/` address is opened, which goes to
// the client once you are in, and the id is read off where it lands (prefs.slackTeams).
const SLACK_CLIENT = /^https:\/\/app\.slack\.com\/client\/([TE][A-Z0-9]{6,14})(?:[/?#]|$)/;

const slkSide = { alt: false, waits: new Map() }; // ⌥ held on the press under way; tab key → the link opened with no team's id

/** A page of Slack's. */
function slackSite(url) {
  try {
    return /(?:^|\.)slack\.com$/.test(new URL(url).hostname);
  } catch {
    return false; // no address: no site
  }
}

/** …which stays in the board while its links open there: its sign-in goes from host to host of its own. */
function slackKept(url) {
  return slackOn() && !slackByApp() && slackSite(url);
}

/** Settings › Slack's pick: a press opens Slack's app, and ⌥ the side. */
const slackByApp = () => state.config?.slack?.open !== 'side';

/** What a press on one of its links does, for its tooltip. */
const slackPress = () =>
  slackByApp()
    ? `Click: open it in Slack’s app${inApp ? ' · ⌥: beside the chat' : ' · ⌥: in the browser'}`
    : `Click: open it${inApp ? ' beside the chat' : ''} · ⌥: in Slack’s app`;

for (const type of ['click', 'keydown', 'mouseup']) {
  // a terminal's link opens at the release (guardLinks)
  addEventListener(
    type,
    event => {
      const held = /** @type {MouseEvent | KeyboardEvent} */ (event);

      slkSide.alt = held.altKey && !held.metaKey; // ⌥⌘ is a hotkey
      setTimeout(() => (slkSide.alt = false), 0);
    },
    true,
  );
}

/** What a press opens: a message's link, or a conversation's own, which has no thread. */
function slackTarget(url) {
  const place = SLACK_PLACE.exec(String(url || ''));

  return slackLink(url) || (place && { url, ws: place[1], channel: place[2], ts: '', thread: '' });
}

function slackSideUrl(link) {
  const team = prefs.slackTeams[link.ws];

  return team
    ? `https://app.slack.com/client/${team}/${link.channel}${link.thread ? `/thread/${link.channel}-${link.thread}` : ''}`
    : `https://${link.ws}.slack.com/messages/${link.channel}${link.ts ? `/p${link.ts.replace('.', '')}` : ''}`;
}

const slackAtThread = (url, link) =>
  SLACK_CLIENT.test(url) && url.includes(link.thread ? `/thread/${link.channel}-${link.thread}` : `/${link.channel}`);

function slackInApp(link) {
  return api('POST', '/api/slack/open', { url: link.url, team: prefs.slackTeams[link.ws] }).catch(error =>
    note($('#shead'), error.message, true),
  );
}

/** A permalink opened where Settings › Slack says, the other place with ⌥. */
function slackOpen(link, session, app = slackByApp() !== slkSide.alt) {
  slackSeen(link);
  if (app) return void slackInApp(link);

  if (!inApp || !session) {
    return void (inApp ? post({ type: 'external', url: link.url }) : window.open(link.url, '_blank', 'noopener'));
  }

  const url = slackSideUrl(link);
  const pages = state.paneGh.get(session.id) || [];
  const had = pages.find(key => slackSite(paneUrl(key)));
  const key = had || pageKey(session, url);

  if (prefs.slackTeams[link.ws]) slkSide.waits.delete(key);
  else slkSide.waits.set(key, link);
  if (!had) state.paneGh.set(session.id, [...pages, key]);
  if (session.id !== state.current) return;
  if (had) setTab(session, key);
  else openNewTab(session, key);
  syncTerm(session);
  if (!had) return;

  const go = () => slackAtThread(paneUrl(key), link) || post({ type: 'nav', what: 'go', key, url });

  go();

  // a tab from before a relaunch: its view, made now, starts at the address it was first opened with, and says so
  setTimeout(
    () =>
      (state.paneGh.get(session.id) || []).includes(key) &&
      pageUrl(key) !== url &&
      paneUrl(key) === pageUrl(key) &&
      go(),
    600,
  );
}

// ---- a link in the terminal of a chat's claude (2026-12-27) ----
// With the board's plugin in that claude (the server's slack/inchat.mjs), a press shows the thread in the chat itself, and
// ⌥ goes where a press does elsewhere. The chat says whether it shows it: no answer, and the link opens as ever.

/** The chat that would show a link's thread itself, or null. */
function slackHere(tm, url) {
  const session = state.sessions.get(tm.sessionId);

  return slackOn() && tm.kind === 'claude' && session?.terminal?.inChat && slackLink(url) ? session : null;
}

/** A press on a web link in a terminal: true when it is a thread's, and the chat was asked to show it. */
function slackInChat(tm, url) {
  const session = slackHere(tm, url);

  if (!session) return false;
  const link = slackLink(url);
  const open = () => slackOpen(link, session, slackByApp());

  used('open:slack');

  if (slkSide.alt) open();
  else {
    slackSeen(link);

    // no word of the board's: it starts again, and the page itself opens it
    api('POST', '/api/slack/show', { chat: session.id, url: link.url }).then(({ shown }) => shown || open(), open);
  }

  return true;
}

/** Open in Slack, pressed in a chat's terminal: opened by the page it was pressed in. */
function slackAsk({ chat, url }) {
  const link = slackTarget(url);

  if (link && chat === state.current && document.hasFocus()) slackOpen(link, state.sessions.get(chat), slackByApp());
}

/** Give to Claude, pressed on a message there: the sheet every other thing beside a chat goes by. */
function slackGive({ chat, title, text }) {
  if (chat !== state.current || !document.hasFocus()) return;
  giveToChat(chat, { title, text }).catch(error => note(`Not given to Claude: ${error.message}`));
}

/** Where a tab's page is now: the first time a workspace's client opens, its team's id is learnt, and the thread asked
 *  for opened by it. */
function slackAt(key, url) {
  const link = slkSide.waits.get(key);
  const team = link && SLACK_CLIENT.exec(url)?.[1];

  if (!team) return;
  slkSide.waits.delete(key);
  prefs.slackTeams = { ...prefs.slackTeams, [link.ws]: team };
  savePrefs();
  if (!slackAtThread(url, link)) post({ type: 'nav', what: 'go', key, url: slackSideUrl(link) });
}
