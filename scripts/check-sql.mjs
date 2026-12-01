// The board's SQL is text written in the code, and every value goes in by `?` (2026-12-01, an audit for injection):
// `npm run check` fails a statement that could take text from elsewhere — a `stmt(…)` whose first argument is not a
// plain string literal (a variable, a concatenation, a template with `${…}`), a template with `${…}` handed to
// `.prepare(` or `.exec(`, and `.prepare(` outside server/db.mjs, which makes every statement through `stmt`.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['server', 'lib', 'server.mjs'];
const files = [];

const walk = path => {
  let entries;

  try {
    entries = readdirSync(path, { withFileTypes: true });
  } catch {
    if (path.endsWith('.mjs')) files.push(path);
    return;
  }

  for (const entry of entries) {
    const full = join(path, entry.name);

    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.mjs')) files.push(full);
  }
};

ROOTS.forEach(walk);

const problems = [];
const lineOf = (text, index) => text.slice(0, index).split('\n').length;

for (const file of files) {
  const text = readFileSync(file, 'utf8');

  // stmt( — its first argument a quoted string or a template with no ${…}, and nothing after it but `)` or `,`
  for (const call of text.matchAll(/(?<!function )\bstmt\(\s*/g)) {
    const rest = text.slice(call.index + call[0].length);
    const literal = /^(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\$]|\\.|\$(?!\{))*`)\s*,?\s*\)/.exec(rest);

    if (!literal) problems.push(`${file}:${lineOf(text, call.index)}: stmt() takes its SQL as a literal, values by ?`);
  }

  for (const call of text.matchAll(/\.(prepare|exec)\(\s*`(?:[^`\\]|\\.)*?\$\{/g)) {
    problems.push(`${file}:${lineOf(text, call.index)}: a template with \${…} handed to .${call[1]}(): bind it by ?`);
  }

  if (file !== join('server', 'db.mjs')) {
    for (const call of text.matchAll(/\.prepare\(/g)) {
      problems.push(`${file}:${lineOf(text, call.index)}: .prepare() outside server/db.mjs: make it through stmt()`);
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
