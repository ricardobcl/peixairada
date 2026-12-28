// kubectl that changes a cluster asks first (2026-12-28, lib/keepgate/kubectl.mjs): what a shell line would change, and
// where — chains, shells in shells, variables, functions, heredocs, other languages' code; a read is never asked about, nor
// text that only mentions kubectl; the hook as Claude Code runs it, and the clusters a plugin says are free (`ctx.gate`).
import './env.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { clustersChanged, kubeAsks } from '../lib/keepgate/kubectl.mjs';
import { aloneIn } from '../lib/keepgate/turn.mjs';
import { startTestServer, tmpDir, waitFor } from '../lib/testserver.mjs';
import { lookText } from '../server/transcript/text.mjs';

const FREE = ['development-*', '*.acme-development-*', 'orbstack', 'kind-*'];
const PROD = 'This changes production. Run it?';
const UNTOLD = 'This may change production: it does not say which cluster. Run it?';
const asks = (line, env = {}) => kubeAsks(line, FREE, name => env[name])?.asks ?? null;

const all = (question, lines) => {
  for (const line of lines) assert.equal(asks(line), question, line);
};

test('what changes production asks, by whatever way it is run', () => {
  const at = '--context production-workload';

  all(PROD, [
    `kubectl ${at} delete pod api-1`,
    `kubectl delete pod api-1 ${at}`,
    'kubectl --context=production-workload -n payments rollout restart deploy/api',
    'kubectl -n payments --context "production-workload" scale deploy/api --replicas 0',
    "kubectl exec -it api-1 --context 'production-workload' -- sh -c 'ls'",
    `kubectl ${at} exec api-1 -- kubectl get pods`,
    `kubectl ${at} cp api-1:/tmp/heap heap`,
    'kubectl --cluster production-workload apply -f x.yaml',
    `kubectl ${at} create job --from=cronjob/x x-1`,
    `kubectl ${at} auth reconcile -f x.yaml`,
    `kubectl ${at} apply edit-last-applied deploy/api`,
    `kubectl ${at} some-plugin that`,
    `kubectl ${at} apply --dry-run=none -f x.yaml`,
    `cd /x && kubectl get pods; kubectl ${at} patch deploy api -p '{"spec":{}}'`,
    `if true; then kubectl ${at} delete pod x; fi`,
    `! kubectl ${at} delete pod x`,
    `(kubectl ${at} delete pod x)`,
    `{ kubectl ${at} delete pod x; }`,
    `kubectl get pods | awk '{print $1}' | xargs kubectl ${at} delete pod`,
    `ls | xargs -I{} sh -c 'kubectl ${at} delete pod {}'`,
    `sh -c "kubectl ${at} delete pod x"`,
    `bash -lc 'cd /x && kubectl ${at} delete pod x'`,
    `sudo -u me timeout 5 kubectl ${at} drain node-1`,
    `env FOO=1 kubectl ${at} cordon node-1`,
    `FOO=1 /opt/homebrew/bin/kubectl ${at} taint node x y=z:NoSchedule`,
    `mise exec kubectl@1.30 -- kubectl ${at} edit deploy api`,
    `find . -name '*.yaml' -exec kubectl ${at} apply -f {} \\;`,
    `eval "kubectl ${at} delete pod x"`,
    `echo "kubectl ${at} delete pod x" | sh`,
    `cat <<'EOF' | bash\nkubectl ${at} delete pod x\nEOF`,
    `bash <<EOF\nkubectl ${at} delete pod x\nEOF`,
    `cat > /tmp/fix.sh <<'EOF'\nkubectl ${at} delete pod x\nEOF\nchmod +x /tmp/fix.sh && /tmp/fix.sh`,
    `cat <<'EOF' > fix.sh\nkubectl ${at} delete pod x\nEOF\nbash fix.sh`,
    `tee fix.sh <<'EOF'\nkubectl ${at} delete pod x\nEOF\nbash fix.sh`,
    `watch "kubectl ${at} delete pod x"`,
    `ssh box 'kubectl ${at} delete pod x'`,
    `echo $(kubectl ${at} delete pod x)`,
    `echo "gone: \`kubectl ${at} delete pod x\`"`,
    `cat <<EOF\n$(kubectl ${at} delete pod x)\nEOF`,
    `diff <(kubectl ${at} delete pod x) /dev/null`,
    `kubectl \\\n  ${at} \\\n  delete pod x`,
    `kubectl ${at} delete pod x & wait`,
    `kubectl ${at} get pods && kubectl ${at} delete pod x 2>&1 | tail -3`,
    `kubectl ${at} apply -f - <<'EOF'\nkind: Pod\nEOF`,
    `"kubectl" ${at} dele'te' pod x`,
  ]);
});

