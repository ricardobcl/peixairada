// What a yes to a chat's question would send on GitHub (2026-12-24), for a standing yes to answer it (standing.mjs): the
// kinds the outbox knows (`changes` · `comment` · `approve` · `push`) and the PR the question names. Pure, and strict: the
// question is taken apart at its commas and its ands, and each part has to be one of the few things a standing yes is
// given for, in words this file knows. A part it does not, a condition, a doubt in the words before it, two verdicts,
// several PRs: null, and the chat asks you as ever. Nothing here reads a merge or a Slack message as anything but a no.

const OPENER =
  /^(?:(?:so|ok|okay|still open|now)[,:]?\s+)?(?:do you want me to|would you like me to|want me to|should i|shall i|(?:ok|okay|ready) (?:for me )?to|can i|may i)\s+/i;

// a yes that hangs on something is not a plain one
const HINGES =
  /\b(?:or|if|unless|instead|once|after|before|until|when|while|even|anyway|without|except|despite|rather|but|though|as well as)\b/i;

// …nor one that reaches further than the PR, whatever else it says
const BEYOND =
  /\b(?:merg\w+|slack|dms?|messag\w+|channel|group chat|e-?mail\w*|deploy\w*|releas\w+|tag|publish\w*|delet\w+|remov\w+|drop\w*|clos(?:e|ing)|open(?:ing)?|jira|tickets?|confluence|notion|prod(?:uction)?|sandbox|environments?|draft|ready for review|re-?request\w*|ask\w*|tell\w*|ping\w*|revert\w*|skip\w*|disabl\w+|bypass\w*|--?no-verify)\b/i;

// a doubt said just before the question
const DOUBT =
  /\b(?:merg\w+|not sure|unsure|risk\w*|careful|warn\w*|however|although|caveat|fail(?:s|ed|ing|ure)?|broken|breaks?|unverified|not (?:been )?(?:tested|run|checked|verified)|couldn[’']t|can[’']t|conflicts?|blocked|your call|up to you)\b/i;

const MANY = /\b(?:both|all|each|every|approvals|reviews|prs|pull requests|them)\b/i;
const MAIN = /(?<!\bonto\s+(?:origin\/)?)\b(?:main|master)\b/i; // a rebase onto it is what a rebase is
const CHANNEL = /(?:^|\s)#[a-z]/i;

// "in the thread" may be Slack's: a comment alone goes only where the words say GitHub
const ON_GITHUB = /\b(?:prs?|pull request|review|inline|copilot)\b|#\d|\bLINK\b/i;

const NOUN =
  /^(?:with\s+)?(?:the|its|those|these|this|that|your|my|an?|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:[\w’'-]+\s+){0,3}?(?:approval|comments?|repl(?:y|ies)|notes?|body|text|threads?|review|points?|commits?)\b/i;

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

/** What one part of the question sends: a kind, '' for nothing by itself, null for what is not known. */
function partSends(part, question, reply) {
  if (/^(?:re-?)?approv(?:e|ing)\b/i.test(part)) return 'approve';
  if (/^request(?:ing)? changes\b/i.test(part)) return 'changes';
  if (/^(?:repl(?:y|ying)|respond(?:ing)?|comment(?:ing)?)\b/i.test(part)) return 'comment';

  if (/^resolv(?:e|ing)\b/i.test(part)) {
    return /\bconflicts?\b/i.test(part) ? 'push' : THREADS.test(part) ? 'threads' : null;
  }

  if (/^(?:(?:force-)?push(?:ing)?|commit(?:ting)?|amend(?:ing)?|rebas(?:e|ing)|squash(?:ing)?)\b/i.test(part)) {
    return 'push';
  }

  if (/^(?:post|submit|leav)(?:e|ing)?\b/i.test(part)) {
    // a review: its verdict as the question has it, else as the reply says it on a line of its own
    if (/\breview\b/i.test(part)) {
      return verdictIn(question) || (/approv|request|comment/i.test(question) ? null : verdictLine(reply));
    }

    if (/\bapproval\b/i.test(part)) return 'approve';
    return /\b(?:comments?|repl(?:y|ies)|notes?)\b/i.test(part) ? 'comment' : null;
  }

  // a fix it described, on its way to being pushed: said together with the push, never by itself
  if (
    /^(?:mak(?:e|ing)|fix(?:ing)?|appl(?:y|ying)|add(?:ing)?|updat(?:e|ing)|address(?:ing)?|fold(?:ing)?|do(?:ing)?)\b/i.test(
      part,
    )
  ) {
    return 'fix';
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

  // names and code are no words of it — a field called merge — but a branch's that is everybody's
  const said = question
    .replace(/`(?:origin\/)?(main|master)`/g, '$1')
    .replace(/`[^`]*`/g, 'CODE')
    .replace(/https?:\/\/\S+/g, 'LINK')
    .trim();

  const asked = said.replace(OPENER, '').replace(/\?.*$/, '').trim();

  if (!asked || /[()[\]—–;]/.test(asked)) return null;
  if ([HINGES, BEYOND, MANY, MAIN, CHANNEL].some(no => no.test(said))) return null;
  if (DOUBT.test(before) || BEYOND.test(before) || before.includes('?')) return null;

  const parts = asked
    .split(/\s*[,:]\s*(?:and\s+|then\s+)*|\s+(?:and|then)\s+(?:then\s+)?/i)
    .map(part => part.trim())
    .filter(Boolean);

  const sends = parts.map(part => partSends(part, said, reply));

  if (sends.includes(null) || !sends[0]) return null;
  const kinds = new Set(sends.filter(Boolean));

  if (kinds.delete('fix') && !(kinds.has('push') && /\bpush/i.test(said))) return null;
  const verdict = ['approve', 'changes'].filter(kind => kinds.has(kind));

  if (verdict.length > 1) return null;

  // the replies and the threads of a review go with it
  if (verdict.length) {
    kinds.delete('comment');
    kinds.delete('threads');
  } else if (kinds.delete('threads')) kinds.add('comment');

  if (kinds.has('comment') && !ON_GITHUB.test(said)) return null;

  return { needs: /** @type {string[]} */ ([...kinds]), question };
}
