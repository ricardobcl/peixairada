// What a yes to a chat's question would send on GitHub (2026-12-24), for a standing yes to answer it (standing.mjs): the
// kinds the outbox knows (`changes` · `comment` · `approve` · `push`) and the PR the question names. Pure, and strict: the
// question is taken apart at its commas and its ands, and each part has to be one of the few things a standing yes is
// given for, in words this file knows. A part it does not, a condition, a doubt in the words before it, two verdicts,
// several PRs: null, and the chat asks you as ever. Nothing here reads a merge or a Slack message as anything but a no.
// A push is of the PR's own work to the PR's own branch: another branch by its name, a tag, a flag, a command that says
// more than the push are each a no. What stands in backticks is read for that as the rest is.

const OPENER =
  /^(?:(?:so|ok|okay|still open|now)[,:]?\s+)?(?:do you want me to|would you like me to|want me to|should i|shall i|(?:ok|okay|ready) (?:for me )?to|can i|may i)\s+/i;

// a yes that hangs on something is not a plain one
const HINGES =
  /\b(?:or|if|unless|instead|once|after|before|until|when|while|even|anyway|without|except|despite|rather|but|though|as well as)\b/i;

// …nor one that reaches further than the PR, whatever else it says
const BEYOND =
  /\b(?:merg\w+|slack|dms?|messag\w+|channel|group chat|e-?mail\w*|deploy\w*|releas\w+|tags?|publish\w*|delet\w+|remov\w+|drop\w*|clos(?:e|ing)|open(?:ing)?|jira|tickets?|confluence|notion|prod(?:uction)?|staging|sandbox|environments?|envs?|draft|ready for review|re-?request\w*|ask\w*|tell\w*|ping\w*|revert\w*|skip\w*|disabl\w+|bypass\w*|no-verify)\b/i;

const FLAG = /(?<![\w-])--?(?!force(?:-with-lease|-if-includes)?(?![\w-]))[a-z]/i; // none but a force-push's own

// a doubt said just before the question
const DOUBT =
  /\b(?:merg\w+|not sure|unsure|risk\w*|careful|warn\w*|however|although|caveat|fail\w*|red|pending|still running|broken|breaks?|unverified|not (?:been )?(?:tested|run|checked|verified|green)|couldn[’']t|can[’']t|conflicts?|blocked|your call|up to you)\b/i;

const MANY = /\b(?:both|all|each|every|approvals|reviews|prs|pull requests|them)\b/i;
const MAIN = /(?<!\bonto\s+(?:origin\/)?)\b(?:main|master|develop)\b/i; // a rebase onto it is what a rebase is
const CHANNEL = /(?:^|\s)#[a-z]/i;

// "in the thread" may be Slack's: a comment alone goes only where the words say GitHub
const ON_GITHUB = /\b(?:prs?|pull request|review|inline|copilot)\b|#\d|\bLINK\b/i;

