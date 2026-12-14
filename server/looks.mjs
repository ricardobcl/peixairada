// A chat's icon and colour as the board shows them (2026-12-11, round XXXIV). Its icon: its own, picked on the board
// (state's chatLooks; '' is none on purpose, and beats the rest); else an emoji its title starts with, taken off the
// title (renamed "🐛 Login loop" on the board, or by Claude Code's /rename); else, with Settings' Icons from titles on
// (autoIcons), the first that a word of its title calls for (WORDS). Its colour: its own, else what Claude Code's /color
// gave it (an `agent-color` line, folded into `promptColor`; the page holds the eight names' colours), else its
// project's. An icon of its own can be a person, `@login` (2026-12-14, server/people.mjs): the page draws their GitHub
// face, `face`; where only words go, an alert's title, it is the `@login`.
import { autoIcons, chatLooks } from './state.mjs';

/** Claude Code's /color names (2.1.345, measured in a lab): `default` lets go, any other name is refused there. */
export const PROMPT_COLORS = new Set(['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink']);

/** An emoji, then a blank, then words: the title's own icon. An emoji alone stays the title. */
const LEAD = /^(\p{RGI_Emoji})\s+(?=\S)/v;

// A title's words → the emoji each calls for: what a chat is about at work. A general emoji keyword list guessed wrong
// half the time on this Mac's titles (from → 😤, service → 🐕‍🦺); this one matched 133 of the 202 titles of a month.
// prettier-ignore
const WORDS = {
  fix: '🩹', bug: '🐛', crash: '💥', broken: '💔', flaky: '🎲', flake: '🎲', test: '🧪', spec: '🧪', e2e: '🧪',
  deploy: '🚀', release: '🏷️', version: '🏷️', ship: '🚢', review: '👀', refactor: '🧹', cleanup: '🧹', clean: '🧹',
  tidy: '🧹', simplify: '🧹', lint: '🧹', doc: '📝', docs: '📝', readme: '📝', note: '📝', write: '✍️',
  changelog: '📜', security: '🔒', secure: '🔒', auth: '🔑', login: '🔑', token: '🔑', key: '🔑', permission: '🛂',
  perf: '⚡', performance: '⚡', slow: '🐢', fast: '⚡', speed: '⚡', cache: '🗃️', memory: '🧠', leak: '💧',
  migrate: '📦', migration: '📦', upgrade: '⬆️', bump: '⬆️', update: '🔄', sync: '🔄', dependency: '📦', deps: '📦',
  npm: '📦', ci: '🤖', pipeline: '🚦', build: '🏗️', workflow: '🔁', cron: '⏰', job: '⚙️', queue: '📬', design: '🎨',
  ui: '🎨', ux: '🎨', css: '🎨', theme: '🎨', color: '🎨', colour: '🎨', icon: '🖼️', emoji: '😀', animation: '🎞️',
  motion: '🎞️', layout: '📐', mobile: '📱', phone: '📱', investigate: '🔍', debug: '🔍', research: '🔍', why: '🤔',
  explore: '🧭', study: '🔬', spike: '🔬', plan: '🗺️', roadmap: '🗺️', idea: '💡', proposal: '💡', add: '➕', new: '✨',
  feature: '✨', remove: '🗑️', delete: '🗑️', drop: '🗑️', merge: '🔀', branch: '🌿', rebase: '🔀', pr: '🔀', commit: '📌',
  git: '🌿', conflict: '⚔️', api: '🔌', endpoint: '🔌', grpc: '🔌', webhook: '🪝', hook: '🪝', db: '🗄️', sql: '🗄️',
  database: '🗄️', query: '🗄️', schema: '🧬', money: '💰', payment: '💳', card: '💳', price: '🏷️', fee: '💸',
  crypto: '🪙', wallet: '👛', bank: '🏦', ach: '🏦', balance: '⚖️', currency: '💱', email: '✉️', mail: '✉️',
  slack: '💬', chat: '💬', message: '💬', thread: '🧵', notification: '🔔', alert: '🚨', incident: '🚨', outage: '🚨',
  lunch: '🍽️', game: '🎮', drawer: '🗄️', terminal: '💻', shell: '🐚', hotkey: '⌨️', keyboard: '⌨️', config: '⚙️',
  setting: '⚙️', setup: '🛠️', install: '📥', docker: '🐳', k8s: '☸️', kube: '☸️', kubernetes: '☸️', cloud: '☁️',
  aws: '☁️', infra: '🏗️', jira: '🎫', ticket: '🎫', support: '🛟', user: '👤', customer: '👤', account: '👤',
  kyc: '🪪', identity: '🪪', log: '📜', metric: '📊', dashboard: '📊', chart: '📊', report: '📊', data: '📊',
  translate: '🌐', i18n: '🌐', locale: '🌐', date: '📅', time: '⏱️', timezone: '🌍', search: '🔎', filter: '🔎',
  agent: '🤖', claude: '🤖', prompt: '💭', skill: '🧰', plugin: '🧩', mcp: '🔌', link: '🔗', page: '📄', folder: '📁',
  check: '✅', book: '📕', picture: '🖼️', image: '🖼️', video: '🎬', delivery: '🚚', question: '❓', record: '⏺️',
  fish: '🐟', board: '📋', list: '📋', window: '🪟', tab: '🗂️', pane: '🪟', worktree: '🌳', loop: '🔁', retry: '🔁',
  refresh: '🔄', limit: '🚦', worker: '👷', checkout: '🛒', cart: '🛒', dark: '🌙', onboarding: '👋', welcome: '👋',
};

/** Up to `max` emoji the title's words call for, in its words' order, a plural found by its singular. */
export function iconHints(title, max = 8) {
  const hints = [];

  for (const word of String(title || '')
    .toLowerCase()
    .match(/[a-z0-9]+/g) || []) {
    const hint = WORDS[word] || (word.length > 3 && word.endsWith('s') ? WORDS[word.slice(0, -1)] : null);

    if (hint && !hints.includes(hint)) hints.push(hint);
    if (hints.length >= max) break;
  }

  return hints;
}

/** A chat's title in an alert: its icon first (2026-12-11, round XXXIV's P1), as the board shows it. */
export const namedTitle = sum => (sum.icon ? `${sum.icon} ${sum.title}` : sum.title);

/** The icon a chat wears, where it came from (own, none, title, auto or null), the face of a person it is, and its title,
 *  less an icon taken off it.
 *  @returns {{ icon: string | null, iconFrom: string | null, face?: string, title: string }} */
export function lookOf(session, title) {
  const { icon: own, face } = chatLooks[session.id] || {};

  if (typeof own === 'string') {
    return { icon: own || null, iconFrom: own ? 'own' : 'none', ...(face && { face }), title };
  }

  const lead = LEAD.exec(title || '');

  if (lead) return { icon: lead[1], iconFrom: 'title', title: title.slice(lead[0].length) };
  const auto = autoIcons ? iconHints(title, 1)[0] : null;

  return auto ? { icon: auto, iconFrom: 'auto', title } : { icon: null, iconFrom: null, title };
}
