// The question a reply ends on, and what answers it (2026-12-24): whether a plain yes does, which kind of thing it is
// about, and the longer yes you usually give to that kind ("yes, and merge"), which stands beside the plain one at the
// chat's foot (foot.mjs). The words are read off your own answers as the transcripts are, and kept nowhere.
import { sessions } from './state.mjs';
import { ANSWERED, lastWords, unsourced } from './transcript/text.mjs';

const DAY_MS = 86_400_000;
const USUAL_MS = 30 * DAY_MS;
const USUAL_MIN = 3; // times said, before a longer yes is offered
const USUAL_READ_MS = 3_600_000; // counted again by then, for those that grew old; at once with a new answer
const KEPT = 40; // of a chat's answers

/** The last question of what a chat asks, and what is said after it (closingAsk). */
function askedIn(closing) {
  const said = String(closing || '').split(/(?<=[.!?:;])\s+/);
  const at = said.findLastIndex(one => one.includes('?'));

  return at < 0 ? { asked: said.at(-1), after: '' } : { asked: said[at], after: said.slice(at + 1).join(' ') };
}

// said after an offer, what wants more than a yes: a thing to choose or to tell it, or its own word against it
const WANTS_MORE =
  /\b(?:which|what|who|where|or|otherwise|unless|tell me|let me know|say|pick|choose|wait|hold|rather|instead|not yet|qual|quais|ou|diz|espera\w*)\b/i;

// what asks for a thing and not for a yes, and the small words that may lead to it: "so in which…", "e para quem…"
const WHICH = String.raw`(?:(?:so|and|then|but|now|ok|in|on|at|for|to|with|from|by|of|under|e|então|mas|agora|em|para|de|com|por|a)\s+){0,3}(?:which|what|who|whose|whom|where|when|why|how|o que|que|qual|quais|quem|onde|quando|quant[oa]s?|porqu[eê]|como)(?!\p{L})`;

const ASKS_WHICH = new RegExp(String.raw`^\W*${WHICH}`, 'iu');
const AND_WHICH = new RegExp(String.raw`^\W*(?:and|e)\s+${WHICH}`, 'iu');

// …and what only looks like one: "quanto ao resto…", "para que o CI passe…", "and when it is green, merge it", "which
// also closes #11"
const NO_WHICH =
  /^\W*(?:que tal(?!\p{L})|quanto (?:a|ao|aos|à|às)(?!\p{L})|para que (?:o|a|os|as|isto|isso|não|se|eu)(?!\p{L})|(?:and|e) (?:when|quando)\s+\p{L}|which (?:also|already|now|still|only|has|have|had|will|would)(?!\p{L}))/iu;

// a which with nothing but an "and" before it: "push it and to which branch?", "ponho isto em que branch?"
const JOINED_WHICH =
  /\s(?:(?:and|e)\s+(?:in|on|at|for|to|with|from|by|em|para|de|com|por|a)\s+(?:which|what|whom?|que|qual|quais|quem)|(?:em|para|de|com|a)\s+(?:quais|qual|que (?:branch|repo|pr|canal|pasta|ficheiro|projet?o|ambiente|versão|nome)))(?!\p{L})/iu;

// "without merging or closing any", "sem fazer merge ou fechar nenhum": two things it would leave alone, and no choice
// between them. "…or ping Ana first?" is one ("ping", "bring", "during" are no -ing of a verb), and so is "…ou abrir antes
// um PR?": what is left alone in Portuguese is the question's end, or has a "nenhum" after it.
const DOING = String.raw`(?:\p{L}+ly\s+)?(?!during(?!\p{L}))(?=\p{L}*[aeiouy][\p{L}-]*ing)[\p{L}-]+ing(?!\p{L})`;

const LEAVES_ALONE = new RegExp(
  String.raw`(?<!\p{L})(?:without\s+${DOING}[^,;:?]*?\sor\s+${DOING}|sem\s+\p{L}+[aei]r(?!\p{L})[^,;:?]*?\sou\s+\p{L}+[aei]r(?!\p{L})(?=\s*(?:[?.,]|$|(?:nenhum|nenhuma|nada|ninguém|qualquer)(?!\p{L}))))`,
  'giu',
);

const OFFERS =
  /\b(?:do you want|would you like|want (?:me|us)|should (?:i|we|it|the|they)|shall (?:i|we)|can i|may i|(?:ok(?:ay)?|fine|good|ready|safe) (?:to|if|for me)|queres|quer|posso|devo)\b/i;

const ASKED = /\?(?=["”'’)*_]*(?:\s|$))/; // a question's end, and no address's

/** Whether it asks for a thing to be named, part by part: "to which channel…", "before I go on, what name…". After an
 *  offer a which is mostly about the thing offered ("…merge #12, which is approved?"), unless an "and" adds it. */
function wantsNaming(asked) {
  if (JOINED_WHICH.test(asked)) return true;
  let offered = false;

  for (const [at, part] of asked.split(/[,;:—(]\s*/).entries()) {
    const which = offered ? AND_WHICH.test(part) : ASKS_WHICH.test(part) && !(at && /^que\b/i.test(part));

    if (which && !NO_WHICH.test(part)) return true;
    offered ||= OFFERS.test(part);
  }

  return false;
}

const OFFERED =
  /\b(?:do you want|would you like|want (?:me|us) to|should (?:i|we)|shall (?:i|we)|ok(?:ay)? (?:for me )?to|queres que|posso|devo)\b/i;

/** Whether the reply asks another offer further up: a yes would be one to it as well, and it isn't shown beside the
 *  button. Its code, what it quotes and what it answers itself ask nothing of you. */
function offeredBefore(question, reply) {
  const words = unsourced(reply)
    .replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1.*$/gm, '')
    .replace(/^[ \t]*>.*$/gm, '')
    .trim();

  const last = lastWords(words);

  const above = [
    ...words.split(/\n\s*\n/).slice(0, -1),
    last.endsWith(question) ? last.slice(0, -question.length) : '',
  ].join('\n');

  const parts = above.replace(/“[^”\n]{0,400}”|"[^"\n]{0,400}"/g, '').split(ASKED);

  return parts
    .slice(0, -1)
    .some(
      (asked, at) =>
        OFFERED.test(asked.split(/[.!:;]\s|\n/).at(-1)) && !ANSWERED.test(parts[at + 1].replace(/^[^\p{L}\n]+/u, '')),
    );
}

/** Whether a plain yes answers it, and nothing but it: no which, no why, no one thing or another, no second question.
 *  `reply`: all of what it ends. */
export function yesable(question, reply = '') {
  const { asked, after } = askedIn(question);

  return (
    question.split(ASKED).length === 2 &&
    !wantsNaming(asked) &&
    !/\b(?:or|ou)\b/i.test(asked.replace(LEAVES_ALONE, '')) &&
    !WANTS_MORE.test(after) &&
    !offeredBefore(question, reply)
  );
}

/** @type {WeakMap<object, { closing: string, reply: string, yes: boolean }>} */
const yesRead = new WeakMap(); // a summary asks each time, and a reply may be long

/** The same of a chat, by its last reply: none once its own task has had it say more, which may have changed the answer. */
export function yesOf(session, closing) {
  if (session.closingAt) return false;
  const had = yesRead.get(session);
  const reply = session.replyText || '';

  if (had?.closing === closing && had.reply === reply) return had.yes;
  const yes = !!closing && yesable(closing, reply);

  yesRead.set(session, { closing, reply, yes });
  return yes;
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
