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