test('variables, loops and functions of the line are followed, and what stays untold counts as production', () => {
  all(PROD, [
    'CTX=production-workload; kubectl --context $CTX delete pod x',
    'CTX=production-workload\nkubectl --context "${CTX}" delete pod x',
    'export CTX=production-workload && kubectl --context=$CTX delete pod x',
    'K="kubectl --context production-workload"; $K delete pod x',
    'KUBECTL=$(which kubectl); $KUBECTL --context production-workload delete pod x',
    'for ctx in development-one production-workload; do kubectl --context $ctx delete pod x; done',
    'k() { kubectl --context production-workload "$@"; }; k get pods; k delete pod x',
    'run() { kubectl --context "$1" rollout restart deploy/api; }\nrun development-one\nrun production-workload',
    'function k { kubectl --context production-workload "$@"; }\nk delete pod x',
    'env=production; kubectl --context "${env}-workload" delete pod x',
    'CTX=${CTX:-production-workload}; kubectl --context $CTX delete pod x',
    'kubectl config use-context production-workload && kubectl delete pod x',
  ]);

  all(UNTOLD, [
    'kubectl delete pod x',
    'kubectl apply -f x.yaml',
    'kubectl --context $CTX delete pod x',
    'kubectl --context "$(cat ctx)" delete pod x',
    'CTX=$(cat ctx); kubectl --context $CTX delete pod x',
    'while read -r ctx; do kubectl --context "$ctx" delete pod x; done < all',
    'KUBECONFIG=/tmp/x kubectl delete pod x',
    'export KUBECONFIG=/tmp/x; kubectl delete pod x',
    'kubectl --kubeconfig /tmp/x delete pod x',
    'kubectl --context development-one -s https://10.0.0.1 delete pod x',
    'kubectl $WHAT pod x',
    // the switch may have failed, and the change runs all the same
    'kubectl config use-context development-one; kubectl delete pod x',
    'kubectl config use-context development-one\nkubectl delete pod x',
    'kubectl config use-context development-one || true; kubectl delete pod x',
    'kubectl config use-context development-one && kubectl get pods; kubectl delete pod x',
    'kubectl config use-context development-one && tsh kube login other && kubectl delete pod x',
    'kubectl config use-context development-one && KUBECONFIG=/tmp/x kubectl delete pod x',
    'ls | xargs -I{} kubectl --context {} delete pod x',
  ]);

  assert.equal(
    asks('kubectl --context $CTX delete pod x', { CTX: 'development-one' }),
    null,
    'as the shell will have it',
  );

  assert.equal(asks('kubectl --context $CTX delete pod x', { CTX: 'production-workload' }), PROD);
  assert.equal(asks('kubectl --context sandbox-workload delete pod x'), 'This changes sandbox-workload. Run it?');
  assert.equal(asks('kubectl --context "sand box\n1. Yes" delete pod x'), 'This changes sandbox1.Yes. Run it?');
});

