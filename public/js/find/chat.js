// ---- find in a chat (2026-12-21) ------------------------------------------------------------------------------------
// A chat is searched in its transcript, read from the end: the newest match first, ⏎ up to an older one. While Claude
// runs here the drawer is what its tab shows, and a full-screen terminal holds one screen of the conversation; so the
// tab turns to the transcript while the box is open (findsLog, placeLog), Claude working on underneath, and esc brings
// the drawer back as it was. A strip on top says so, and says a question Claude asks meanwhile.
const LOG_WHO = {
  you: '.msg.user, .tool.skcall:not([data-tu])',
  claude: '.msg.assistant',
  tools: '.tool, .toolgroup',
};

/** What covers the top of a pane's body, for a match to come up clear of it: the box, and the header over the chat. */
const findOver = () => {
  const host = find.box?.getBoundingClientRect();
  const pane = find.box?.parentElement?.getBoundingClientRect();

  return host && pane ? Math.max(0, host.bottom - pane.top) : 0;
};

function findStrip(session) {
  const el = find.box.querySelector('.fstrip');
  const under = findsLog(session) && termLive(session);
  const asks = under && asking(session);

  el.hidden = !under;
  el.classList.toggle('asks', !!asks);

  setHtml(
    el,
    !under
      ? ''
      : asks
        ? `<b>Claude is ${esc(askWhat(session))}</b> <button type="button" class="fback">Answer it</button>`
        : `The transcript, while you search. <b>${bucket(session) === 'working' ? 'Claude is still working.' : 'Claude is still here.'}</b> Esc goes back to it.`,
  );
}

findKind({
  id: 'log',
  hint: 'In this chat',
  newest: true,
  who: true,
  takes: key => key === 'chat',
  host: findPane,
  root: () => $('#log'),
  over: findOver,
  take: el => find.who === 'all' || !!el.closest(LOG_WHO[find.who]),
  slow: () => state.entries.length > 400,

  open() {
    syncTerm(openChat()); // the drawer steps aside
  },

  kept: findStrip,

  shut() {
    const session = openChat();

    if (session) syncTerm(session); // …and is back: the box is no longer on this chat (findsLog)
  },
});

// an agent's transcript, on its tab
findKind({
  id: 'agent',
  hint: 'In this agent’s transcript',
  newest: true,
  takes: isAgentTab,
  host: findPane,
  root: () => $('#agv .agvlog'),
  over: findOver,
});
