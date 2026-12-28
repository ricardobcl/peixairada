// ---- a command typed where it belongs, never run ------------------------------------------------------------------------
// A command of Claude's reply goes into the chat's zsh, its lines kept, ⏎ yours; one that starts with "!" is Claude Code's
// own way to run a command in a chat, and goes into its prompt, unsent. Typed as zsh reads a typed line, which is not as a
// script is read (shellTyped): a comment is a command there, and `<pod>` reads from a file called pod.
//   - the prompts drawn before commands go, with the output under them
//   - comments go: zsh knows none at its prompt, and one with an apostrophe opened a quote
//   - a blank to fill, `<pod>`, is quoted where it was bare: run unfilled it is a wrong name, never a redirect
const BLANK = /(?<![<&\d])<[A-Za-z][\w.:/|-]*(?: [\w.:/|-]+)*>(?![\w>])/y;
const HEREDOC = /(?:^|[^<])<<-?\s*["'\\]?\w/;

/** The commands of a block drawn with prompts (`$ npm test`, then what it printed); any other as it is. */
function unprompted(text) {
  const lines = text.split('\n');

  if (!PROMPT.test(lines.find(line => line.trim()) || '')) return text;
  const out = [];
  let goesOn = false;

  for (const line of lines) {
    const command = line.replace(PROMPT, '');

    if (command === line && !goesOn) continue;
    out.push(command === line ? line.replace(/^\s*>\s?/, '') : command);
    goesOn = /\\$/.test(line);
  }

  return out.join('\n');
}

/** The blank that starts at `at`, or ''; a tag that is closed further on is no blank. */
function blankAt(text, at) {
  BLANK.lastIndex = at;
  const found = BLANK.exec(text)?.[0] || '';

  return found && !text.includes(`</${found.slice(1)}`) ? found : '';
}

/** What is typed for a command as Claude wrote it: `{text, blank}`, `blank` the first one to fill as typed ({word, after},
 *  the text after it), or null. */
function shellTyped(given) {
  const text = unprompted(typable(given)).trim();
  const asIs = HEREDOC.test(text); // its lines are the document's
  let out = '';
  let quote = '';
  let blank = null;

  const hole = word => {
    blank ||= { word, end: out.length + word.length };
    out += word;
  };

  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    const found = char === '<' ? blankAt(text, at) : '';

    if (found) {
      hole(quote || asIs ? found : `'${found}'`);
      at += found.length - 1;
    } else if (char === '\\' && quote !== "'") {
      out += text.slice(at, at + 2);
      at++;
    } else if (quote) {
      if (char === quote) quote = '';
      out += char;
    } else if (char === '#' && !asIs && /(?:^|[\s;&|(])$/.test(out)) {
      const end = text.indexOf('\n', at);

      out = out.replace(/[ \t]+$/, '');
      at = end < 0 ? text.length : out && !out.endsWith('\n') ? end - 1 : end; // a line of nothing else goes whole
    } else {
      if (char === "'" || char === '"') quote = char;
      out += char;
    }
  }

  out = out.trimEnd();

  // quotes that do not close are not what this reads them as: the text as it is, its first blank still found
  if ((quote && !asIs) || !out) {
    const from = [...text].findIndex((_, at) => blankAt(text, at));
    const word = from < 0 ? '' : blankAt(text, from);

    return { text, blank: word ? { word, after: text.slice(from + word.length) } : null };
  }

  return { text: out, blank: blank && { word: blank.word, after: out.slice(blank.end) } };
}

// A blank is left selected at the prompt: the cursor is put after it and its cells selected, and the first thing typed or
// pasted takes its place, as in a text box. zsh has no such selection, so the board deletes it before that key (overBlank).
// An arrow, ⏎, a click: let go, the line yours as it stands.
const BLANK_LOOKS = 20;

/** Cursor keys from the end of what was typed back to the blank: zsh moves by character, a mark over one being part of it. */
const blankMoves = (tm, after) =>
  (tm.xt.modes.applicationCursorKeysMode ? '\x1bOD' : '\x1b[D').repeat([...after.replace(/\p{M}/gu, '')].length);

/** The cells before the cursor, `count` of them, as text. */
function beforeCursor(xt, count) {
  const buffer = xt.buffer.active;
  const end = (buffer.baseY + buffer.cursorY) * xt.cols + buffer.cursorX;
  let text = '';

  for (let at = Math.max(0, end - count); at < end; at++) {
    text +=
      buffer
        .getLine(Math.floor(at / xt.cols))
        ?.getCell(at % xt.cols)
        ?.getChars() || ' ';
  }

  return { text, from: end - count };
}

/** The blank selected once zsh has drawn its line with the cursor after it; not found there, it is only where it is. */
async function holdBlank(tm, word) {
  const { id, xt } = tm;

  for (let look = 0; look < BLANK_LOOKS; look++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    if (tm.id !== id || tm.xt !== xt) return;
    const { text, from } = beforeCursor(xt, word.length);

    if (text !== word) continue;
    xt.select(from % xt.cols, Math.floor(from / xt.cols), word.length);
    tm.blank = { id, word };
    return;
  }
}

const TERM_ANSWER = /^\x1b(?:\[[?>]?[\d;]*[Rcn]|\[[IO]|\]|P)/; // a terminal's own word: no key of yours

/** What a key sends while a blank is selected: typed or pasted, over it. */
function overBlank(tm, data) {
  if (!tm.blank || TERM_ANSWER.test(data)) return data;
  const { id, word } = tm.blank;

  tm.blank = null;
  if (id !== tm.id) return data;
  tm.xt.clearSelection(); // xterm's own at a key it sends, not at one the board does
  if (data === '\x7f') return '\x7f'.repeat(word.length);
  return /^(?:[^\x00-\x1f\x7f]|\x1b\[200~)/.test(data) ? '\x7f'.repeat(word.length) + data : data;
}

// Characters that do not show (give.js says which), and spaces that are not one, which zsh takes as part of a word: a
// command copied from a page may hold them, and reads as it is not. One that has any is shown whole first, each marked, and
// is typed without them.
const ODD_SPACE = /(?! )\p{Zs}/gu;

/** A command with each of those as `write` has it. */
const hiddenEach = (text, write) => unseenEach(String(text), write).replace(ODD_SPACE, write);

/** Text with what does not show marked by its code, escaped. */
const hiddenHtml = text =>
  hiddenEach(
    esc(text),
    char =>
      `<mark class="hid" title="A character that doesn’t show">${/\p{Zs}/u.test(char) ? '␣ ' : ''}${unseenCode(char)}</mark>`,
  );

const unhidden = text => hiddenEach(text, char => (/\p{Zs}/u.test(char) ? ' ' : ''));

/** Whether to go on with a text: at once with nothing hidden in it, else the text shown whole, its hidden characters
 *  marked, and your press. */
function seenWhole(text, what) {
  let count = 0;

  hiddenEach(text, () => {
    count++;
    return '';
  });

  if (!count) return Promise.resolve(true);
  const dlg = /** @type {HTMLDialogElement} */ ($('#hidDlg'));

  $('#hidT').textContent = what;

  $('#hidSay').textContent =
    `${count === 1 ? 'One character in it doesn’t show' : `${count} characters in it don’t show`}, marked here. It is typed without ${count === 1 ? 'it' : 'them'}, not run.`;

  $('#hidText').innerHTML = hiddenHtml(text);
  dlg.returnValue = '';
  dlg.showModal();
  repostPane();
  $('#hidGo').focus();
  return new Promise(resolve => dlg.addEventListener('close', () => resolve(dlg.returnValue === 'go'), { once: true }));
}

$('#hidGo').addEventListener('click', () => $('#hidDlg').close('go'));
$('#hidCancel').addEventListener('click', () => $('#hidDlg').close(''));
$('#hidDlg').addEventListener('close', () => repostPane());

/** A command of a reply into the chat's zsh, or its Claude's prompt when it starts with "!": typed, not run. Throws why
 *  not, the command copied then. `of`: the block it is, for what it prints (typed-out.js). */
async function commandTyped(id, given, of = null) {
  const bang = /^\s*!/.test(given);

  if (!(await seenWhole(given, `Type in ${bang ? 'Claude' : shName()}`))) return;
  const session = state.sessions.get(id);
  const text = unhidden(given);

  if (!session) throw new Error('its chat is gone');

  const why = bang
    ? await drawerType(session, text.trim(), false, { empty: true })
    : await shellTake(session, { ...shellTyped(text), of });

  if (why) throw new Error(`${why}${(await copyText(text)) ? ' — the command is copied' : ''}`);
  if (bang) openTab(session, 'chat');
}

const TYPE_GLYPH = '<path d="m3 4.5 3.5 3.5L3 11.5M8.5 12H13"/>';
const OUT_GLYPH = '<path d="M13 4v3.5a2 2 0 0 1-2 2H3.5m3-3-3 3 3 3"/>';

// the board's own offer: a command, typed where it belongs; run and over, what it printed first
slot('chat:blocks', (block, session) => {
  if (block.kind !== 'shell') return [];
  const fn = ({ text, id, from }) => commandTyped(session.id, text, from === 'reply' ? id : null);

  if (/^\s*!/.test(block.text)) {
    return [{ label: 'Type in Claude', tip: 'In this chat’s prompt, not sent', icon: TYPE_GLYPH, fn }];
  }

  return session.cwd
    ? [
        ...(typedOuts.get(block.id)?.state === 'over'
          ? [
              {
                label: 'Give to Claude',
                tip: `What it printed in ${shName()}, shown whole first`,
                icon: OUT_GLYPH,
                fn: () => outGive(session.id, block.id),
              },
            ]
          : []),
        {
          label: `Type in ${shName()}`,
          tip: `In the chat’s ${shName()}, its lines kept, not run`,
          icon: TYPE_GLYPH,
          fn,
        },
      ]
    : [];
});
