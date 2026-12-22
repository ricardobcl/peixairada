#!/usr/bin/env node
// The editor's modules (public/js/plugin/editor.js), held to what their packages give: CodeMirror is a dozen small ES
// modules that import each other by name, and the page's import map (index.html) says where each name is — a copy in
// public/vendor/, its version in the address, since a vendored file is kept a day. So there is no bundler and nothing
// built to trust: each copy is the package's own file, byte for byte. Checked here: every name in the map is pinned in
// package.json at the version its address says, its copy is node_modules', whatever a copy imports is in the map, and no
// copy is left over. `--copy` puts them all there afresh, their licences too; the map is edited by hand.
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VENDOR = join(ROOT, 'public', 'vendor');
const MODULES = process.env.NM || join(ROOT, 'node_modules');
const page = readFileSync(join(ROOT, 'public', 'index.html'), 'utf8');
const pinned = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).devDependencies;
const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(page)?.[1] || '{}').imports || {};
const copy = process.argv.includes('--copy');
const bad = [];
const files = new Set();
const rights = new Set();
let terms = '';

/** The ES module a package gives a browser. */
function entry(name) {
  const said = JSON.parse(readFileSync(join(MODULES, name, 'package.json'), 'utf8'));
  let file = said.exports?.['.'] ?? said.exports;

  while (file && typeof file === 'object') file = file.import ?? file.default;
  return { file: join(MODULES, name, said.module || file || said.main), version: said.version };
}

for (const [name, url] of Object.entries(map)) {
  const [, file, version] = /^\/vendor\/(cm-[\w-]+\.js)\?([\w.-]+)$/.exec(url) || [];

  if (!file) {
    bad.push(`${name}: ${url} is not /vendor/cm-<file>.js?<version>`);
    continue;
  }

  files.add(file);

  const from = entry(name);

  if (pinned[name] !== version) bad.push(`${name}: package.json pins ${pinned[name]}, the import map says ${version}`);
  if (from.version !== version) bad.push(`${name}: node_modules has ${from.version} — npm install`);

  if (copy) {
    copyFileSync(from.file, join(VENDOR, file));
    const licence = readFileSync(join(MODULES, name, 'LICENSE'), 'utf8');

    rights.add(/^Copyright.*$/m.exec(licence)[0]);
    terms ||= licence.slice(licence.indexOf('Permission is hereby'));
  }

  const text = readFileSync(join(VENDOR, file), 'utf8');

  if (text !== readFileSync(from.file, 'utf8')) bad.push(`public/vendor/${file} differs from ${from.file}`);

  for (const [, wanted] of text.matchAll(/^(?:import|export)\b[^;'"]*?\bfrom ['"]([^'"]+)['"]/gm)) {
    if (!map[wanted]) bad.push(`${file} imports ${wanted}, which the import map does not name`);
  }
}

if (copy) {
  writeFileSync(
    join(VENDOR, 'cm-LICENSE.txt'),
    `The cm-*.js files here are ${Object.keys(map).join(', ')}, as published.\n\nMIT License\n\n${[...rights].join('\n')}\n\n${terms}`,
  );
}

for (const file of readdirSync(VENDOR)) {
  if (/^cm-.*\.js$/.test(file) && !files.has(file)) bad.push(`public/vendor/${file}: no name in the import map is it`);
}

for (const line of bad) console.error(line);
if (bad.length) process.exit(1);
console.log(`${files.size} modules of the editor, each its package's own`);
