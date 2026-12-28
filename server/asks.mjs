// The question a reply ends on, and what answers it (2026-12-24): whether a plain yes does, which kind of thing it is
// about, and the longer yes you usually give to that kind ("yes, and merge"), which stands beside the plain one at the
// chat's foot (foot.mjs). The words are read off your own answers as the transcripts are, and kept nowhere.
import { sessions } from './state.mjs';

const DAY_MS = 86_400_000;
const USUAL_MS = 30 * DAY_MS;
const USUAL_MIN = 3; // times said, before a longer yes is offered
const USUAL_READ_MS = 3_600_000; // counted again by then, for those that grew old; at once with a new answer
const KEPT = 40; // of a chat's answers

/** The last question of what a chat asks, and what is said before and after it (closingAsk). */
function askedIn(closing) {
  const said = String(closing || '').split(/(?<=[.!?:;])\s+/);
  const at = said.findLastIndex(one => one.includes('?'));

  if (at < 0) return { asked: said.at(-1), before: '', after: '' };
  return { asked: said[at], before: said.slice(0, at).join(' '), after: said.slice(at + 1).join(' ') };
}

// said after an offer, what wants more than a yes: a thing to choose or to tell it, or its own word against it
const WANTS_MORE =
  /\b(?:which|what|who|where|or|otherwise|unless|tell me|let me know|say|pick|choose|wait|hold|rather|instead|not yet|qual|quais|ou|diz|espera\w*)\b/i;

/** Whether a plain yes answers it: no which, no why, no one thing or another. */
export function yesable(question) {
  const { asked, before, after } = askedIn(question);

  return (
    asked.includes('?') &&
    !/^\W*(?:what|which|who|whose|where|when|why|how|o que|qual|quais|quem|onde|quando|porqu[eê]|como)\b/i.test(
      asked,
    ) &&
    !/\b(?:or|ou)\b/i.test(asked) &&
    !WANTS_MORE.test(after) &&
    !(after && before.includes('?')) // two questions and more: read, not nodded at
  );
}

/** @type {[string, RegExp][]} */
const KINDS = [
  ['merge', /\bmerg(?:e|es|ing)\b/i],
  ['slack', /\b(?:slack|dm|message|messages|ping)\b|(?:^|\s)#[a-z]/i],
  ['approve', /\bapprov/i],
  ['post', /\b(?:post|publish|comment|comments|reply|replies|resolve)\b/i],
  ['push', /\b(?:push|commit|amend|rebase|squash)\b|\bopen\b.{0,25}\bpr\b/i],
];

/** What it is about, by its words. */
export const askKind = question => KINDS.find(([, says]) => says.test(askedIn(question).asked))?.[0] || 'other';

const YES = /^(?:yes|yep|yeah|sure|ok|okay|do it|go ahead|sim)\b/i;
const DOES = /^(?:post|push|merge|approve|resolve|send|reply|open)\b[^?]*$/i;

/** Whether words of yours say yes to the question they answer. */
export const saidYes = words => YES.test(words.trim()) || (words.length <= 60 && DOES.test(words.trim()));

/** A yes with more to it, as said each time: "do it, and merge." is "yes, and merge". Null for a plain one, for one
 *  about a thing of its own (a link, a number), and for what is no yes. */
export function longerYes(words) {
  const said = words.trim().toLowerCase();

  if (!YES.test(said) || said.length > 40 || /[\d#/@\n?]/.test(said)) return null;

  const rest = said
    .replace(YES, '')
    .replace(/[.!,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return /^(?:and|then|but|e|mas)\s\S/.test(rest) ? `yes, ${rest}` : null;
}

let usual = { at: 0, by: new Map() };

/** Your answer to the question its last reply ended on, noted (the fold). */
export function noteAnswer(session, words, at) {
  session.answers.push({ kind: askKind(session.closing), words: longerYes(words), at });
  if (session.answers.length > KEPT) session.answers.shift();
  usual.at = 0;
}

/** The longer yes you give most to a kind of question, or null. */
export function usualYes(kind, now = Date.now()) {
  if (now - usual.at > USUAL_READ_MS) {
    const since = new Date(now - USUAL_MS).toISOString();
    const counts = new Map();

    for (const session of sessions.values()) {
      for (const answer of session.answers) {
        if (!answer.words || !(answer.at > since)) continue;
        const key = `${answer.kind} ${answer.words}`;

        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }

    const by = new Map();

    for (const [key, times] of [...counts].sort((left, right) => right[1] - left[1])) {
      const cut = key.indexOf(' ');

      if (times >= USUAL_MIN && !by.has(key.slice(0, cut))) by.set(key.slice(0, cut), key.slice(cut + 1));
    }

    usual = { at: now, by };
  }

  return usual.by.get(kind) || null;
}
