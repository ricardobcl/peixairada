// ---- A Slack message the chat's Claude drafted (2026-12-24) -----------------------------------------------------------
// Its call in the transcript is a box: to whom, in which thread, and the words, yours to edit and copy. The chat's
// properties and its ··· have the same box in a dialog, and so has a line under the drawer that is over the transcript.
// The draft is in Slack: *Open the thread* goes there, an edit of yours copied to paste over it. *Send…* is two presses, and goes
// through Claude's connector (the server's slack/send.mjs): as you, with the mark Slack puts under what an app sends.
// Nothing else sends it. An edit is kept for this tab (sessionStorage): what was sent stays in its box.
const SLACK_EDITS = 'peixairada-slack-edits';

// a draft → your words over it; its own words; the one whose Send was pressed once; whether the log was drawn with
// boxes; a draft → what became of your press, when it was not sent; those whose line was put away, before the server says so
const slkd = { edits: new Map(), words: new Map(), sure: null, on: null, no: new Map(), away: new Set() };

try {
  slkd.edits = new Map(JSON.parse(sessionStorage.getItem(SLACK_EDITS) || '[]'));
} catch (error) {
  console.error('slack edits', error); // not ours, or no storage here: no edit is remembered
}

const draftOf = (session, id) => (session?.slackDrafts || []).find(draft => draft.id === id) || null;
const draftText = id => slkd.edits.get(id) ?? slkd.words.get(id) ?? '';

const draftTo = draft =>
  draft.kind === 'dm' || draft.kind === 'group'
    ? slackPlace(draft).replace(/^./, first => first.toLowerCase())
    : slackPlace(draft);

/** What goes with its words, `with 2 files`: the connector's send takes none along, so it is sent from Slack (2026-12-31). */
const draftFiles = ({ files }) => (files ? `with ${files === 1 ? 'a file' : `${files} files`}` : '');

function draftEdit(id, text) {
  if (text === slkd.words.get(id)) slkd.edits.delete(id);
  else slkd.edits.set(id, text);

  try {
    sessionStorage.setItem(SLACK_EDITS, JSON.stringify([...slkd.edits].slice(-20)));
  } catch (error) {
    console.error('slack edits', error); // full, or none here: the edit is this page's alone
  }
}

const draftHtml = id =>
  `<div class="slkd" data-draft="${esc(id)}"><div class="slkdh"></div><textarea class="slkdt" rows="1" aria-label="The message" spellcheck="true"></textarea><div class="slkdf" aria-live="polite"></div></div>`;

const draftHead = (draft, folded) =>
  `${ICON.thread}<span class="slkt"><b>${draft.sent ? 'Sent' : 'Draft'} to ${esc(draftTo(draft))}</b>${draft.files ? `<small>${draftFiles(draft)}</small>` : ''}${draft.inThread ? `<small>in the thread${draft.title ? ` “${esc(draft.title)}”` : ''}</small>` : ''}</span>${draft.old ? `<button type="button" class="slkfold" data-do="fold" aria-expanded="${!folded}">${folded ? 'An earlier draft' : 'Fold'}</button>` : ''}`;

/** What a draft's foot says and offers. */
function draftFoot(draft) {
  const edited = slkd.edits.has(draft.id);
  const button = (act, label, cls = '') => `<button type="button" class="btn${cls}" data-do="${act}">${label}</button>`;
  const open = draft.url ? button('open', draft.inThread ? 'Open the thread' : 'Open in Slack') : '';

  if (draft.sent) {
    const { at, link, by, edited: changed } = draft.sent;
    const other = changed && !edited ? ' with your changes, which are not kept here' : ''; // an older tab's edit

    return `<span class="slksay">Sent ${esc(slackTime(at))}${other}${by === 'claude' ? ' by its Claude' : draft.lost || draft.own ? '' : '. The draft is still in Slack’s Drafts'}</span>${link ? `<button type="button" class="btn" data-do="sent">Open it</button>` : ''}`;
  }

  if (draft.sending) return '<span class="slksay">On its way: it takes about 10 seconds…</span>';

  const { error: no, maybe = draft.maybe } = slkd.no.get(draft.id) || draft;
  const wrong = no ? `<span class="slksay slkno">${esc(no)}</span>` : '';

  if (slkd.sure === draft.id && !draft.files) {
    return `${wrong}<span class="slksay">It goes to ${esc(draftTo(draft))} as you, and Slack marks it “Sent using @Claude”.</span>${button('send', maybe ? 'Send it again' : 'Send it now', ' go')}${button('unsure', 'Not yet')}`;
  }

  return `${wrong}${draft.files ? '' : button('sure', 'Send…')}${button('copy', 'Copy')}${open}${edited ? button('undo', 'Put Claude’s back') : ''}${draft.lost ? '<span class="slksay">Slack did not take the draft: these words are here alone</span>' : draft.files ? '<span class="slksay">Send it from Slack: its files go from there alone</span>' : edited && !draft.own ? '<span class="slksay">Edited here, not in Slack</span>' : ''}`;
}

