// What words say of a chat that keeps going (2026-12-27): yours, which start it, stop it and say what it may do alone;
// its Claude's, whether a watch or a clock it set is on PRs. Pure: what a repo's name stands for is handed in.

const PR_WORD = /\bPRs?\b|\bpull requests?\b|github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d/i;
const MOVES = /\bnew\b|\bpushes\b|\bcomments?\b|\brepl(?:y|ies)\b|\breviews?\b|\bchanges?\b|\bactivity\b|\bupdates\b/i;

const WATCHES =
  /\b(?:watch(?:es|ing)?|monitor(?:s|ing)?|poll(?:s|ing)?|wait(?:s|ing)?)\b|\bfor changes\b|\bkeeps? an eye\b/i;

/** Whether a command left running keeps watch, by its words: one that ends by itself (a test run, a build) does not. */
export const keepsWatch = what => WATCHES.test(what || '');

/** Whether a task's notice is a watch's: a monitor's event, a watch script's end. Any other ends what was asked for. */
export function ofWatch(notice) {
  const [, monitor, what] = /<summary>\s*(?:(Monitor)\b|Background command "([^\n]*?)" )/.exec(notice) || [];

  return !!monitor || keepsWatch(what);
}

/** Whether a watch it left running, by its description, tells it when PRs move: not one that waits for a push's checks. */
export const watchesPrs = what => PR_WORD.test(what || '') && MOVES.test(what);

const ELSEWHERE =
  /\bslack\b|\bdeploy(?:s|ed|ing|ments?)?\b|\be-?mails?\b|\bcalendar\b|\blogs?\b|\bsentry\b|\bdatadog\b|\bjira\b|(?:^|\s)#[a-z][\w-]{2,}/i;

/** Whether what a clock says each time is on PRs and nothing else: what the board can wake the chat for instead. */
export const onlyPrs = prompt => PR_WORD.test(prompt || '') && !ELSEWHERE.test(prompt);

/** Your words less what is not said by you: a paste, code, a quote. */
const spoken = text =>
  String(text || '')
    .replace(/<pasted_content\b[\s\S]*?<\/pasted_content[^>]*>/g, ' ')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/^>.*$/gm, ' ')
    .slice(0, 4000);

const VERBS = 'review|check|monitor|watch|look|babysit|track';

const STARTS = new RegExp(
  [
    `\\bkeep(?:\\s+on)?\\s+(?:${VERBS})\\w*`,
    '\\bkeep\\s+(?:an\\s+eye\\s+on|at)\\s+(?:it|this|that|these|those|them|the|all|every|my)\\b',
    `\\bcontinue\\s+(?:to\\s+)?(?:${VERBS})\\w*`,
    '\\b(?:in|on)\\s+a\\s+loop\\b',
    '\\b(?:add|put|include)\\b[^.\\n]{0,80}\\b(?:to|in|into)\\s+(?:the|your)\\s+(?:review\\s+)?loop\\b',
    '\\bcontinue\\s+(?:with\\s+)?(?:the\\s+|this\\s+)?(?:review\\s+)?loop\\b',
  ].join('|'),
  'i',
);

const GOES_ON =
  /^(?:ok(?:ay)?[,.\s]+|yes[,.\s]+)?(?:please\s+)?(?:continue|go on|keep going|carry on|resume)(?:\s+(?:please|now|it))?[.!\s]*$/i;

