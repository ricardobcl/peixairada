#!/usr/bin/env node
// The tests' own static checks (2026-10-14), `npm run check`.
// **The environment**: server.mjs reads where its state lives as it is imported, so `npm test` preloads test/env.mjs,
// and a test file that imports server.mjs either imports ./env.mjs above it (a file run alone is the same) or sets
// STATE_FILE itself before a dynamic import of it.
// **No temp dir left behind**: a test or a scenario makes its folders with lib/testserver.mjs's tmpDir(), which removes
// each as the process exits — a bare mkdtempSync left some 280 in $TMPDIR in four days.
// **A terminal is read through peix.screen()** (ctx.screen): drawn on the GPU, none of its text is in the page, and a
// reader of xterm's `.xterm-rows` sees an empty one. Those that are about the DOM's own glyphs are on DOM_ROWS.
// **Every route is named**: each path server/http.mjs and its routes answer is written out in test/ or scripts/scenarios/,
// or is on DRIVEN below with the scenario that drives it through the page — by the path, whatever the method.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = path => readFileSync(join(ROOT, path), 'utf8');
const fails = [];

const npmTest = JSON.parse(read('package.json')).scripts?.test || '';

if (!/--import[= ]\.\/test\/env\.mjs\b/.test(npmTest)) {
  fails.push(
    `package.json: the test script does not preload ./test/env.mjs (node --import ./test/env.mjs --test …): ${npmTest}`,
  );
}

const files = ['test', 'scripts/scenarios', 'scripts/shell-checks'].flatMap(dir =>
  readdirSync(join(ROOT, dir))
    .filter(name => name.endsWith('.mjs'))
    .map(name => `${dir}/${name}`),
);

const DOM_ROWS = ['term-font', 'term-gpu', 'drawer-fit'].map(name => `scripts/scenarios/${name}.mjs`);

for (const file of files) {
  const text = read(file);

  if (/xterm-rows/.test(text) && !DOM_ROWS.includes(file)) {
    fails.push(
      `${file}: reads .xterm-rows — peix.screen(half) or ctx.screen(half), which the GPU's renderer answers too`,
    );
  }

  const at = re => {
    const match = re.exec(text);

    return match ? match.index : -1;
  };

  if (/\bmkdtempSync\b/.test(text)) {
    fails.push(`${file}: a bare mkdtempSync — tmpDir() from lib/testserver.mjs removes its folder on exit`);
  }

  if (!file.startsWith('test/')) continue;

  const env = at(/^import '\.\/env\.mjs';/m);
  const stat = at(/^import [^;]*from '\.\.\/server\.mjs';/m);
  const dyn = at(/import\('\.\.\/server\.mjs'\)/);
  const own = at(/process\.env\.STATE_FILE = /);

  if (stat >= 0 && !(env >= 0 && env < stat)) {
    fails.push(`${file}: imports ../server.mjs without import './env.mjs' above it`);
  }

  if (dyn >= 0 && !(env >= 0 && env < dyn) && !(own >= 0 && own < dyn)) {
    fails.push(`${file}: imports ../server.mjs before setting STATE_FILE or importing ./env.mjs`);
  }
}

// Routes no test writes out, each with what drives it through the page (a click, not a path): one a test names may come
// off, and one server.mjs no longer answers fails here.
const DRIVEN = {
  '/': 'lib/cdp.mjs', // the page itself: every scenario opens it
  '/vendor/:id': 'lib/cdp.mjs', // its scripts and styles, with it
  '/api/sessions/:id/drift': 'scripts/scenarios/branch-drift.mjs', // the branch's chip clicked
  '/api/sessions/:id/waive': 'scripts/scenarios/let-go.mjs', // ⌥-click on your move
  '/api/sessions/:id/unlink': 'scripts/scenarios/header-prs.mjs', // ⌥-click on a PR chip
  '/api/sessions/:id/changes': 'scripts/scenarios/changes-tab.mjs',
  '/api/sessions/:id/switch': 'scripts/scenarios/editor-branch.mjs', // Editor ▾'s Switch this folder…
  '/api/sessions/:id/lighten': 'scripts/scenarios/foot-heavy.mjs', // Compact, Review and Both at a heavy chat's foot
  '/api/worktrees': 'scripts/scenarios/editor-branch.mjs',
  '/api/worktrees/modules': 'scripts/scenarios/editor-branch.mjs', // Link node_modules
  '/api/worktrees/branch': 'scripts/scenarios/chat-worktree.mjs', // ⌥⌘N's new worktree
  '/api/worktrees/bases': 'scripts/scenarios/chat-worktree.mjs', // …and what its new branch starts from (2026-10-28)
};

/** A route's regex literal as a path: each group a `:id`. */
const asPath = src => {
  let out = '';
  let depth = 0;

  for (const char of src.replace(/\\\//g, '/')) {
    if (char === '(' && !depth++) out += ':id';
    else if (char === ')') depth--;
    else if (!depth) out += char;
  }

  return out;
};

// the routes: server/http.mjs and its route modules (2026-11-25: the HTTP section of server.mjs before)
const routeFiles = [
  'server/http.mjs',
  ...(existsSync(join(ROOT, 'server/routes'))
    ? readdirSync(join(ROOT, 'server/routes'))
        .filter(name => name.endsWith('.mjs'))
        .map(name => `server/routes/${name}`)
    : []),
];

const http = routeFiles.map(read).join('\n');

if (http.length < 1000) fails.push('server/http.mjs: the routes were not found');

const routes = new Set(
  [...http.matchAll(/\bpath === '(\/[^']*)'/g)]
    .map(match => match[1])
    .concat([...http.matchAll(/\bpath\.match\(\/\^(.+?)\$\/\)/g)].map(match => asPath(match[1]))),
);

const corpus = files.map(read).join('\n');
const esc = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const route of routes) {
  if (DRIVEN[route]) continue;

  const parts = route.slice(1).split(':id').map(esc);

  const named = new RegExp(
    `(?<=['"\`/])${parts.join('.{1,60}?')}${route.endsWith(':id') ? '[^\\s\'"`)]' : '(?![\\w/-])'}`,
  );

  if (!named.test(corpus)) {
    fails.push(
      `the server answers ${route}, which no test or scenario names: test it, or put it on DRIVEN (scripts/check-tests.mjs) with the scenario that drives it`,
    );
  }
}

for (const [route, by] of Object.entries(DRIVEN)) {
  if (!routes.has(route)) {
    fails.push(`scripts/check-tests.mjs: DRIVEN names ${route}, which the server no longer answers`);
  }

  if (!existsSync(join(ROOT, by))) {
    fails.push(`scripts/check-tests.mjs: DRIVEN's ${route} is driven by ${by}, which is not there`);
  }
}

if (fails.length) {
  console.error(fails.join('\n'));
  process.exit(1);
}

console.log(
  `${files.length} test and scenario files: their environment, their temp dirs; ${routes.size} routes, each named or driven`,
);
