#!/usr/bin/env node
// The page's script type-checked as it runs: put together from its parts (lib/page.mjs), each inline <script> of it
// checked by TypeScript as a script of the page (checkJs, the DOM's types, the globals in public/page.d.ts), and every
// error told at the part and line it came from, as lint-page.mjs tells ESLint's. A part alone is no program: it uses
// what another declares. Exit 1 on an error. `npm run typecheck` runs it after `tsc` over the rest (tsconfig.json).
// TypeScript 7's compiler is native, asked over a pipe (`typescript/unstable/sync`): the scripts are handed to it as
// files of public/ that are on no disk, with a project of their own.
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { API, DiagnosticCategory } from 'typescript/unstable/sync';
import { assemblePage } from '../lib/page.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, 'public');
const CONFIG = join(DIR, 'tsconfig.page.json');
const GLOBALS = join(DIR, 'page.d.ts');

const OPTIONS = {
  allowJs: true,
  checkJs: true,
  noEmit: true,
  target: 'ES2024',
  lib: ['ES2024', 'DOM', 'DOM.Iterable'],
  module: 'preserve', // a script, not a module: `import()` in page.d.ts only names the vendored packages' types
  moduleResolution: 'bundler',
  skipLibCheck: true,
  strict: false,
  types: [],
};

const { html, where } = assemblePage();

/** Each inline script: its text, said to be a file of public/, and the page's line and column it starts at. */
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match, index) => {
  const from = match.index + '<script>'.length;

  return {
    file: join(DIR, `page-${index + 1}.js`),
    text: match[1],
    line0: html.slice(0, from).split('\n').length,
    col0: from - html.lastIndexOf('\n', from - 1) - 1,
  };
});

const files = new Map(scripts.map(script => [script.file, script.text]));

files.set(
  CONFIG,
  JSON.stringify({ compilerOptions: OPTIONS, files: [...scripts.map(script => script.file), GLOBALS] }),
);

/** Where an offset of a script is: the part's file, line and column. */
function place(script, offset) {
  const before = script.text.slice(0, offset).split('\n');
  const line = before.length;
  const at = where(script.line0 + line - 1);

  return {
    file: relative(process.cwd(), at.file),
    line: at.line,
    column: (line === 1 ? script.col0 : 0) + before.at(-1).length + 1,
  };
}

/** A diagnostic's text and the chain under it, each link a line deeper. */
const said = (diagnostic, depth = 0) =>
  [
    `${'  '.repeat(depth)}${diagnostic.text}`,
    ...(diagnostic.messageChain || []).map(link => said(link, depth + 1)),
  ].join('\n');

const api = new API({
  cwd: ROOT,
  fs: {
    // anything else is read from the disk (undefined: the real file system's answer)
    readFile: file => files.get(file),
    fileExists: file => (files.has(file) ? true : undefined),
  },
});

const found = [];

try {
  const snapshot = api.updateSnapshot({ openProjects: [CONFIG] });
  const { program } = snapshot.getProject(CONFIG);

  const diagnostics = [
    ...program.getConfigFileParsingDiagnostics(),
    ...program.getProgramDiagnostics(),
    ...program.getGlobalDiagnostics(),
    ...program.getSyntacticDiagnostics(),
    ...program.getSemanticDiagnostics(),
  ];

  for (const diagnostic of diagnostics) {
    const script = scripts.find(candidate => candidate.file === diagnostic.fileName);

    // the globals' own file, or none: told by its own lines
    const at = script
      ? place(script, diagnostic.pos)
      : diagnostic.fileName
        ? {
            file: relative(process.cwd(), diagnostic.fileName),
            ...lineOf(readFileSync(diagnostic.fileName, 'utf8'), diagnostic.pos),
          }
        : { file: 'public/index.html', line: 1, column: 1 };

    found.push({
      ...at,
      code: diagnostic.code,
      error: diagnostic.category === DiagnosticCategory.Error,
      text: said(diagnostic),
    });
  }
} finally {
  api.close();
}

/** The line and column of an offset of a file's text. */
function lineOf(text, offset) {
  const before = text.slice(0, offset).split('\n');

  return { line: before.length, column: before.at(-1).length + 1 };
}

found.sort(
  (left, right) => left.file.localeCompare(right.file) || left.line - right.line || left.column - right.column,
);

for (const problem of found) {
  console.log(
    `${problem.file}:${problem.line}:${problem.column}  ${problem.error ? 'error' : 'warning'} TS${problem.code}  ${problem.text}`,
  );
}

const errors = found.filter(problem => problem.error).length;

if (found.length) {
  console.log(
    `\n${errors} error${errors === 1 ? '' : 's'}, ${found.length - errors} warning${found.length - errors === 1 ? '' : 's'} in the page's script's types`,
  );
}

process.exit(errors ? 1 : 0);