const NOT_NOW = /\b(?:don['’]?t|do not|no need to|never|stop)\s+(?:keep|continue|add|put)\b/i;
const ASKED = /^(?:why|how|what|when|who|which|where|should|shall|is|are|was|were|does|do|did|has|have)\b[^\n]*\?\s*$/i; // a question about it, not a word to do it

const STOPS =
  /^(?:ok(?:ay)?[,.\s]+|no[,.\s]+)?(?:please\s+|now\s+)?(?:let['’]?s\s+|you\s+can\s+)?(?:stop|pause|end|cancel)(?:\s+(?:it|this|that|everything|now|here|please|(?:the|this|your)\s+(?:review\s+|own\s+)?(?:loop|watch|monitors?|reviews?)|(?:monitoring|reviewing|watching|checking|looping)(?:\s+[^.\n]{0,40})?))*[.!\s]*$/i;

/** What a prompt of yours says of keeping going: `starts` it, `goes on` with one stopped, `stops` it, or null. */
export function keepSaid(text) {
  const said = spoken(text).trim();

  if (!said) return null;
  if (said.length < 80 && STOPS.test(said)) return 'stops';
  if (said.length < 40 && GOES_ON.test(said)) return 'goes on';
  return STARTS.test(said) && !NOT_NOW.test(said) && !ASKED.test(said) ? 'starts' : null;
}

export const LEVELS = ['ask', 'post', 'all']; // it asks before it posts · posts, but asks before it approves · posts and approves

const NO = "(?:don['’]?t|do not|never|without|before(?: you)?|ask(?: me)? (?:to|before))";

const NO_APPROVE = new RegExp(
  `\\b${NO}\\s[^.,;\\n]{0,30}\\bapprov|\\b(?:ready to|to be|can be|needs? to be)\\s+approve`,
  'i',
);

const NO_POST = new RegExp(`\\b${NO}\\s[^.,;\\n]{0,30}\\b(?:post|submit|comment|reply)`, 'i');

const POSTS =
  /\b(?:auto[- ]?)?(?:post|submit)\b|\bautomatic(?:ally)?\b|\bwithout asking\b|\brequest(?:ing)? changes\b|\bask for changes\b|\bresolve\b[^.\n]{0,40}\b(?:comments?|threads?)\b|\brepl(?:y|ies) (?:to|on)\b/i;

/** What your words let it do alone, or null where they say nothing of it. What they say of merging is left out: that is
 *  never its to do. */
export function mayIn(text) {
  const said = spoken(text).replace(/[^.,;\n]*\bmerg\w*[^.,;\n]*/gi, ' ');

  if (/\bapprove?\b/i.test(said) && !NO_APPROVE.test(said)) return 'all';
  if (NO_POST.test(said)) return 'ask';
  return POSTS.test(said) ? 'post' : null;
}

const escaped = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const WHOLE =
  /\b(?:all|every|each|any)\b(?!\s+(?:my|of\s+my|these|those|the\s+(?:two|three|above))\b)[^.\n]{0,50}?\b(?:PRs?|pull requests?)\b/i;

const BY_NUMBER = '(?!\\s*(?:(?:PRs?|pull requests?)\\s*)?#?\\d)'; // "widgets 12/14" is those two, never the repo

/** Whether a repo's PRs are named as one: "the widgets PRs". */
const wholeOf = (said, name) =>
  new RegExp(`(?<![\\w./-])${escaped(name)}${BY_NUMBER}\\s+(?:open\\s+)?(?:PRs|pull requests)\\b`, 'i').test(said);

const LESS_DRAFTS = /\b(?:no|not|except|skip|ignore|without|but)\b[^.\n]{0,20}\bdrafts?\b|\bnon-draft/i;

const wordOf = (name, not = '') => new RegExp(`(?<![\\w./-])${escaped(name)}(?![\\w/-])${not}`, 'i');

/** Whole repos your words name: `{ repos, drafts }`, or null for the PRs the chat has. `known` are the `owner/name`s there
 *  are, `here` the one the chat's folder is a checkout of, which they stand for where they name none.
 *  @param {string} text @param {{ known?: string[], here?: string | null }} [from] */
export function scopeIn(text, { known = [], here = null } = {}) {
  const said = spoken(text);

  const some = known.filter(repo => wholeOf(said, repo.split('/')[1]));

  if (!WHOLE.test(said) && !some.length) return null;

  const named = not => known.filter(repo => wordOf(repo, not).test(said) || wordOf(repo.split('/')[1], not).test(said));

  // with no "every PR", the repos said whole alone; with it, each one named but for those named by a PR's number
  const whole = WHOLE.test(said) ? named(BY_NUMBER) : some;
  const repos = [...new Set(whole.length || named('').length ? whole : here ? [here] : [])];

  return repos.length ? { repos, drafts: /\bdrafts?\b/i.test(said) && !LESS_DRAFTS.test(said) } : null;
}

const SAID_NOTHING =
  /nothing (?:new|changed|to act|has changed|else|needs)|\bno (?:new|activity|change)|posted nothing|did ?n.t post|nothing has|none of the .{0,40}(?:had|has|have) (?:had )?(?:a )?(?:new|any)|found nothing|unchanged|no PR has/i;

const SAID_DONE =
  /\bI(?:(?:’ve|'ve| have)? (?:re-?)?(?:approved|reviewed|requested|commented|left|resolved|rebased|pushed|fixed|answered|replied)\b|.ll approve)|I posted (?:one|two|a |my|\d)/;

/** Whether a round's answer says that it found nothing: by its first words, whoever woke it. */
export function foundNothing(text) {
  const head = String(text || '').slice(0, 300);

  return SAID_NOTHING.test(head) && !SAID_DONE.test(head);
}