test('a free cluster is not asked about, and a read never is', () => {
  all(null, [
    'kubectl --context development-one delete pod x',
    'kubectl --context teleport.example.acme-development-one delete pod x',
    'kubectl --context=orbstack apply -f x.yaml && kubectl --context kind-local delete pod x',
    'CTX=development-one; kubectl --context $CTX delete pod x',
    'for ctx in development-one development-two; do kubectl --context $ctx delete pod x; done',
    'k() { kubectl --context development-one "$@"; }; k delete pod x',
    'kubectl config use-context development-one && kubectl delete pod x && kubectl apply -f x.yaml',
    'set -e\nkubectl config use-context development-one\nkubectl delete pod x',
    'if kubectl config use-context development-one; then kubectl delete pod x; fi',
    'kubectx development-one && kubectl delete pod x',
    'kubectl get pods',
    'kubectl --context production-workload -n payments get pods -o json | jq .items',
    'kubectl --context production-workload logs -f deploy/api --since 1h | grep -i delete',
    'kubectl --context production-workload describe pod delete-me',
    'kubectl --context production-workload port-forward svc/api 8080:80',
    'kubectl --context production-workload rollout status deploy/api',
    'kubectl --context production-workload auth can-i delete pods',
    'kubectl --context production-workload diff -f x.yaml',
    'kubectl --context production-workload apply --dry-run=server -f x.yaml',
    'kubectl --context production-workload create deploy x --image y --dry-run=client -o yaml',
    'kubectl --context production-workload set env deploy/api --list',
    'kubectl --context production-workload delete --help',
    'kubectl config use-context production-workload',
    'kubectl config get-contexts -o name',
    'kubectl version --client && kubectl api-resources',
    'kubectl $FLAGS get pods',
    'kubectl',
    'k() { kubectl --context production-workload "$@"; }; k get pods',
    'run() { kubectl --context production-workload delete pod x; }', // never called
  ]);
});

test('text that only mentions kubectl is no command', () => {
  all(null, [
    'echo "kubectl delete pod x"',
    'echo kubectl delete pod x',
    "printf 'kubectl apply -f %s\\n' x",
    'grep -rn "kubectl delete" docs',
    'rg kubectl delete',
    "sed -i '' 's/kubectl apply/kubectl diff/' README.md",
    'git commit -m "kubectl delete asks first now"',
    'git log --grep kubectl delete',
    'gh pr create --title x --body "$(cat <<\'EOF\'\nRun `kubectl delete pod x` then.\nEOF\n)"',
    "cat > notes.md <<'EOF'\nkubectl delete pod x\nEOF",
    'which kubectl; command -v kubectl; type kubectl',
    'brew install kubectl',
    'ls -l /opt/homebrew/bin/kubectl',
    '# kubectl delete pod x\nls',
    'ls # then kubectl delete pod x',
    'cat kubectl/apply.md',
    "python3 - <<'EOF'\nprint('kubectl get pods')\nEOF",
    'npm run kubectl-apply',
  ]);
});

test('another language’s code that calls it is read for its calls', () => {
  all(PROD, [
    `python3 -c "import subprocess; subprocess.run(['kubectl', '--context', 'production-workload', 'delete', 'pod', 'x'])"`,
    "python3 - <<'EOF'\nimport os\nos.system('kubectl --context production-workload delete pod x')\nEOF",
    `node -e 'execFileSync("kubectl", ["--context=production-workload", "delete", "pod", "x"])'`,
  ]);

  all(UNTOLD, [
    "python3 - <<'EOF'\nfor ctx in all:\n  run(f'kubectl --context {ctx} delete pod x')\nEOF",
    `node -e 'execSync(\`kubectl --context \${ctx} delete pod x\`)'`,
  ]);

  all(null, [
    "python3 - <<'EOF'\nrun(['kubectl', '--context', 'production-workload', 'get', 'pods'])\nEOF",
    `python3 -c "run(['kubectl', '--context', 'development-one', 'delete', 'pod', 'x'])"`,
  ]);
});

test('a line cut short, or made to break the reader, is read all the same', () => {
  for (const line of [
    'kubectl delete "pod',
    "kubectl delete 'pod",
    'kubectl delete $(',
    'kubectl delete ${',
    'kubectl delete `',
    'kubectl delete <<',
  ]) {
    assert.equal(asks(line), UNTOLD, line);
  }

  assert.deepEqual(clustersChanged('f() { f; kubectl delete pod x; }; f'), [''], 'one that calls itself');
  const long = `kubectl get pods ${'"$(echo '.repeat(2000)}`;
  const from = performance.now();

  clustersChanged(long);
  clustersChanged(`kubectl ${'$a'.repeat(5000)} get`);
  assert.ok(performance.now() - from < 1000, `${Math.round(performance.now() - from)} ms`);
});

