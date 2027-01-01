// What 1.x keeps (2026-12-31, docs/GUIDE.md): each thing it promises, held here to the code, and the guide to this list, so
// neither goes without the other. The setup's keys, each with a value a 1.0 board takes: it comes out as it went in, its
// name and its shape; the plugin APIs 3 to 9; the environment variables of the guide's table, each read somewhere. What a
// version does with a newer one's keys is state.test.mjs' and config.test.mjs', a board of the last release opened by this
// one last-release.test.mjs'. A line here that has to go is 2.0's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { apiWhy } from '../lib/plugin-range.mjs';
import { cleanSetup } from '../server/setup.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const guide = readFileSync(`${ROOT}docs/GUIDE.md`, 'utf8');
const kept = /^## What 1\.x keeps\n([\s\S]*?)^## /m.exec(guide)?.[1] || '';
const names = text => [...text.matchAll(/`([^`]+)`/g)].map(([, name]) => name);

const SETUP = {
  roots: [{ dir: `${homedir()}/code`, org: 'acme' }],
  quick: 'widgets',
  projects: { widgets: { abbr: 'WDG', color: '#2f7fd8' } },
  jira: { site: 'https://acme.atlassian.net', email: 'me@acme.com' },
  chat: { repo: 'acme/chat' },
  colors: { accent: '#c96442', ground: '#1c1c1a' },
  icon: 'surface',
  prs: { opinion: true, model: 'haiku', review: 'acme-review' },
  slack: { open: 'side', watch: true },
  loops: [
    {
      id: 'outdated',
      name: 'Outdated',
      on: true,
      when: { cron: '0 9 * * 1' },
      do: 'shell',
      cmd: 'npm outdated',
      cwd: `${homedir()}/code/widgets`,
      land: 'home',
    },
  ],
  loopRules: { paused: true, usageLine: 80, quiet: { from: '22:00', to: '08:00' }, perDay: 5 },
  auto: { looks: { on: false }, always: [] },
  plugins: [{ dir: `${homedir()}/code/acme-tools` }],
  x: { 'acme-tools': { env: 'staging' } },
};

const VARIABLES =
  'PORT NOTIFY USAGE JIRA_API_TOKEN UNDO_CLOSE_MS DRAWER_IDLE_MS VSWEB_FRESH_MS CLAUDE_BIN GH_BIN CODE_BIN TASK_BIN CHROME CODESIGN_ID CLAUDE_DIR STATE_FILE CONFIG_FILE DB_FILE KEY_MODE'.split(
    ' ',
  );

test('what 1.x keeps: every key of the setup the guide names is taken as it is written', () => {
  const said = /\*\*Your setup file\*\*([\s\S]*?)\n- \*\*/.exec(kept)?.[1] || '';

  assert.deepEqual(
    names(said)
      .filter(name => name !== 'cards')
      .sort(),
    Object.keys(SETUP).sort(),
  );

  const { setup } = cleanSetup(SETUP);

  for (const [key, value] of Object.entries(SETUP)) assert.partialDeepStrictEqual(setup[key], value, key);
});

test('what 1.x keeps: a plugin written for API 3 to 9 loads', () => {
  assert.match(kept, /plugin API 3 to 9\b/);
  for (let api = 3; api <= 9; api++) assert.equal(apiWhy(api), null, `API ${api}`);
});

test('what 1.x keeps: every environment variable of the guide’s table is read', () => {
  const table = /<summary>Environment variables<\/summary>([\s\S]*?)<\/details>/.exec(guide)[1];

  const rows = [...table.matchAll(/^\| ((?:`[A-Z_]+`[ ·]*)+)\|/gm)].flatMap(([, first]) => names(first));

  assert.deepEqual(rows.sort(), VARIABLES.toSorted());

  const code = globSync(['server/**/*.mjs', 'lib/**/*.mjs', 'scripts/*.sh', 'mac/*.sh', 'mac/Sources/*.swift'], {
    cwd: ROOT,
  })
    .map(file => readFileSync(`${ROOT}${file}`, 'utf8'))
    .join('\n');

  for (const name of VARIABLES) {
    const bin = /^([A-Z]+)_BIN$/.exec(name)?.[1].toLowerCase(); // findBin's, `<NAME>_BIN`
    const read = bin ? `findBin\\('${bin}'` : `(?:env\\.|\\$\\{?)${name}\\b|\\[?['"]${name}['"]`;

    assert.match(code, new RegExp(read), `${name} is read`);
  }

  assert.match(code, /`\$\{name\.toUpperCase\(\)[^}]*\}_BIN`/);
});
