// What kubectl's own arguments do (2026-12-28, for kubectl.mjs): whether they change a cluster, which, and whether they
// move the current one. Pure; an argument the line does not say is, or holds, UNKNOWN.
import { UNKNOWN } from './shell.mjs';

const words = text => new Set(text.split(/\s+/));

const READS = words(
  `get describe logs log top explain api-resources api-versions cluster-info version config diff wait events port-forward
   proxy completion options help kustomize plugin krew ctx ns neat tree stern who-can view-secret get-all df-pv
   resource-capacity relay images blame`,
);

const CHANGES = words(
  `exec cp create apply delete patch edit scale autoscale expose label annotate drain cordon uncordon taint debug attach
   replace`,
);

/** @type {Record<string, RegExp>} which of a verb's ways only read, by the words after it */
const HALVES = {
  auth: /^(?:can-i|whoami)(?= |$)/,
  rollout: /^(?:status|history)(?= |$)/,
  apply: /^view-last-applied(?= |$)/,
  cnpg: /^(?:status|report|logs|version)(?= |$)/,
  argo: /^rollouts (?:get|list|status|version)(?= |$)/,
};

const LISTS = words('set label annotate'); // with --list they only say what is there

const VALUED =
  /^(?:-[nsvlfoc]|--(?:selector|filename|output|container|image|namespace|context|cluster|user|kubeconfig|server|token|as|as-group|as-uid|as-user-extra|certificate-authority|client-certificate|client-key|cache-dir|request-timeout|tls-server-name|profile|profile-output|log-flush-frequency|v|vmodule|username|password))$/;

const RUNS = /^(?:exec|run|debug)$/; // what is in their arguments may be another program's

/** kubectl's own arguments: its flags' clusters, and the words that are no flag. @param {string[]} args */
function readArgs(args) {
  const end = args.indexOf('--');
  const own = end < 0 ? args : args.slice(0, end); // past `--` is what runs in the pod
  /** @type {string[]} */
  const said = [];
  /** @type {string[] | null} */
  let clusters = null;
  let helps = false;

  for (let index = 0; index < own.length; index++) {
    const word = own[index];
    const inOne = /^--(?:context|cluster)=/.exec(word)?.[0].length;

    if (inOne) clusters = [...(clusters || []), word.slice(inOne)];
    else if (/^--(?:context|cluster)$/.test(word)) clusters = [...(clusters || []), own[++index] ?? UNKNOWN];
    else if (/^(?:-h|--help)$/.test(word)) {
      helps ||= said.length < 3 || !RUNS.test(said[0]);
    } // `exec x psql -h host`
    else if (VALUED.test(word)) index++;
    else if (!word.startsWith('-')) said.push(word);
  }

  // `kubectl $FLAGS get pods`: what the line does not say is taken for flags, where a verb that reads comes after it
  const known = said.findIndex(word => !word.includes(UNKNOWN));
  const from = known > 0 && (READS.has(said[known]) || said[known] in HALVES) ? known : 0;

  return {
    clusters,
    helps,
    said: said.slice(from),
    has: (/** @type {RegExp} */ flag) => own.some(word => flag.test(word)),
  };
}

/** What kubectl's arguments do: `reads`, `changes`, or `unsaid` with no verb, or one nobody names; and the clusters they
 *  name, '' for one the line does not say, null for none. @param {string[]} args */
export function whatDoes(args) {
  const { clusters, helps, said, has } = readArgs(args);
  const [verb] = said;

  const reads =
    helps ||
    has(/^--dry-run(?:=(?:client|server|true))?$/) ||
    READS.has(verb) ||
    HALVES[verb]?.test(said.slice(1, 3).join(' ')) ||
    (LISTS.has(verb) && has(/^--list(?:=true)?$/));

  return {
    does: reads ? 'reads' : !verb || verb.includes(UNKNOWN) ? 'unsaid' : 'changes',
    verb,
    // an address, whatever else it names
    clusters: has(/^(?:-s|--server)(?:=|$)/)
      ? ['']
      : clusters && clusters.map(each => (each.includes(UNKNOWN) ? '' : each)),
  };
}

/** The clusters kubectl's arguments would change: none for a read. @param {string[]} args @param {string[] | null} at */
export function kubectlChanges(args, at = null) {
  const { does, verb, clusters } = whatDoes(args);

  return does === 'reads' || !verb ? [] : clusters || at || [''];
}

/** Whether the arguments of a program nobody can name are kubectl's, and change something. @param {string[]} args */
export function looksLikeChange(args) {
  const { said, has } = readArgs(args);
  const [verb, half = ''] = said;

  if (verb === 'rollout') return /^(?:restart|undo|pause|resume)$/.test(half);
  if (verb === 'set') return /^(?:env|image|resources|selector|serviceaccount|sa|subject)$/.test(half);
  return CHANGES.has(verb) || (verb === 'run' && has(/^--image(?:=|$)/));
}

/** The cluster kubectl's arguments switch to: null for one not said, undefined where they switch to none.
 *  @param {string[]} args @returns {string[] | null | undefined} */
export function switchesTo(args) {
  const [verb, half, name] = readArgs(args).said;
  const to = (/** @type {string | undefined} */ cluster) => (cluster === undefined ? null : [cluster]);

  if (verb === 'ctx') return to(half);
  if (verb !== 'config') return undefined;
  if (/^use(?:-context)?$/.test(half)) return to(name);
  return /^(?:set|set-context|unset|delete-context)$/.test(half) ? null : undefined;
}