/** A draft's box drawn as it stands, over the same nodes: its words are left alone while you are in them. */
function draftDraw(box, session) {
  const draft = draftOf(session, box.dataset.draft);

  box.hidden = !draft;
  if (!draft) return;
  const area = /** @type {HTMLTextAreaElement} */ (box.querySelector('.slkdt'));
  const folded = !!draft.old && !box.classList.contains('on');
  const text = draftText(draft.id);

  box.classList.toggle('old', folded);
  setHtml(box.querySelector('.slkdh'), draftHead(draft, folded));
  setHtml(box.querySelector('.slkdf'), draftFoot(draft));
  area.readOnly = !!(draft.sent || draft.sending);
  if (area.value !== text) area.value = text;

  area.rows = Math.min(
    14,
    text.split('\n').reduce((rows, line) => rows + 1 + Math.floor(line.length / 80), 0),
  ); // where CSS cannot size it (field-sizing)
}

/** Every draft's box on the page, drawn as it stands; the log again once the switch gives its drafts boxes, or takes
 *  them. */
function draftsDraw() {
  if (slkd.on !== slackOn()) {
    slkd.on = slackOn();

    if (logView.arr && logView.arr === state.entries && state.entries.some(entry => entry.draft)) {
      logView.arr = null;
      renderLog();
    }
  }

  const open = /** @type {HTMLDialogElement} */ ($('#slkdlg'));

  lastDialog();
  slackCardsDraw();
  draftLine(state.sessions.get(state.current));

  for (const box of $('#log').querySelectorAll('.slkd')) draftDraw(box, state.sessions.get(state.current));

  if (open.open) {
    for (const box of open.querySelectorAll('.slkd')) draftDraw(box, state.sessions.get(open.dataset.chat));
  }
}

/** A drafting call's line in the transcript: its box, its state drawn once it is in the page. */
function draftNode(entry) {
  slkd.words.set(entry.toolUseId, entry.draft.text);
  requestAnimationFrame(draftsDraw);
  return html2el(draftHtml(entry.toolUseId));
}

/** A box in the dialog, for a chat. */
function draftDialog(session, box) {
  const dlg = /** @type {HTMLDialogElement} */ ($('#slkdlg'));

  dlg.dataset.chat = session.id;
  dlg.querySelector('.slkdbox').replaceChildren(box);

  if (!dlg.open) {
    dlg.showModal();
    repostPane();
  }

  draftsDraw();
}

/** A draft's own words read, for a box or a press outside the transcript. */
async function draftRead(session, id) {
  if (slkd.words.has(id)) return;

  const { text } = await api(
    'GET',
    `/api/slack/draft?chat=${encodeURIComponent(session.id)}&draft=${encodeURIComponent(id)}`,
  );

  slkd.words.set(id, text);
}

/** A draft's box there, from the properties, a menu or its line; `sure`, as if its Send… was pressed: the whole of it is
 *  in sight for the second press. */
async function draftOpen(session, id, sure = false) {
  try {
    await draftRead(session, id);
  } catch (error) {
    return note($('#shead'), `The draft was not read: ${error.message}`, true);
  }

  const box = html2el(draftHtml(id));

  box.classList.add('on');
  if (sure) slkd.sure = id;
  draftDialog(session, box);
}

/** Why a send did not go, or may have: no answer from the board, its server starting again say, and its claude goes on
 *  without it. */
const sendWrong = error => ({
  error: error.status
    ? error.message
    : 'It may have gone: the board did not answer. Look in Slack before you send it again',
  ...(chatMaybe(error) && { maybe: true }),
});

