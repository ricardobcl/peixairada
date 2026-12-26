// What the board types for you, on the server's side (2026-12-20, a plugin's startChat): the page's typable and
// forClaude (public/js/chat/drawer.js), by the same rules — text as a person could type it, never keys: line breaks
// kept (a lone CR is one), a tab two spaces, every other C0 control, DEL and C1 gone, and nothing that reorders text.
// Change both. → plugin-start-chat.test.mjs
const CTL = /[\x00-\x08\x0b-\x1f\x7f-\x9f]/g;
const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** @param {unknown} text */
export const typable = text =>
  String(text ?? '')
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/\t/g, '  ')
    .replace(CTL, '')
    .replace(BIDI, '');

/** For Claude's prompt: its newlines as Claude Code's own (ESC CR), so nothing is sent. */
export const forClaude = text => typable(text).replace(/\n/g, '\x1b\r');

// What doesn't show in a text, and the text with each of those written out: the page's own rule, unseenEach and unseenOut
// (public/js/chat/give.js, which says what it leaves alone). Change both. → fish-agent.test.mjs
const UNSEEN = /(?![\n\t])[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\ufff9-\ufffb]/gu;
const PICTURE_END = /\p{Extended_Pictographic}$/u;
const JOINED_END = /(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\ufe0f)$/u; // as a class before `$`, Node 26 misses the pictures

/** A text with each character that doesn't show as `write` has it. */
export const unseenEach = (text, write) =>
  text.replace(UNSEEN, (char, at) => {
    const before = text.slice(Math.max(0, at - 2), at);
    const after = text.slice(at + 1, at + 3);

    if (char === '\ufe0f' && (PICTURE_END.test(before) || (/[0-9#*]$/.test(before) && after[0] === '\u20e3'))) {
      return char;
    }

    if (char === '\u200d' && JOINED_END.test(before) && /^\p{Extended_Pictographic}/u.test(after)) return char;
    return write(char);
  });

/** @param {unknown} given */
export const unseenOut = given =>
  unseenEach(
    String(given ?? '').replace(/\r\n?/g, '\n'),
    char => `⟨U+${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`,
  );
