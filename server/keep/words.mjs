// What words say of a chat that keeps going (2026-12-27): whether a watch or a clock a chat set is on PRs, read off what
// its Claude called it. Pure.

const PR_WORD = /\bPRs?\b|\bpull requests?\b/i;
const MOVES = /\bnew\b|\bpushes\b|\bcomments?\b|\brepl(?:y|ies)\b|\breviews?\b|\bchanges?\b|\bactivity\b|\bupdates\b/i;

/** Whether a watch it left running, by its description, tells it when PRs move: not one that waits for a push's checks. */
export const watchesPrs = what => PR_WORD.test(what || '') && MOVES.test(what);
