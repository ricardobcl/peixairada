// ---- Give to Claude (2026-12-24) ----------------------------------------------------------------------------------
// The one way from what stands beside a chat to its Claude: lines of a file, a query's answer, a log. A sheet with the
// very text, yours to change, and one button. It is typed into the chat's prompt, never sent, and the keys go there. A
// chat that runs nowhere is resumed first; one that asks you something takes no words, and the sheet says so and stays.
// A character that doesn't show is written out (⟨U+202E⟩), there and in what is typed: what you read is what it gets.
// What you have read already needs no sheet (`seen`, 2026-12-28): every value whole on screen as you press, nothing in the
// text that doesn't show.
const GIVE_MAX = 20_000; // characters: past them a file's path serves Claude better than its text

// The one rule of what doesn't show, a command typed from a reply (type-in.js) goes by it too. What joins an emoji's parts
// is left alone, one of them at a time: a run of them after a picture is hidden like any other.
const UNSEEN = /(?![\n\t])[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\ufff9-\ufffb]/gu;
const PICTURE_END = /\p{Extended_Pictographic}$/u;
const JOINED_END = /(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\ufe0f)$/u; // as a class before `$`, Node 26 misses the pictures

/** A character's code, as it is written out and marked. */
const unseenCode = char => `U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

/** A text with each character that doesn't show as `write` has it. */
const unseenEach = (text, write) =>
  text.replace(UNSEEN, (char, at) => {
    const before = text.slice(Math.max(0, at - 2), at);
    const after = text.slice(at + 1, at + 3);

    if (char === '\ufe0f' && (PICTURE_END.test(before) || (/[0-9#*]$/.test(before) && after[0] === '\u20e3'))) {
      return char;
    }

    if (char === '\u200d' && JOINED_END.test(before) && /^\p{Extended_Pictographic}/u.test(after)) return char;
    return write(char);
  });

/** A text with what doesn't show in it written out: `{ text, count }`. */
function unseenOut(given) {
  let count = 0;

  const text = unseenEach(String(given ?? '').replace(/\r\n?/g, '\n'), char => {
    count++;
    return `⟨${unseenCode(char)}⟩`;
  });

  return { text, count };
}

/** @type {{ id: string, settle: (typed: boolean, why?: string) => void, busy: boolean, why: string | null, warn: string } | null} */
let giving = null;

/** What the sheet says under the text: why it cannot be typed, or what was written out. */
function giveSay() {
  const box = $('#giveSay');
  const area = /** @type {HTMLTextAreaElement} */ ($('#giveText'));
  const written = (area.value.match(/⟨U\+[0-9A-F]{4,6}⟩/g) || []).length;
  const over = area.value.length - GIVE_MAX;

  const why =
    giving?.why ||
    (over > 0
      ? `${area.value.length.toLocaleString()} characters, ${over.toLocaleString()} more than Claude is given at once: cut it, or give it the file`
      : null);

  box.classList.toggle('err', !!why && !giving?.busy);

  box.textContent = giving?.busy
    ? 'Resuming its Claude…'
    : why?.replace(/^./, first => first.toUpperCase()) ||
      [
        giving?.warn,
        written &&
          `${written === 1 ? 'One character that doesn’t show is' : `${written} characters that don’t show are`} written out, as ⟨U+202E⟩`,
      ]
        .filter(Boolean)
        .join(' ');

  /** @type {HTMLButtonElement} */ ($('#giveGo')).disabled = !!giving?.busy || over > 0 || !area.value.trim();
}

/** The text as it may be typed, wherever the caret was. */
function giveClean() {
  const area = /** @type {HTMLTextAreaElement} */ ($('#giveText'));
  const { text, count } = unseenOut(area.value);

  if (count) {
    const caret = unseenOut(area.value.slice(0, area.selectionStart)).text.length;

    area.value = text;
    area.setSelectionRange(caret, caret);
  }

  if (giving) giving.why = null;
  giveSay();
}

const SEEN_STEP = 16; // px between the points looked at, at most: a word is wider

/** The points of a length, its two ends and between them. */
function pointsAlong(from, to) {
  const steps = Math.max(2, Math.ceil((to - from) / SEEN_STEP));

  return Array.from({ length: steps + 1 }, (_, step) => from + ((to - from) * step) / steps);
}

/** Where what is in an element can show: all over, but for a way it cuts or scrolls. */
function showsIn(el) {
  const { left, top } = el.getBoundingClientRect();
  const { overflowX, overflowY } = getComputedStyle(el);
  const from = { left: left + el.clientLeft, top: top + el.clientTop };

  return {
    ...(overflowX === 'visible'
      ? { left: -Infinity, right: Infinity }
      : { left: from.left, right: from.left + el.clientWidth }),
    ...(overflowY === 'visible'
      ? { top: -Infinity, bottom: Infinity }
      : { top: from.top, bottom: from.top + el.clientHeight }),
  };
}

/** Whether an element shows, cuts nothing of its own, is inside all that could cut it, and has nothing but `whole`, which
 *  it is or is in, over it from edge to edge. */
function showsWhole(el, whole) {
  if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const inline = getComputedStyle(el).display === 'inline'; // no box of its own to cut anything, and a rect a line

  if (!inline && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) return false;
  const rects = [...el.getClientRects()];
  const cuts = [{ left: 0, top: 0, right: innerWidth, bottom: innerHeight }];

  for (let up = el.parentElement; up; up = up.parentElement) cuts.push(showsIn(up));

  // a pixel over is what clientWidth rounds
  const inside = ({ left, right, top, bottom }) =>
    cuts.every(cut => left > cut.left - 1 && right < cut.right + 1 && top > cut.top - 1 && bottom < cut.bottom + 1);

  const clear = ({ left, right, top, bottom }) =>
    pointsAlong(left + 1, right - 1).every(across =>
      pointsAlong(top + 1, bottom - 1).every(down => whole.contains(document.elementFromPoint(across, down))),
    );

  return rects.length > 0 && rects.every(rect => rect.width > 0 && rect.height > 0 && inside(rect) && clear(rect));
}

/** Whether a value is on screen whole: the element that shows it says it and nothing else, and it and all in it is seen
 *  whole. What can't be told is a no, and the sheet shows it. */
const wholeInSight = ([el, value]) =>
  el instanceof HTMLElement &&
  el.isConnected &&
  el.textContent === String(value) &&
  [el, ...el.querySelectorAll('*')].every(one => showsWhole(one, el));

/** A text you have read, typed with no sheet: whether it was. */
async function giveSeen(session, text) {
  if (!drawerOf(session) || sendWhy(session) || text.length > GIVE_MAX || unseenOut(text).count) return false;
  if (await drawerType(session, text.endsWith('\n') ? text : `${text}\n`, false)) return false; // the sheet says why
  used('press:giveGo', { place: 'else' });
  if (state.current !== session.id) await openSession(session.id);
  keysToClaude(state.sessions.get(session.id));
  return true;
}

/**
 * A text shown whole, to be typed into a chat's Claude at your press. `files`: what goes with it, a path each, named
 * after the text as Claude Code names a file; `url` a picture's, to show it. `warn`: what to look at before the press.
 * `seen`: each value the text gives and the element that shows it, for a press beside them.
 * @param {string} sessionId
 * @param {{ title?: string, text?: string, files?: (string | { path: string, url?: string })[], warn?: string, seen?: [HTMLElement, string][] }} given
 * @returns {Promise<boolean>} typed, or dropped; rejects in words where it could not be typed and you gave up
 */
async function giveToChat(sessionId, { title = '', text = '', files = [], warn = '', seen = null } = {}) {
  const session = state.sessions.get(sessionId);
  const dlg = /** @type {HTMLDialogElement} */ ($('#give'));

  if (!session) throw new Error('it is not on the board');
  if (dlg.open) throw new Error('another text is waiting for your press');
  if (seen?.length && seen.every(wholeInSight) && (await giveSeen(session, text))) return true;
  giveUp(); // dropped a moment ago: `close` is said a frame late

  const named = files.map(file => (typeof file === 'string' ? { path: file } : file));
  const area = /** @type {HTMLTextAreaElement} */ ($('#giveText'));
  const said = unseenOut([text, ...named.map(file => atMention(file.path))].filter(Boolean).join('\n')).text;
  const words = /\s$/.test(said) || !said ? said : `${said}${said.includes('\n') ? '\n' : ' '}`; // your own go on from there
  const pictures = named.filter(file => file.url);

  $('#giveT').innerHTML = `Give to Claude${title ? ` <small>${esc(title)}</small>` : ''}`;
  $('#giveTo').innerHTML = hoChat(session);

  $('#givePics').innerHTML = pictures
    .map(file => `<img src="${esc(file.url)}" alt="${esc(file.path.split('/').pop())}">`)
    .join('');

  $('#givePics').classList.toggle('one', pictures.length === 1);
  area.value = words;
  area.rows = Math.min(16, Math.max(4, words.split('\n').length + 1));

  return new Promise((res, rej) => {
    giving = {
      id: sessionId,
      busy: false,
      why: sendWhy(session),
      warn,
      settle: (typed, why) => {
        giving = null;
        if (dlg.open) dlg.close();
        if (why) rej(new Error(why));
        else res(typed);
      },
    };

    giveSay();
    dlg.showModal();
    repostPane();
    area.focus();
    area.setSelectionRange(words.length, words.length);
    area.scrollTop = 0;
  });
}

/** The sheet left without the words typed. */
const giveUp = () => giving?.settle(false, giving.why || undefined);

/** Your press: the chat up, the words typed, the keys to its Claude. */
async function giveGo() {
  const given = giving;
  const text = /** @type {HTMLTextAreaElement} */ ($('#giveText')).value;

  if (!given || given.busy || /** @type {HTMLButtonElement} */ ($('#giveGo')).disabled) return;
  const { id } = given;

  given.busy = !drawerOf(state.sessions.get(id));
  given.why = null;
  giveSay();

  const why = await extResumeChat(id)
    .then(() => (giving === given ? drawerType(state.sessions.get(id), text, false) : null))
    .catch(error => error.message.replace(/^resumeChat: /, ''));

  if (giving !== given) return; // dropped while its Claude came up

  used('press:giveGo', { failed: !!why, place: 'else' });

  if (why) {
    Object.assign(given, { busy: false, why });
    giveSay();
    return;
  }

  given.settle(true);
  if (state.current !== id) await openSession(id);
  keysToClaude(state.sessions.get(id));
}

$('#giveText').addEventListener('input', giveClean);
$('#giveGo').addEventListener('click', giveGo);

$('#give').addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !cmdHeld(event)) return;
  event.preventDefault();
  if (!event.repeat) giveGo();
});

$('#give').addEventListener('close', event => {
  if (/** @type {HTMLDialogElement} */ (event.target).open) return; // the one before's, this one up already
  giveUp();
  repostPane();
});