async function draftSend(session, id) {
  slkd.sure = null;
  slkd.no.delete(id);

  try {
    await api('POST', '/api/slack/send', { chat: session.id, draft: id, text: draftText(id) });
  } catch (error) {
    slkd.no.set(id, sendWrong(error));
  }

  draftsDraw();
}

/** A press in a draft's box. */
function draftPress(event) {
  const button = event.target.closest('.slkd [data-do]');

  if (!button) return;
  const box = button.closest('.slkd');
  const id = box.dataset.draft;
  const session = state.sessions.get(box.closest('dialog')?.dataset.chat || state.current);
  const draft = draftOf(session, id);

  if (!draft) return;

  const does = {
    fold: () => box.classList.toggle('on'),
    sure: () => (slkd.sure = id),
    unsure: () => (slkd.sure = null),
    undo: () => draftEdit(id, slkd.words.get(id)),
    send: () => void draftSend(session, id),
    copy: () => copyText(draftText(id)).then(ok => note(box, ok ? 'Copied' : 'Could not copy it', !ok)),
    sent: () => openExternal(draft.sent.link, { s: session }),
    open: async () => {
      if (slkd.edits.has(id)) {
        const ok = await copyText(draftText(id));

        note(
          $('#shead'),
          ok ? 'Your words are copied: paste them over the draft' : 'Your words could not be copied',
          !ok,
        );
      }

      /** @type {HTMLDialogElement | null} */ (box.closest('dialog'))?.close();
      openExternal(draft.url, { s: session });
    },
  };

  does[button.dataset.do]();
  draftsDraw();
}

for (const at of [$('#log'), $('#slkdlg')]) {
  at.addEventListener('click', draftPress);

  at.addEventListener('input', event => {
    const area = /** @type {HTMLTextAreaElement} */ (/** @type {Element} */ (event.target).closest('.slkdt'));

    if (!area) return;
    const { draft: id } = /** @type {HTMLElement} */ (area.closest('.slkd')).dataset;

    slkd.sure = null; // other words than those you said yes to
    slkd.no.delete(id);
    draftEdit(id, area.value);
    draftsDraw();
  });
}

$('#slkdlg').addEventListener('click', event => {
  const dlg = /** @type {HTMLDialogElement} */ (event.currentTarget);

  if (event.target === dlg || /** @type {Element} */ (event.target).closest('#slkdClose')) dlg.close();
});

$('#slkdlg').addEventListener('close', () => {
  slkd.sure = null;
  repostPane();
});

/** The draft a chat's menus open: the last not sent. */
const draftWaiting = session => (session.slackDrafts || []).filter(draft => !draft.sent && !draft.old).at(-1) || null;

/** Its drafts in the properties, under its threads. */
const draftProps = session =>
  (session.slackDrafts || [])
    .filter(draft => !draft.old)
    .map(
      draft =>
        `<button type="button" class="gpitem" data-draft="${esc(draft.id)}" title="Its words, to edit, copy or send"><i class="gpslk">${ICON.draft}</i><span>${esc(draft.words)}<small>${draft.sent ? `sent to ${esc(draftTo(draft))}${draft.sent.edited ? ', edited' : ''}` : draft.sending ? 'on its way' : draft.maybe ? 'may have gone' : draft.error ? 'not sent' : `a draft to ${esc(draftTo(draft))}${draft.files ? `, ${draftFiles(draft)}` : ''}`}</small></span></button>`,
    )
    .join('');

// ---- the draft of a chat that runs in a drawer ----
// The drawer is over the transcript, and the draft's box with it: the last draft has a line under the drawer, its box a
// press away. Only the last, and for a day: one you sent from Slack itself is still a draft to the board.
const DRAFT_LINE_MS = 86_400_000;

/** The draft the line has, or null: none where its claude draws the draft in the chat itself (the server's
 *  slack/inchat.mjs). */
function draftLined(session) {
  if (!session?.terminal || session.terminal.inChat || !slackOn()) return null;
  const draft = (session.slackDrafts || []).filter(known => !known.own).at(-1);

  return draft &&
    !draft.sent &&
    !draft.away &&
    !slkd.away.has(draft.id) &&
    Date.now() - Date.parse(draft.at) < DRAFT_LINE_MS
    ? draft
    : null;
}