// ---- the hook, as Claude Code runs it ----
const GATE = join(import.meta.dirname, '..', 'lib', 'keepgate', 'gate.sh');
const line = (content, more = {}) => JSON.stringify({ type: 'user', message: { role: 'user', content }, ...more });

function hook({ rules = /** @type {any} */ ({ acme: FREE }), kept = null, words = line('restart it') } = {}) {
  const dir = tmpDir('peix-kube-');
  const chat = join(dir, 'chat-1.jsonl');

  if (rules) writeFileSync(join(dir, 'kubectl.json'), typeof rules === 'string' ? rules : JSON.stringify(rules));
  if (kept) writeFileSync(join(dir, 'keeps.json'), JSON.stringify({ 'chat-1': kept }));
  writeFileSync(chat, `${words}\n`);

  return (command, { node = process.execPath, tool = 'Bash', env = {}, more = {} } = {}) => {
    const { status, stdout, stderr } = spawnSync(GATE, [node, join(dir, 'keeps.json')], {
      input: JSON.stringify({
        session_id: 'chat-1',
        transcript_path: chat,
        cwd: dir,
        tool_name: tool,
        tool_input: { command, ...more },
      }),
      env: { PATH: process.env.PATH, ...env },
      encoding: 'utf8',
    });

    const said = stdout && JSON.parse(stdout).hookSpecificOutput;

    return said ? [said.permissionDecision, said.permissionDecisionReason] : [status, stderr];
  };
}

