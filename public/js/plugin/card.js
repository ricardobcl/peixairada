// ---- what plugins say on a card (2026-12-22; a line a plugin before) ------------------------------------------------
// `under(chat)` → its words, or {text, tip, href, key, wrong}. Every plugin's share one line, in the row same height keeps for a
// PR's move (card-rows.css, .moveslot), so a card is as tall with them as without: the move first and one of them beside
// it, else two, and the rest counted, their words in its tooltip. What is `wrong` (API 10) comes first, in the board's
// violet: red is a chat asking, amber what needs you. A chat you put away, done or snoozed, says none.
// Which row they get at each card size is CSS alone (plugins.css, .xline). Part of the card's markup: what they say
// moves only when they do. Each names its plugin, and its `key` (a tab kind's kind of name), for the plugin's CSS;
// `href` is a web page or a scheme it claims (API 4), opened on a press.
const LINE_MOST = 2;

/** A hook's answers for a chat, by plugin: none for one put away, nor of a plugin you keep off cards. */
const extOnCard = (hook, session) =>
  session.done || asleep(session) ? [] : extEach(hook, session).filter(([name]) => !prefs.cardsOff.includes(name));

/** What a plugin gave for its part of a card, in plain fields. */
const extPart = (name, { tip, href, key }) => ({
  name,
  tip: tip ? extText(tip, 400) : `the ${name} plugin’s`,
  href: typeof href === 'string' ? extHref(name, href) : null,
  key: EXT_KIND.test(String(key)) ? key : null,
});

/** What each plugin says of a chat: what is wrong, then the Slack thread it came from (the board's own word here,
 *  chat/slack.js), then the rest, in the plugins' order. */
const extWords = session =>
  [slackWord(session)]
    .filter(Boolean)
    .concat(extPlugged(session))
    .sort((left, right) => Number(right.wrong) - Number(left.wrong));

const extPlugged = session =>
  extOnCard('under', session)
    .map(([name, given]) => {
      const said = typeof given === 'object' ? given : { text: given };

      return { ...extPart(name, said), text: extText(said.text, 120), wrong: said.wrong === true, icon: '' };
    })
    .filter(word => word.text);

/** What names a plugin's own part of a card: its attributes, a link's among them. */
const extNamed = ({ name, tip, href, key }) =>
  `data-plugin="${esc(name)}"${key ? ` data-key="${esc(key)}"` : ''} title="${esc(tip)}"${href ? ` data-href="${esc(href)}"` : ''}`;

/** One plugin's words: a button when they open something. `more`: a class of its own. */
const extWord = (word, more = '') => {
  const said = `${word.wrong ? '<span class="vh">wrong: </span>' : ''}${word.icon || ''}${esc(word.text)}`;
  const named = `${word.wrong ? ' xwrong' : ''}${more}" ${extNamed(word)}`;

  return word.href
    ? `<button type="button" class="xund xlink${named}>${said}</button>`
    : `<span class="xund${named}>${said}</span>`;
};

/** …those left out: how many, and what they say in its tooltip. */
const extMore = (words, more = '') =>
  words.length
    ? `<span class="xmore${more}" title="${esc(words.map(word => `${word.name}: ${word.text}`).join('\n'))}">+${words.length}</span>`
    : '';

// Beside a move, one. On a line of their own both ways are in the markup, `.x2` for two and `.x1` for one: with a last
// word to share the row with, one line's size has room for one.
cardSlot('row', (session, { move }) => {
  const words = extWords(session);

  if (!words.length) return '';
  if (move) return `<div class="xline xside">${extWord(words[0])}${extMore(words.slice(1))}</div>`;

  const [first, second] = words;
  const two = second ? `<i class="xdot x2" aria-hidden="true">·</i>${extWord(second, ' x2')}` : '';

  return `<div class="xline${agWhoOn(session) ? ' xwho' : ''}">${extWord(first)}${two}${extMore(words.slice(LINE_MOST), ' x2')}${extMore(words.slice(1), ' x1')}</div>`;
});

// `mark(chat)` → {icon, tip, href, key} (API 10): a small glyph in the card's top row, after the worktree's, for what a
// chat has or came from, where a word would be said on every card alike. One a plugin; a press opens its `href`.
const markIcons = new Map(); // what a plugin gave → its shapes, read once: a card is drawn often

const extMarkIcon = icon => {
  const given = String(icon || '');

  if (!markIcons.has(given)) markIcons.set(given, extIcon(given));
  return markIcons.get(given);
};

cardSlot('mark', session =>
  extOnCard('mark', session)
    .map(([name, given]) => {
      const mark = extPart(name, given);
      const glyph = `<svg class="ic st" viewBox="0 0 16 16" aria-hidden="true">${extMarkIcon(given.icon)}</svg><span class="vh">${esc(mark.tip)}</span>`;

      return mark.href
        ? `<button type="button" class="chip xmark" ${extNamed(mark)}>${glyph}</button>`
        : `<span class="chip xmark" ${extNamed(mark)}>${glyph}</span>`;
    })
    .join(''),
);