function draftLine(session) {
  const line = $('#slkline');
  const draft = draftLined(session);

  line.hidden = !draft;
  if (!draft) return;
  line.dataset.draft = draft.id;
  const { error: no } = slkd.no.get(draft.id) || draft;
  const words = slkd.edits.has(draft.id) ? slkd.edits.get(draft.id).replace(/\s+/g, ' ').trim() : draft.words;

  const button = (act, label, tip) =>
    `<button type="button" class="btn" data-line="${act}" title="${esc(tip)}">${label}</button>`;

  setHtml(
    line,
    `${ICON.thread}<button type="button" class="t" data-line="open" title="The whole of it, to edit, copy or send"><b>Draft to ${esc(draftTo(draft))}${draft.files ? `, ${draftFiles(draft)}` : ''}</b> <span${no ? ' class="no"' : ''}>${esc(draft.sending ? 'On its way: it takes about 10 seconds…' : no || words)}</span></button>${
      draft.sending
        ? ''
        : `${draft.files ? '' : button('send', 'Send…', 'Shows the whole of it, and asks once more')}${draft.files && draft.url ? button('slack', 'Open in Slack', 'Its files are sent from there alone') : ''}${button('copy', 'Copy', 'Its words, to paste in Slack')}<button type="button" class="lx" data-line="away" title="Put this line away · the draft stays in ··· and in Slack" aria-label="Put this line away">${ICON.close}</button>`
    }`,
  );

  draftRead(session, draft.id).catch(error => console.error('slack draft', error)); // ready for Copy, whose press says a failure
}

// a press on the line leaves the keys where they were: with the claude over it
$('#slkline').addEventListener('mousedown', event => event.preventDefault());

$('#slkline').addEventListener('click', async event => {
  const button = event.target.closest('[data-line]');
  const session = state.sessions.get(state.current);
  const { draft: id } = $('#slkline').dataset;

  if (!button || !draftOf(session, id)) return;

  const does = {
    open: () => draftOpen(session, id),
    send: () => draftOpen(session, id, true),
    slack: () => openExternal(draftOf(session, id).url, { s: session }),
    copy: async () => {
      await draftRead(session, id);
      const ok = await copyText(draftText(id));

      note(button, ok ? 'Copied' : 'Could not copy it', !ok);
    },
    away: async () => {
      slkd.away.add(id);
      draftLine(session);

      try {
        await api('POST', '/api/slack/away', { chat: session.id, draft: id });
      } catch (error) {
        slkd.away.delete(id);
        draftsDraw();
        throw error;
      }
    },
  };

  try {
    await does[button.dataset.line]();
  } catch (error) {
    note($('#shead'), error.message, true);
  }
});

// ---- a reply asked of the chat's Claude ----
/** Its Claude asked to draft your reply in the thread the chat came from: typed into its box, unsent, for what to say is
 *  yours to finish. A chat that runs nowhere is resumed here first; where it cannot be typed, the words are copied. */
async function slackReply(session, thread) {
  const words = [
    `Draft my reply in the Slack thread this chat came from: ${thread.url}`,
    'Read the thread first, and write it by my own instructions for Slack messages if I have any. Leave it as a draft in Slack: do not send it.',
    'What to say: ',
  ].join('\n');

  if (state.current !== session.id) openSession(session.id);

  const why = await extResumeChat(session.id)
    .then(() => drawerType(state.sessions.get(session.id), words, false))
    .catch(error => error.message.replace(/^resumeChat: /, ''));

  if (!why) return note($('#shead'), 'Typed into its Claude, unsent: say what to reply, then ⏎');
  const ok = await copyText(words);

  note($('#shead'), `Not typed: ${why}${ok ? '. The words are copied, to paste there' : ''}`, true);
}

slot('chat:rows', (session, where) => {
  if (where === 'head') return []; // slackMenuRows has them there
  const thread = session.slack?.find(known => known.from);
  const draft = draftWaiting(session);

  return [
    ...(draft
      ? [
          {
            t: 'Its Slack draft…',
            sub: `to ${draftTo(draft)}: ${draft.words}`,
            ic: ICON.draft,
            fn: () => draftOpen(session, draft.id),
          },
        ]
      : []),
    ...(thread
      ? [
          {
            t: 'Reply in its thread…',
            sub: 'asks its Claude for a draft: typed, unsent',
            ic: ICON.draft,
            fn: () => slackReply(session, thread),
          },
        ]
      : []),
  ];
});
