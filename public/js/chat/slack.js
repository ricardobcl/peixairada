// ---- Slack in the chat (2026-12-24) ------------------------------------------------------------------------------------
// Under a message of yours with a Slack link, a row: the thread's first words, who wrote them and where, how many
// answered, and when Claude read it. A press unfolds the thread in place. All of it is what the chat's Claude read
// (the server's slack/threads.mjs, the summary's `slack`); a thread it has not read has no row, and the link is a link.
// What people wrote is drawn by slackHtml alone: text, a few of Slack's marks, links to the web — no picture, no tag of
// theirs. Off (Settings › Slack), none of it is there.
const SLACK_LINK =
  /^https:\/\/([\w-]+(?:\.enterprise)?)\.slack\.com\/archives\/([A-Z0-9]{8,14})\/p(\d{10})(\d{6})(?:[?#][^\s]*)?$/;

const SLACK_PLACE = /^https:\/\/([\w-]+(?:\.enterprise)?)\.slack\.com\/archives\/([A-Z0-9]{8,14})$/;

const SLACK_ROWS = 4; // under one message
const slk = { open: new Set(), got: new Map(), sig: '' }; // the threads unfolded, and their messages as last asked for

const slackOn = () => !!state.config?.slack;

/** A Slack permalink's parts, `key` its thread's as the server keys it, or null for any other address. */
function slackLink(url) {
  const match = SLACK_LINK.exec(String(url || ''));

  if (!match) return null;
  const ts = `${match[3]}.${match[4]}`;
  const thread = /[?&]thread_ts=(\d{10}\.\d{6})/.exec(match[0])?.[1] || ts;

  return { url: match[0], ws: match[1], channel: match[2], ts, thread, key: `${match[2]}:${thread}` };
}

// ---- a chat found by its thread's link, pasted in ⌥⌘K's box or the launcher's ----

/** The thread a finder's box asks for: its permalink, alone in the box. */
const slackAsked = typed => (slackOn() && !/\s/.test(typed.trim()) ? slackLink(typed.trim()) : null);

/** The chats known to have it: those that came from it first, then those you named it in, the last word first. */
function slackChats(link) {
  const from = session => Number(!!session.slack.find(thread => thread.key === link.key).from);

  return [...state.sessions.values()]
    .filter(session => (session.slack || []).some(thread => thread.key === link.key))
    .sort((left, right) => from(right) - from(left) || byWord(left, right));
}

/** …and what each has to do with it, on its row. */
function slackWhy(session, link) {
  const thread = (session.slack || []).find(known => known.key === link.key);

  return thread ? `<span class="cur ids">${thread.from ? 'came from it' : 'you named it'}</span>` : '';
}

/** Where a conversation is, in words: its channel's name when the board knows it. */
const slackPlace = where =>
  where.kind === 'dm'
    ? 'a direct message'
    : where.kind === 'group'
      ? 'a group message'
      : where.name
        ? `#${where.name}`
        : 'Slack';

const slackAnswers = count => (count ? `${count} answer${count === 1 ? '' : 's'}` : 'no answer yet');

/** What the board's watch counted in the thread since its Claude, or you, last saw it (the server's slack/watch.mjs):
 *  "2 new replies", or nothing. */
const slackFresh = thread => (thread.fresh ? `${thread.fresh} new repl${thread.fresh === 1 ? 'y' : 'ies'}` : '');

/** You are opening it: its new replies are seen, on every chat that came from it. */
function slackSeen(link) {
  const fresh = [...state.sessions.values()].some(session =>
    session.slack?.some(thread => thread.key === link.key && thread.fresh),
  );

  if (!fresh) return;

  api('POST', '/api/slack/seen', { key: link.key }).catch(error =>
    note($('#shead'), `Its replies stay new: ${error.message}`, true),
  );
}

/** 10:31, or the day too when it is not today's. */
function slackTime(at) {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  return date.toDateString() === new Date().toDateString() ? time : `${dayOf(at)}, ${time}`;
}

const SLACK_EMOJI = {
  '+1': '👍',
  thumbsup: '👍',
  '-1': '👎',
  pray: '🙏',
  tada: '🎉',
  eyes: '👀',
  rocket: '🚀',
  fire: '🔥',
  heart: '❤️',
  joy: '😂',
  smile: '😄',
  slightly_smiling_face: '🙂',
  simple_smile: '🙂',
  sweat_smile: '😅',
  sob: '😭',
  thinking_face: '🤔',
  wave: '👋',
  clap: '👏',
  raised_hands: '🙌',
  ok_hand: '👌',
  muscle: '💪',
  white_check_mark: '✅',
  heavy_check_mark: '✔️',
  x: '❌',
  warning: '⚠️',
  rotating_light: '🚨',
  bug: '🐛',
  hourglass: '⏳',
  coffee: '☕',
  bulb: '💡',
};

const slackEmoji = name => chatUi.emo?.get(name) || SLACK_EMOJI[name] || `:${name}:`;

/** A message's words, drawn: Slack's own marks — bold, italic, struck, code, a link's label, a name — and nothing else of
 *  what was written. What is done is put by under a number (two private characters no message keeps) and comes back last,
 *  so no mark is read inside a link or a piece of code. */
function slackHtml(text) {
  const kept = [];
  const keep = html => `\uE000${kept.push(html) - 1}\uE001`;
  const plainText = value => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const link = (href, label) => keep(`<a href="${esc(href)}" title="${esc(href)}">${esc(label)}</a>`);

  const said = String(text || '')
    .replace(/[\uE000\uE001]/g, '')
    .replace(/```\n?([\s\S]*?)\n?```\n?/g, (_, code) => keep(`<span class="slkcode">${esc(plainText(code))}</span>`))
    .replace(/`([^`\n]+)`/g, (_, code) => keep(`<code>${esc(plainText(code))}</code>`))
    .replace(/<((?:https?:\/\/|mailto:)[^<>|\s]+)(?:\|([^<>]*))?>/g, (_, href, label) =>
      link(plainText(href), plainText(label || href)),
    )
    .replace(/<[@#][A-Z0-9]+\|([^<>]*)>/g, (_, name) => keep(`<b class="slkat">${esc(plainText(name))}</b>`))
    .replace(/<@[A-Z0-9]+>/g, () => keep('<b class="slkat">somebody</b>'))
    .replace(/<!(here|channel|everyone)(?:\|[^<>]*)?>/g, (_, name) => keep(`<b class="slkat">@${name}</b>`))
    .replace(/<!subteam\^[A-Z0-9]+(?:\|([^<>]*))?>/g, (_, name) =>
      keep(`<b class="slkat">${esc(plainText(name || 'a group'))}</b>`),
    )
    .replace(/https?:\/\/[^\s<>\uE000\uE001]*[^\s<>\uE000\uE001.,;:!?)'"]/g, href =>
      link(plainText(href), plainText(href)),
    );

  const mark = (tag, char) => html =>
    html.replace(
      new RegExp(`(^|[\\s(])\\${char}(?=\\S)([^\\n]*?\\S)\\${char}(?=[\\s).,;:!?]|$)`, 'gm'),
      `$1<${tag}>$2</${tag}>`,
    );

  let html = [mark('b', '*'), mark('i', '_'), mark('s', '~')]
    .reduce((so, put) => put(so), esc(plainText(said)))
    .replace(/:([a-z0-9_+-]+):/g, (_, name) => slackEmoji(name));

  // a name inside a link's label was put by first: out in as many passes as they are deep
  for (let pass = 0; pass < 3 && html.includes('\uE000'); pass++) {
    html = html.replace(/\uE000(\d+)\uE001/g, (_, index) => kept[index] ?? '');
  }

  return html;
}

// ---- the thread as one of the chat's things ------------------------------------------------------------------------------
// On the card, by its first words, in the row a PR's move and the plugins' words share (plugin/card.js), or its glyph in
// the top row at the sizes that have no such row; in the header a mark after the tickets' and a row in its list; in the
// properties a section. A press opens it.

/** A thread in a few words: its first ones, or where it is while its Claude has not read it. */
const slackWords = thread =>
  thread.title || (slackPlace(thread) === 'Slack' ? 'a Slack thread' : `a thread in ${slackPlace(thread)}`);

const slackTip = (thread, press = slackPress()) =>
  `${thread.from ? 'The Slack thread this chat came from' : 'A Slack thread this chat names'}\n${slackWords(thread)}\n${thread.at ? `${thread.who ? `${thread.who} in ` : ''}${slackPlace(thread)} · ${slackAnswers(thread.count)}, as Claude read it` : 'Not read by Claude in this chat'}${thread.fresh ? `\n${slackFresh(thread)} since` : ''}\n${press}`;

/** …beside its glyph, where there is no room for more. */
const slackNew = thread => (thread.fresh ? `<span class="slkn">${thread.fresh} new</span>` : '');

/** The card's: the thread the chat came from, else the last you named; none for a chat put away. */
const slackOnCard = session => (session.done || asleep(session) ? null : session.slack?.[0] || null);

/** …its words, as the row they share with the plugins' takes them. */
function slackWord(session) {
  const thread = slackOnCard(session);

  return (
    thread && {
      name: 'Slack',
      text: [slackFresh(thread), slackWords(thread)].filter(Boolean).join(' · '),
      tip: slackTip(thread),
      href: thread.url,
      key: 'thread',
      wrong: false,
      icon: ICON.thread,
    }
  );
}

cardSlot('mark', session => {
  const thread = slackOnCard(session);

  return thread
    ? `<button type="button" class="chip xmark slkmk" data-href="${esc(thread.url)}" title="${esc(slackTip(thread))}">${ICON.thread}${slackNew(thread)}<span class="vh">Slack thread: ${esc(slackWords(thread))}</span></button>`
    : '';
});

// the chat's menus: the thread it came from, else the last it names. The header's ··· has it among what it opens, not
// under the plugins' name
const slackRowSaid = thread => (thread.from ? 'The Slack thread it came from' : 'Its Slack thread');

/** …the thread, the draft that waits, and a reply asked for (chat/slack-draft.js). */
function slackMenuRows(session) {
  const row = (id, icon, label, tip) =>
    `<button class="hmi" id="${id}" title="${esc(tip)}">${icon}<span class="lbl">${label}</span><span class="k"></span></button>`;

  const thread = session.slack?.[0];
  const draft = draftWaiting(session);

  return [
    thread ? row('slackBtn', ICON.thread, slackRowSaid(thread), slackTip(thread)) : '',
    lastShown(session)?.state === 'offer'
      ? row(
          'slackLastBtn',
          ICON.draft,
          'Tell its thread it’s merged…',
          'A line for the thread, written when you ask for it',
        )
      : '',
    draft ? row('slackDraftBtn', ICON.draft, 'Its Slack draft…', `To ${draftTo(draft)}: ${draft.words}`) : '',
    thread?.from
      ? row(
          'slackReplyBtn',
          ICON.draft,
          'Reply in its thread…',
          'Its Claude asked for a draft: the words typed into its box, unsent',
        )
      : '',
  ];
}

/** Their presses. */
function slackMenuBind(session, menu) {
  const does = {
    slackBtn: () => openExternal(session.slack[0].url, { s: session }),
    slackDraftBtn: () => draftOpen(session, draftWaiting(session).id),
    slackLastBtn: () => lastOpen(session),
    slackReplyBtn: () => slackReply(session, session.slack[0]),
  };

  for (const [id, act] of Object.entries(does)) {
    const button = document.getElementById(id);

    if (button) {
      button.onclick = () => {
        menu.close();
        act();
      };
    }
  }
}

slot('chat:rows', (session, where) => {
  const thread = where === 'head' ? null : session.slack?.[0];

  return thread
    ? [
        {
          t: slackRowSaid(thread),
          sub: slackWords(thread),
          ic: ICON.thread,
          fn: () => openExternal(thread.url, { s: session }),
        },
      ]
    : [];
});

/** The header's one mark, after the tickets' dots: the thread the chat came from, else the last it names; the rest are
 *  in the list under it. */
function slackDot(session) {
  const thread = session.slack?.[0];

  return thread
    ? `<button type="button" class="slkmk" title="${esc(slackTip(thread, slackShowPress(session)))}">${ICON.thread}${slackNew(thread)}<span class="vh">Slack thread: ${esc(slackWords(thread))}</span></button>`
    : '';
}

/** Its row in the header's list, after the tickets'. */
const slackLine = thread =>
  `<a class="prrow slkln" href="${esc(thread.url)}" target="_blank" rel="noopener" title="${esc(slackTip(thread))}"><span class="st">${ICON.thread}</span><span class="num">${esc(slackPlace(thread))}</span><span class="t">${esc(slackWords(thread))}</span>${COPY_LINK}<span class="who">${esc(slackFresh(thread) || (thread.at ? slackAnswers(thread.count) : ''))}</span></a>`;

/** Its section in the properties. */
function slackProps(session) {
  const threads = session.slack || [];

  const drafts = draftProps(session);

  return threads.length || drafts
    ? `${gpHead('Slack', threads.length)}<div class="gplist">${drafts}${threads
        .map(
          thread =>
            `<button type="button" class="gpitem" data-open="${esc(thread.url)}" title="${esc(slackTip(thread))}"><i class="gpslk">${ICON.thread}</i><span>${esc(slackWords(thread))}<small>${esc([...(thread.at ? [thread.who, slackPlace(thread), slackAnswers(thread.count)] : ['not read by Claude here']), slackFresh(thread)].filter(Boolean).join(' · '))}</small></span></button>`,
        )
        .join('')}</div>`
    : '';
}

/** The thread as Claude read it, message by message. */
const slackMessages = thread =>
  thread.messages
    .map(
      message =>
        `<div class="slkm"><div class="slkw"><b>${esc(message.who || (message.bot ? 'an app' : 'somebody'))}</b>${message.at ? `<span>${esc(slackTime(message.at))}</span>` : ''}</div><div class="slkx">${slackHtml(message.text) || `<i>${message.files ? 'a file' : 'no words'}</i>`}</div></div>`,
    )
    .join('');

const slackRowHtml = (thread, open) =>
  `<button type="button" class="slkrow" aria-expanded="${open}" title="${open ? 'Fold the thread' : 'Unfold the thread, as Claude read it'}">${ICON.thread}<span class="slkt"><b>${esc(thread.title || 'A thread with no words')}</b><small>${esc(`${thread.who ? `${thread.who} in ` : ''}${slackPlace(thread)} · ${slackAnswers(thread.count)} · as read at ${slackTime(thread.at)}${thread.fresh ? ` · ${slackFresh(thread)} since` : ''}`)}</small></span><span class="chev" aria-hidden="true">›</span></button>`;

/** A row's thread unfolded, or folded: its messages asked for once for each reading of it. */
function slackFill(box, session, thread, open = slk.open.has(`${session.id} ${thread.key}`)) {
  const id = `${session.id} ${thread.key}`;
  const list = box.querySelector('.slkmsgs');

  box.classList.toggle('on', open);
  setHtml(box.querySelector('.slkhd'), slackRowHtml(thread, open));
  list.hidden = !open;
  if (!open) return;

  const got = slk.got.get(id);

  if (got?.at === thread.at) return void setHtml(list, got.html);
  if (!got) setHtml(list, '<div class="slkm slkwait">Reading what Claude read…</div>');

  api('GET', `/api/slack/thread?chat=${encodeURIComponent(session.id)}&key=${encodeURIComponent(thread.key)}`).then(
    answer => {
      slk.got.set(id, { at: answer.thread.at, html: slackMessages(answer.thread) });
      if (box.isConnected && !list.hidden) setHtml(list, slk.got.get(id).html);
    },
    error => {
      if (box.isConnected) setHtml(list, `<div class="slkm slkwait">Not shown: ${esc(error.message)}</div>`);
    },
  );
}

/** The Slack links under `root` as the board says them: a link whose words are its address names where the thread is,
 *  and a message of yours has the threads it links under it. Drawn again over the same nodes as more is known. */
function slackRows(root, session) {
  const threads = new Map((session?.slack || []).map(thread => [thread.key, thread]));
  const under = new Map(); // a message of yours → its threads

  for (const anchor of root.querySelectorAll('.msg .text a[href*=".slack.com/archives/"]')) {
    const link = slackLink(anchor.getAttribute('href'));

    if (!link) continue;
    const thread = threads.get(link.key);

    if (anchor.textContent === link.url || anchor.dataset.slack) {
      const named = thread && slackOn() ? `the thread in ${slackPlace(thread)}` : link.url;

      if (anchor.textContent !== named) anchor.textContent = named;
      anchor.dataset.slack = '1';
      anchor.title = slackOn() ? `${link.url}\n${slackPress()}` : link.url;
    }

    const message = anchor.closest('.msg.user');

    if (!message) continue;
    if (!under.has(message)) under.set(message, new Set());
    if (thread?.at) under.get(message).add(thread);
  }

  for (const [message, said] of under) {
    const wanted = [...said].slice(0, SLACK_ROWS);

    for (const box of message.querySelectorAll(':scope > .slk')) {
      if (!wanted.some(thread => thread.key === box.dataset.slk)) box.remove();
    }

    for (const thread of wanted) {
      let box = [...message.querySelectorAll(':scope > .slk')].find(known => known.dataset.slk === thread.key);

      if (!box) {
        box = html2el(
          `<div class="slk" data-slk="${esc(thread.key)}"><div class="slkhd"></div><div class="slkmsgs" hidden></div></div>`,
        );

        message.append(box);
      }

      slackFill(box, session, thread);
    }
  }
}

/** Over the whole transcript again once what is known of the chat's threads changes: a link is drawn before its thread
 *  is read. */
function slackRowsSoon(session) {
  const sig = JSON.stringify([session.id, slackOn(), session.slack || []]);

  draftsDraw();
  slackShown();
  if (sig === slk.sig) return;
  slk.sig = sig;
  slackRows($('#log'), session);
}

$('#log').addEventListener('click', event => {
  const row = event.target.closest('.slkrow');
  const session = row && state.sessions.get(state.current);
  const box = row?.closest('.slk');
  const thread = session?.slack?.find(known => known.key === box.dataset.slk);

  if (!thread) return;
  const id = `${session.id} ${thread.key}`;

  if (!slk.open.delete(id)) slk.open.add(id);
  slackFill(box, session, thread);
  if (!event.detail) box.querySelector('.slkrow').focus(); // pressed by a key: the button is a new one
});