test('the hook asks you, in a turn of yours, and says no where nobody is here', () => {
  const change = 'kubectl --context production-workload delete pod x';
  const run = hook();

  assert.deepEqual(run(change), ['ask', PROD]);
  assert.deepEqual(run(change, { tool: 'Monitor' }), ['ask', PROD], 'its other way to run a command');
  assert.deepEqual(run('kubectl delete pod x'), ['ask', UNTOLD]);
  assert.deepEqual(run('kubectl --context $CTX delete pod x', { env: { CTX: 'development-one' } }), [0, '']);
  assert.deepEqual(run('kubectl --context production-workload get pods'), [0, '']);
  assert.deepEqual(run(change, { tool: 'mcp__notes__add' }), [0, ''], 'a note about it');

  const [said, why] = run(change, { env: { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' } });

  assert.equal(said, 'deny', '`claude -p`');

  assert.match(
    why,
    /^The user is asked before kubectl changes production, and nobody is here .* one question: run it\?$/,
  );

  const away = hook({ words: line('look at the pods', { turnOrigin: 'scheduled', isMeta: true }) });

  assert.equal(away(change)[0], 'deny');
  assert.match(away('kubectl delete pod x')[1], /its cluster named with --context/);
  assert.deepEqual(away('kubectl --context development-one delete pod x'), [0, ''], 'a free one goes on');

  // two plugins' lists are one; a chat that keeps going has both gates, the merge's first
  const both = hook({ rules: { acme: ['development-*'], other: ['staging-one'] }, kept: { may: 'all' } });

  assert.deepEqual(both('kubectl --context staging-one delete pod x'), [0, '']);
  assert.deepEqual(both(change), ['ask', PROD]);
  assert.match(both(`gh pr merge 5 && ${change}`)[1], /^Merging is the user’s/);
});

test('a prompt not written down yet is waited for, not taken for the turn before’s', async () => {
  const dir = tmpDir('peix-late-');
  const chat = join(dir, 'chat-1.jsonl');
  const board = line(lookText('restart it', 'widgets#12: ana pushed'), { promptId: 'p2' });

  writeFileSync(chat, `${line('hello', { promptId: 'p1' })}\n`);
  const late = spawn('/bin/sh', ['-c', 'sleep 0.2; printf "%s\\n" "$0" >> "$1"', board, chat]);

  assert.equal(aloneIn(chat, 'chat-1', 'p2'), true);
  assert.equal(late.exitCode, null, 'read before this thread was free again');
  const from = Date.now();

  assert.equal(aloneIn(chat, 'chat-1', 'p3'), true, 'one that never comes: the last there is');
  assert.ok(Date.now() - from < 3000);
});

test('with no plugin’s list there is no rule, and node starts for a line with kubectl in it alone', () => {
  const dir = tmpDir('peix-node-');
  const node = join(dir, 'node');
  const change = 'kubectl delete pod x';

  assert.deepEqual(hook({ rules: null })(change, { node: '/nowhere/node' }), [0, '']);
  writeFileSync(node, '#!/bin/sh\necho started >&2\nexit 2\n', { mode: 0o755 });
  assert.deepEqual(hook()('npm test', { node }), [0, '']);
  assert.deepEqual(hook()(change, { node }), [2, 'started\n']);
});

test('a check that fails refuses what may change something, and lets a read go on', () => {
  for (const [run, node] of /** @type {[ReturnType<typeof hook>, string][]} */ ([
    [hook(), '/nowhere/node'],
    [hook({ rules: '{"acme": ["devel' }), process.execPath],
  ])) {
    for (const command of [
      'kubectl --context production-workload -n "a b" delete pod x',
      'kubectl --context "production-workload" rollout restart deploy/api',
      'sh -c "kubectl apply -f x"',
    ]) {
      const [status, why] = run(command, { node });

      assert.equal(status, 2, command);
      assert.match(why, /could not check this command/);
    }

    assert.equal(run('kubectl get pods', { node, more: { description: 'Run it to edit nothing' } })[0], 0);
    assert.equal(run('kubectl delete pod x', { node, tool: 'AskUserQuestion' })[0], 0);
  }
});

// ---- the clusters, as a plugin says them ----
test('ctx.gate: a plugin says what is free, for as long as it is on', { timeout: 60_000 }, async () => {
  const dir = realpathSync(tmpDir('peix-'));
  const plugs = realpathSync(tmpDir('peix-plugs-'));
  const folder = join(plugs, 'acme-clusters');
  const file = join(dir, 'kubectl.json');
  const said = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  const config = plugins => writeFileSync(join(dir, 'config.json'), JSON.stringify({ plugins }));

  const code = body =>
    writeFileSync(
      join(folder, 'server.mjs'),
      `export function start(ctx) { ${body} ctx.route(({ path }) => path === '/bad' ? { body: ['*', 7].map(free => { try { ctx.gate({ kubectl: { free: [free] } }); return ''; } catch (error) { return error.message; } }) } : null); }`,
    );

  mkdirSync(folder, { mode: 0o755 });
  writeFileSync(join(folder, 'plugin.json'), JSON.stringify({ name: 'acme-clusters', api: 13, server: 'server.mjs' }));
  code(`ctx.gate({ kubectl: { free: ['development-*', 'orbstack'] } });`);
  config([folder]);
  const srv = await startTestServer({ dir });

  try {
    await waitFor(() => said(), { what: 'its list' });
    assert.deepEqual(said(), { 'acme-clusters': ['development-*', 'orbstack'] });
    assert.equal(statSync(file).mode & 0o777, 0o600);
    const { body } = await srv.api('api/x/acme-clusters/bad');

    assert.ok(
      body.every(why => /^gate: \{ kubectl/.test(why)),
      'every cluster, or no name, is no list',
    );

    // its process gone wrong takes no question away; a version that says no list does
    code(`throw new Error('broken');`);
    await srv.restart();
    await waitFor(() => /broken/.test(srv.logText()), { what: 'the plugin failing' });
    assert.deepEqual(said(), { 'acme-clusters': ['development-*', 'orbstack'] });
    code('');
    await srv.restart();
    await waitFor(() => !said(), { what: 'a version with no list' });

    code(`ctx.gate({ kubectl: { free: [] } });`);
    await srv.restart();
    await waitFor(() => said(), { what: 'a list with none free' });
    assert.deepEqual(said(), { 'acme-clusters': [] });
    config([{ dir: folder, off: true }]);
    await waitFor(() => !said(), { what: 'the plugin switched off' });
  } finally {
    await srv.stop();
  }
});