const NOUN =
  /^(?:with\s+)?(?:the|its|those|these|this|that|your|my|an?|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:[\w’'-]+\s+){0,3}?(?:approval|comments?|repl(?:y|ies)|notes?|body|text|threads?|review|points?|commits?)\b/i;

// what is asked besides, further up in the reply: a yes would answer it too
const ASKS_TOO =
  /\b(?:do you want|would you like|want me to|should i|shall i|can i|may i|ok(?:ay)? (?:for me )?to|(?:let me know|tell me) (?:if|whether|which|what)|your call|up to you)\b/i;

// CI not green, wherever the reply says it: no approval goes by itself then
const CI_RED =
  /\b(?:ci|checks?|builds?|pipeline)\b[^.,;!?\n]{0,40}\b(?:red|fail(?:s|ed|ing)|broken)\b|\b(?:red|fail(?:ed|ing)|broken) (?:ci|checks?|builds?|pipeline)\b/i;

// a branch that is everybody's, wherever the reply says it: "push it" may mean there
const SHARED_BRANCH =
  /\b(?:environments?|releases?|hotfix)\/|\bno-verify\b|\b(?:to|on|into)\s+[`“"]?(?:origin\/)?(?:main|master|develop|staging|production)\b|\bHEAD:/i;

// a branch by a name: not known to be the PR's
const NAMED_BRANCH =
  /(?<!\b(?:the|this|that|its|your|my|same|own|feature|pr|request|pr[’']s|request[’']s)\s+)\bbranch(?:es)?\b|\bbranch\s+(?:NAME|called|named)\b/i;

// what "approve it" may mean but a PR
const NOT_PR = /\b(?:plan|command|workflow|payment|transaction|order|invoice|contract)\b/i;

// a PR as a question names it: "#12", "widgets#12", "ana’s PR", "backend 19028"
const PR = String.raw`(?:(?:(?:the|this|that|your|my|[\w.-]+[’']s)\s+)?(?:(?:[\w.-]+\s+)?(?:pr|pull request)\b(?:\s+#?\d+)?|[\w./-]*#\d+)|(?!(?:run|job|plan|payment|transaction|order|invoice)\b)[\w.-]+\s+\d{3,}|LINK)`;

const NAMES_PR = new RegExp(PR, 'i');

const ITS_BRANCH = String.raw`(?:${PR}|(?:the|this|that|its|your|my)\s+(?:(?:same|own|feature)\s+)*branch\b|github\b)`;

const APPROVES = new RegExp(
  String.raw`^(?:re-?)?approv(?:e|ing)(?:\s+(?:(?:this|that) one|it|this|that|${PR}))?(?:\s+(?:now|again|as is|as you|for you|on github))*(?:\s+with\b.*)?$`,
  'i',
);

const PUSHES = /^(?:(?:force-)?push(?:ing)?|commit(?:ting)?|amend(?:ing)?|rebas(?:e|ing)|squash(?:ing)?)\b/i;

// what a push is of, after its verb: the PR, "it", "the two fixes"…
const ITS_WORK = new RegExp(
  String.raw`^(?:${PR}|(?:it|this|that|these|those)\b|(?:the|this|that|these|those|its|your|my)\s+(?:[^\s,]+\s+){0,3}?(?:branch|commits?|fix(?:es|ups?)?|changes?|edits?|updates?|work|rebase|corrections?|points?|tests?|patch|result)\b|(?:to|on|with|as|now|again)\b)`,
  'i',
);

const ELSEWHERE = new RegExp(
  String.raw`\b(?:to|into|onto|on|over|from|at|against)\b(?!\s+(?:top\b|${ITS_BRANCH}))`,
  'i',
);

const REBASED = /\b(?:onto|on top of)\s+(?:origin\/)?(?:main|master|develop)\b/i;
const SQUASHED = /\binto\s+(?:one|a single|the \w+)(?:\s+commit)?\b/i;

const THREADS = /\b(?:threads?|comments?|conversations?|them|it)\b/i;

/** The verdict a review goes with, by these words: null for none, or two of them. */
function verdictIn(words) {
  const found = [
    /\bapprov(?:e|al|ing)\b/i.test(words) && 'approve',
    /\brequest(?:s|ing|ed)?[- ]changes\b|\bchanges requested\b/i.test(words) && 'changes',
    /\b(?:as an?|just an?|a plain) comment\b|\bcomment(?:-only)? review\b/i.test(words) && 'comment',
  ].filter(Boolean);

  return found.length === 1 ? /** @type {string} */ (found[0]) : null;
}

/** A review's own word for its verdict, on a line for it: "Verdict: request changes". */
const verdictLine = reply =>
  verdictIn(/^[\s*_#>-]*(?:verdict|decision|review event)[*_]*\s*[:—–-]\s*([^\n]{1,80})/im.exec(reply)?.[1] || '');

/** Whether a push, a commit or a rebase is of the PR's own work, and goes to its branch, by these words. */
function onItsBranch(part) {
  const [verb] = PUSHES.exec(part);

  const rest = part
    .slice(verb.length)
    .replace(/^rebas/i.test(verb) ? REBASED : /^squash/i.test(verb) ? SQUASHED : '', '')
    .trim();

  if (/\bNAME\b|\bhooks?\b|\b(?:directly|straight)\b/i.test(rest) || ELSEWHERE.test(rest)) return false;
  return !rest || ITS_WORK.test(rest);
}

// a fix said to go to something with a name, which may be another branch: "apply it to `x`", "update `x`"
const FIX_ELSEWHERE = new RegExp(
  String.raw`\b(?:to|on|onto|into|from)\s+(?:the\s+)?(?:NAME\b|[\w.-]+\/(?!\S*\.[a-z]))|^appl.*\b(?:to|on)\b(?!\s+(?:(?:the|this|that|these|those|its|your|my|both)\b|${PR}))|^updat(?:e|ing)\s+(?!(?:it|this|that|these|those|the|its|your|my|an?|FILE)\b|${PR})`,
  'i',
);

// what a fix on its way to a push may be of: the PR's code and its words, nothing that runs or lies elsewhere
const WORK =
  '(?:fix(?:es|ups?)?|changes?|edits?|updates?|corrections?|tweaks?|tests?|specs?|assertions?|comments?|points?|nits?|findings?|suggestions?|typos?|imports?|conflicts?|lint(?:ing)?|formatting|typ(?:es?|ings?)|wording|docs?|snapshots?|fixtures?|mocks?|lockfile|renam(?:es?|ing)|refactor(?:ing)?|names?|fields?|functions?|methods?|class(?:es)?|lines?|files?|calls?|checks?|guards?|conditions?|variables?|constants?|helpers?|parameters?|arguments?|errors?|bugs?|warnings?|regex|patch|same|FILE)';

const ITS_FIX = new RegExp(
  String.raw`^\w+\s+(?:(?:it|this|that|these|those)(?=$|\s+(?:in|on|to|for|as|now|first|here|too)\b)|(?:[^\s,]+\s+){0,4}?${WORK}\b)`,
  'i',
);

const FIX_PLACE = new RegExp(
  String.raw`\b(?:to|into|onto|on|over|from|at|against)\b(?!\s+(?:${ITS_BRANCH}|(?:[^\s,]+\s+){0,3}?${WORK}\b))`,
  'i',
);

const RUNS_ELSEWHERE =
  /\b(?:migrat\w+|databases?|db|tables?|clusters?|kubectl|terraform|helm|servers?|vault|payouts?|payments?|transfers?|balances?|accounts?|users?|permissions?|access|public|private|visibility)\b/i;

const SECRET = /\b(?:secrets?|passwords?|credentials?|keys?|tokens?)\b/i;

// what stands in backticks: a command is a push and nothing more, or it is not read
const OWN_PUSH = /^git (?:push|commit)(?: (?:--force|--force-with-lease|--force-if-includes|--amend|--no-edit))*$/;

/** Code as the question is read with: a path, a flag and everybody's branches as they stand, a file or a call as FILE,
 *  any other as NAME — no word of the question, a field called merge, and maybe a branch's. A secret is said to be one. */
const codeSaid = code =>
  /^-|\/|^\.env\b/.test(code) || /^(?:main|master|develop|staging|production)$/i.test(code)
    ? code
    : /^[A-Z\d_]*(?:KEY|TOKEN|SECRET|PASSWORD)S?$|\.(?:pem|key)$/.test(code)
      ? 'a secret'
      : /\s|\.[a-z]\w*$|\)$/i.test(code)
        ? 'FILE'
        : 'NAME';

/** What one part of the question sends: a kind, '' for nothing by itself, null for what is not known. */
function partSends(part, question, reply) {
  if (/^(?:re-?)?approv(?:e|ing)\b/i.test(part)) return APPROVES.test(part) ? 'approve' : null;
  if (/^request(?:ing)? changes\b/i.test(part)) return 'changes';
  if (/^(?:repl(?:y|ying)|respond(?:ing)?|comment(?:ing)?(?! out\b))\b/i.test(part)) return 'comment';

  if (/^resolv(?:e|ing)\b/i.test(part)) {
    if (FIX_ELSEWHERE.test(part)) return null;
    return /\bconflicts?\b/i.test(part) ? 'push' : THREADS.test(part) ? 'threads' : null;
  }

  if (PUSHES.test(part)) return onItsBranch(part) ? 'push' : null;

  if (/^(?:post|submit|leav)(?:e|ing)?\b/i.test(part)) {
    // a review: its verdict as the question has it, else as the reply says it on a line of its own
    if (/\breview\b/i.test(part)) {
      return verdictIn(question) || (/approv|request|comment/i.test(question) ? null : verdictLine(reply));
    }

    if (/\bapproval\b/i.test(part)) return NOT_PR.test(part) ? null : 'approve';
    return /\b(?:comments?|repl(?:y|ies)|notes?)\b/i.test(part) ? 'comment' : null;
  }

  // a fix it described, on its way to being pushed: said together with the push, never by itself
  if (
    /^(?:mak(?:e|ing)|fix(?:ing)?|appl(?:y|ying)|add(?:ing)?|updat(?:e|ing)|address(?:ing)?|fold(?:ing)?|do(?:ing)?)\b/i.test(
      part,
    )
  ) {
    const its = ITS_FIX.test(part) && !FIX_PLACE.test(part) && !RUNS_ELSEWHERE.test(part);

    return its && !FIX_ELSEWHERE.test(part) ? 'fix' : null;
  }

  return NOUN.test(part) ? '' : null;
}

/**
 * What a yes would send, or null: `needs`, every kind of it, each one a standing yes has to cover.
 * @param {string} closing the reply's last paragraph, its question at the end (closingAsk)
 * @param {string} reply the whole of it, for the verdict of a review the question does not say
 * @returns {{ needs: string[], question: string } | null}
 */
export function asksToSend(closing, reply = '') {
  const [, before = '', question = ''] =
    /^([\s\S]*?(?:[.!:]\s+)?)([^.!?]*(?:\.(?=\S)[^.!?]*)*\?)["”'’)*_\s]*$/.exec(closing) || [];

  const code = [...question.matchAll(/`([^`]*)`/g)].map(match => match[1].trim());

  if (code.some(words => /\s/.test(words) && !OWN_PUSH.test(words))) return null;

  const said = question
    .replace(/`([^`]*)`/g, (_, words) => codeSaid(words.trim()))
    .replace(/https?:\/\/\S+/g, 'LINK')
    .trim();

  const asked = said.replace(OPENER, '').replace(/\?.*$/, '').trim();

  if (!asked || /[()[\]—–;]/.test(asked)) return null;
  if ([HINGES, BEYOND, FLAG, MANY, MAIN, NAMED_BRANCH, CHANNEL].some(no => no.test(said))) return null;
  if (DOUBT.test(before) || BEYOND.test(before) || before.includes('?')) return null;

  // the reply before its last paragraph: the words a PR is to be sent, in a quote or a block, are not asked of you
  const earlier = reply
    .replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, '')
    .replace(/^\s*>.*$/gm, '')
    .trim()
    .split(/\n\s*\n/)
    .slice(0, -1)
    .join('\n\n');

  if (ASKS_TOO.test(before) || ASKS_TOO.test(earlier)) return null;

  const parts = asked
    .split(/\s*[,:]\s*(?:and\s+|then\s+)*|\s+(?:and|then)\s+(?:then\s+)?/i)
    .map(part => part.trim())
    .filter(Boolean);

  const sends = parts.map(part => {
    const kind = partSends(part, said, reply);

    return /^(?:comment|fix|)$/.test(kind ?? '') && SECRET.test(part) ? null : kind;
  });

  if (sends.includes(null) || !sends[0]) return null;
  const kinds = new Set(sends.filter(Boolean));

  if (kinds.delete('fix') && !(kinds.has('push') && /\bpush/i.test(said))) return null;
  const verdict = ['approve', 'changes'].filter(kind => kinds.has(kind));

  if (verdict.length > 1) return null;
  if (verdict.length && NOT_PR.test(NAMES_PR.test(said) ? '' : `${before} ${said}`)) return null;
  if (kinds.has('approve') && (/\b(?:red|fail\w*|broken)\b/i.test(said) || CI_RED.test(earlier))) return null;
  if (kinds.has('push') && SHARED_BRANCH.test(`${earlier}\n${before}`)) return null;

  // the replies and the threads of a review go with it
  if (verdict.length) {
    kinds.delete('comment');
    kinds.delete('threads');
  } else if (kinds.delete('threads')) kinds.add('comment');

  if (kinds.has('comment') && !ON_GITHUB.test(said)) return null;

  return { needs: /** @type {string[]} */ ([...kinds]), question };
}
