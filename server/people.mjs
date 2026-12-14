// The people a chat's icon can be (2026-12-14): `@login` in its look (chatLooks), worn as their GitHub face. The page
// offers those on the chats' PRs, which it has; anyone else is asked of GitHub as `@…` is typed in the popover, in one
// call with gh's token: whoever has that login, an organization too, and the people of the chat's repos and the board's
// busiest whose login or name it finds. Whom it found is kept while the server runs, so a pick asks nothing again.
import { ghRest } from './chat.mjs';
import { prMatch } from './prs/mentions.mjs';
import { prStatus } from './prs/status.mjs';
import { ghRepoOf } from './repos.mjs';
import { sessions } from './state.mjs';

const ASK_REPOS = 4; // the repos whose people one call looks among
const ASK_EACH = 9; // and how many of each: a row of the popover

const LOGIN = /^[a-z\d][\w-]{0,38}$/i; // an Enterprise account's has an underscore
const FACE = /^(?:https:\/\/avatars\.githubusercontent\.com\/|data:image\/)/; // what the page's policy lets it draw

/** @typedef {{ login: string, name: string | null, face: string | null }} Person */
/** @type {Map<string, Person>} a login in lower case → who GitHub said it is */
const found = new Map();

/** The login an icon names (`@ana`), or null: an icon is else an emoji or a character, `@` alone too. */
export const iconLogin = icon => (icon[0] === '@' && LOGIN.test(icon.slice(1)) ? icon.slice(1) : null);

/** `owner/name` of the chat's own repo and its PRs', then of the PRs most chats have, ASK_REPOS at most. */
function reposFor(session) {
  const prRepos = chat =>
    chat.prs
      .map(pr => prMatch(pr.url))
      .filter(Boolean)
      .map(match => `${match[1]}/${match[2]}`);

  const own = ghRepoOf(session.cwd);
  const chats = new Map();

  for (const chat of sessions.values()) {
    for (const repo of new Set(prRepos(chat))) chats.set(repo, (chats.get(repo) || 0) + 1);
  }

  const busiest = [...chats].sort((left, right) => right[1] - left[1]).map(([repo]) => repo);

  return [...new Set([...(own ? [`${own.owner}/${own.name}`] : []), ...prRepos(session), ...busiest])].slice(
    0,
    ASK_REPOS,
  );
}

/** Ask GitHub who `words` is: the account of that login first, then the people of `repos` it finds by login or name. */
async function askPeople(words, repos) {
  const person = 'login avatarUrl(size: 48)';
  const vars = {};
  const parts = [];

  if (LOGIN.test(words)) {
    vars.login = words;
    parts.push(`who: repositoryOwner(login: $login) { ${person} ... on User { name } ... on Organization { name } }`);
  }

  repos.forEach((repo, index) => {
    vars.words = words;
    [vars[`owner${index}`], vars[`name${index}`]] = repo.split('/');

    parts.push(
      `in${index}: repository(owner: $owner${index}, name: $name${index}) { mentionableUsers(first: ${ASK_EACH}, query: $words) { nodes { ${person} name } } }`,
    );
  });

  if (!parts.length) return [];

  const types = Object.keys(vars).map(name => `$${name}: String!`);

  const { data } = await ghRest('POST', '/graphql', {
    query: `query(${types}) { ${parts.join(' ')} }`,
    variables: vars,
  });

  // a repo this login cannot see is an error beside the rest of the answer; no answer at all is a failure
  if (!data?.data) throw new Error(`GitHub: ${data?.errors?.[0]?.message || 'no answer'}`);
  const { who, ...rest } = data.data;
  const people = new Map();

  for (const node of [who, ...Object.values(rest).flatMap(repo => repo?.mentionableUsers?.nodes || [])]) {
    if (!node?.login) continue;
    const key = node.login.toLowerCase();

    if (people.has(key)) continue;

    people.set(key, {
      login: node.login,
      name: node.name || null,
      face: FACE.test(node.avatarUrl || '') ? node.avatarUrl : null,
    });

    found.set(key, people.get(key));
  }

  return [...people.values()];
}

/** The people GitHub finds for what was typed after the `@` in a chat's popover. */
export const findPeople = (session, words) => askPeople(words, reposFor(session));

/** Who a login is: as GitHub said it, else as the chats' PRs have them, else asked now; null when GitHub has no such
 *  account. */
export async function personOf(login) {
  const key = login.toLowerCase();

  if (found.has(key)) return found.get(key);

  for (const session of sessions.values()) {
    for (const pr of session.prs) {
      for (const person of prStatus.get(pr.url)?.people || []) {
        if (person.login.toLowerCase() === key && FACE.test(person.avatar || '')) {
          return { login: person.login, name: null, face: person.avatar };
        }
      }
    }
  }

  return (await askPeople(login, []))[0] || null;
}
