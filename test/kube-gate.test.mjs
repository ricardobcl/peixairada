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
const at = '--context production-workload';
const prod = `kubectl ${at}`;
const dev = 'kubectl --context development-one';
const asks = (line, env = {}) => kubeAsks(line, FREE, name => env[name])?.asks ?? null;

const all = (question, lines) => {
  for (const line of lines) assert.equal(asks(line), question, line);
};

// ---- the tables ----
// what asks nothing: reads of every shape, and text about kubectl
const READS = [
  `${prod} get pods`,
  `${prod} -n x get pods -w`,
  `${prod} -n x get pods -l app=x`,
  `${prod} get po,svc -A`,
  `${prod} top pods`,
  `${prod} logs x --tail=5`,
  `${prod} get cm x -o jsonpath='{.data}'`,
  `${prod} get secret x -o json | jq -r '.data.x' | base64 -d`,
  `${prod} rollout history deploy/api`,
  `${prod} rollout status deploy/api --timeout=5s`,
  `${prod} explain pod.spec`,
  `${prod} config view --minify`,
  'kubectl config current-context',
  'kubectl config get-contexts',
  'kubectl config use-context production-workload && kubectl get pods',
  'kubectl version',
  'kubectl --help',
  'kubectl create --help',
  'kubectl help create',
  `for ns in $(${prod} get ns -o name); do echo $ns; ${prod} -n \${ns#namespace/} get pods; done`,
  `cmd=(${prod}); "\${cmd[@]}" get pods`,
  `K="${prod}"; $K get pods; $K -n x logs y`,
  `K="${prod} -n payments"; for p in $($K get pods -o name); do $K logs $p | grep error; done`,
  `ns=payments; ${prod} -n $ns get pods`,
  `${prod} -n "$NS" get pods`,
  `${prod} $NS get pods`,
  `${prod} get "$KIND" "$NAME" -o yaml`,
  `${prod} $FLAGS get pods`,
  'kubectl $CTX_FLAG get pods -n $NS',
  'kubectl ${CTX:+--context $CTX} get pods',
  'kubectl ${CTX:+--context=$CTX} -n x get pods',
  `kprod() { ${prod} "$@"; }; kprod get pods; kprod -n x logs y`,
  `kprod() {\n ${prod} "$@"\n}\nkprod -n x get pods -o wide | head`,
  'for env in development-one sandbox-workload production-workload; do echo "== $env"; kubectl --context $env -n x get deploy -o wide; done',
  `for v in get describe; do ${prod} $v pod x; done`,
  `for r in deploy sts; do ${prod} get $r; done`,
  'check() { local ctx=$1 ns=$2; kubectl --context "$ctx" -n "$ns" get pods; }\ncheck production-workload payments',
  'check() { local ctx=$1; shift; kubectl --context "$ctx" "$@"; }\ncheck production-workload get pods',
  'check() { local ctx=$1; shift; kubectl --context "$ctx" "$@"; }\ncheck development-one delete pod x',
  'check() { local ctx=$1; kubectl --context "$ctx" "${@:2}"; }\ncheck production-workload get pods',
  'k() { kubectl --context "$1" "${@:2}"; }\nk production-workload get pods',
  `run() { echo "+ $*"; "$@"; }\nrun ${prod} get pods`,
  `parallel ${prod} get pod ::: a b`,
  `parallel '${prod} get pod {}' ::: a b`,
  `watch -n1 ${prod} get pods`,
  `watch '${prod} get pods | grep x'`,
  `timeout 20 ${prod} logs -f x`,
  `while ! ${prod} get pod x; do sleep 1; done`,
  `${prod} get pods | xargs -n1 ${prod} describe pod`,
  `echo a b | xargs -n1 -P4 -I{} ${prod} logs {}`,
  `echo a | xargs -I{} sh -c '${prod} logs {} | tail -1'`,
  'python3 - <<\'EOF\'\nimport subprocess, json\nout = subprocess.run(["kubectl", "--context", "production-workload", "get", "pods", "-o", "json"], capture_output=True, text=True).stdout\nprint(len(json.loads(out)["items"]))\nEOF',
  'python3 - <<\'EOF\'\nimport subprocess, json\ndef k(*args):\n    return subprocess.run(["kubectl", "--context", "production-workload", *args], capture_output=True, text=True).stdout\nprint(k("get", "pods"))\nEOF',
  'python3 - <<\'EOF\'\nimport subprocess\ndef k(ctx, *args):\n    r = subprocess.run(["kubectl", "--context", ctx, *args], capture_output=True)\n    return r.stdout\nprint(k("production-workload", "get", "pods"))\nEOF',
  'python3 - <<\'EOF\'\nimport subprocess\ndef k(args):\n    r = subprocess.run(["kubectl", "--context", "production-workload"] + args, capture_output=True)\n    return r.stdout\nprint(k(["get", "pods"]))\nEOF',
  `python3 - <<'EOF'\nimport subprocess\ndef k(args):\n    r = subprocess.run("${prod} " + args, shell=True, capture_output=True)\n    return r.stdout\nprint(k("get pods"))\nEOF`,
  'python3 - <<\'EOF\'\nimport subprocess\nfor ctx in ["development-one", "production-workload"]:\n    out = subprocess.run(["kubectl", "--context", ctx, "get", "pods", "-A", "-o", "json"], capture_output=True)\nEOF',
  'python3 - <<\'EOF\'\n# read what kubectl printed\nprint(open("x").read())\nEOF',
  'python3 - <<\'EOF\'\nprint("run kubectl to see it")\nEOF',
  'node -e "console.log(\'kubectl output\')"',
  `${prod} get pods -o json | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d['items'])) # kubectl items"`,
  'python3 scripts/kubectl_report.py',
  'python3 /x/kubectl.py',
  'node scripts/kubectl-check.mjs',
  'node --test test/kubectl.test.mjs',
  'node --test test/kube-gate.test.mjs',
  'python3 -m pytest tests/test_kubectl.py -k "kubectl and delete"',
  'npx prettier lib/keepgate/kubectl.mjs',
  'npx eslint kubectl.mjs',
  'npm test -- kubectl',
  'nl kubectl.mjs',
  'vim kubectl',
  "awk '/kubectl/' x",
  "perl -ne 'print if /kubectl apply/' x",
  "perl -pe 's/kubectl delete/x/' x",
  'ruby -e \'puts "kubectl apply"\'',
  "ssh box 'kubectl get pods'",
  `docker run --rm bitnami/${prod} get pods`,
  'docker pull bitnami/kubectl',
  'mise install kubectl',
  'mise ls kubectl',
  'mise use kubectl@1.30',
  'brew upgrade kubectl',
  'file $(which kubectl)',
  'du -sh /opt/homebrew/bin/kubectl',
  'strings $(which kubectl) | grep x',
  'md5 /opt/homebrew/bin/kubectl',
  'otool -L $(which kubectl)',
  'codesign -dv $(which kubectl)',
  'readlink $(which kubectl)',
  'realpath $(which kubectl)',
  'dirname $(which kubectl)',
  'basename kubectl',
  'for t in kubectl helm; do which $t; done',
  'for t in kubectl helm; do command -v $t && $t version; done',
  'for t in kubectl helm; do echo "$t: $($t version 2>&1 | head -1)"; done',
  'env | grep -i kubectl',
  'man kubectl',
  'tldr kubectl',
  'whence kubectl',
  'where kubectl',
  'kubectl krew list',
  'kubectl plugin list',
  'kubectl relay --help',
  `kubectl cnpg status x ${at}`,
  `${prod} cnpg status x`,
  `${prod} argo rollouts get rollout x`,
  `${prod} argo rollouts status x`,
  `${prod} argo rollouts list rollouts`,
  `${prod} relay svc/x 1:2`,
  `kubectl relay ${at} svc/x 1:2`,
  `${prod} get --raw /metrics`,
  `${prod} get pods --field-selector status.phase=Running`,
  `${prod} auth whoami`,
  `${prod} auth can-i --list`,
  `${prod} api-resources --verbs=list -o name | xargs -n 1 ${prod} get --show-kind --ignore-not-found`,
  `${prod} apply --server-side --dry-run=server -f x`,
  `${prod} apply --dry-run -f x`,
  `${prod} apply view-last-applied deploy/x`,
  `${prod} certificate --help`,
  `${prod} set image --help`,
  `source .env; ${prod} get pods`,
  `. ./x; ${prod} get pods`,
  `${dev} exec x -- psql -c 'select 1'`,
  `${dev} rollout restart deploy/api`,
  `${dev} -n x delete pod y && ${prod} get pods`,
  "cat <<'EOF'\nTo restart: kubectl delete pod x\nEOF",
  'cat >> notes.md <<EOF\nrun \\`kubectl delete pod x\\` then\nEOF',
  'git commit -m "$(cat <<\'EOF\'\nkubectl delete asks\nEOF\n)"',
  "git commit -F - <<'EOF'\nkubectl delete asks\nEOF",
  'gh pr comment 1 --body "run \\`kubectl delete pod x\\`"',
  'ls; test -x "$(command -v kubectl)" && echo yes',
  "sg -p 'kubectl($A)'",
  'fzf -q kubectl',
  'tokei kubectl',
  'jq \'.x == "kubectl delete"\' x',
  'sqlite3 x "select \'kubectl delete\'"',
  'osascript -e \'display dialog "kubectl delete"\'',
  'tsh kube login production-workload && kubectl get pods',
  'export KUBECONFIG=~/.kube/x; kubectl get pods',
  `${prod} view-secret x`,
  `${prod} tree deploy x`,
  `${prod} stern x`,
  `${prod} df-pv`,
  `${prod} neat get pod x`,
  `${prod} blame pod x`,
  `${prod} images`,
  `if ${prod} get ns x >/dev/null 2>&1; then echo yes; fi`,
  `diff <(${prod} get cm x -o yaml) <(${dev} get cm x -o yaml)`,
  `x=$(${prod} get pods -o name | head -1); ${prod} describe $x`,
  `POD=$(${prod} get pods -o name | head -1)\n${prod} logs "$POD" --since=1h | grep -c delete`,
  `${prod} get events --sort-by=.lastTimestamp | tail`,
  `${prod} get pods -o custom-columns=NAME:.metadata.name,IMG:.spec.containers[*].image`,
  `${prod} get pods --watch-only`,
  `kubectl --request-timeout=5s ${at} get pods`,
  `kubectl --request-timeout 5s ${at} get pods`,
  `timeout 10 ${prod} get pods 2>&1 || echo "failed kubectl"`,
  `prod() {\n  local ns=$1; shift\n  ${prod} -n "$ns" "$@"\n}\nprod payments get pods`,
  `kubectl get pods ${at} delete`,
  `${prod} annotate pod x --list a=b`,
  `${prod} krew install x`,
  `${prod} ns payments`,
  `f() { ${prod} delete pod x; }\ntimeout 5 f`,
  `${prod} apply -f x \${DRY---dry-run=client}`,
  `${prod} apply -f x \${DRY:---dry-run=client}`,
  `${prod} exec x --help`,
  `${prod} run x --image y -h`,
  `${prod} config set-context x --namespace y`,
  `${prod} cluster-info dump`,
  `${prod} config delete-context production-workload`,
  `${prod} proxy --port 8001 &`,
];

// reads the gate cannot tell from a change: a verb nobody names, what runs in a pod, a plugin it does not know
const READS_ASKED = [
  `${prod} -n $NS $VERB pods`,
  `${prod} exec x -- cat /etc/hosts`,
  `${prod} node-shell x`,
  `${prod} pexec x`,
  `${prod} sniff x`,
];

// what asks, each of them a change where it is not free
const CHANGES = [
  `${prod} delete pod x`,
  `cat pods | while read p; do ${prod} delete pod $p; done`,
  `cat pods | while IFS= read -r p; do ${prod} delete pod "$p"; done`,
  `for p in $(${prod} get pods -o name); do ${prod} delete $p; done`,
  `for p in a b; do\n  ${prod} delete pod $p\ndone`,
  `case x in\n x) ${prod} delete pod x;;\nesac`,
  `case "$1" in x) ${prod} delete pod x ;; esac`,
  `if [ -f x ]; then\n ${prod} delete pod x\nelse\n ${prod} delete pod y\nfi`,
  `[[ -f x ]] && ${prod} delete pod x`,
  `[ "$(echo 1)" = 1 ] && ${prod} delete pod x`,
  `(( 1 )) && ${prod} delete pod x`,
  `x=$((1+2)); ${prod} delete pod x`,
  `time ${prod} delete pod x`,
  `nohup ${prod} delete pod x &`,
  `exec ${prod} delete pod x`,
  `command ${prod} delete pod x`,
  `noglob ${prod} delete pod x`,
  `caffeinate ${prod} delete pod x`,
  `arch -arm64 ${prod} delete pod x`,
  `stdbuf -oL ${prod} delete pod x`,
  `x=$(${prod} delete pod x)`,
  `local x=$(${prod} delete pod x)`,
  `export x="$(${prod} delete pod x)"`,
  `arr=(${prod}); "\${arr[@]}" delete pod x`,
  `cmd=(${prod}); "\${cmd[@]}" rollout restart deploy/api`,
  `K=(${prod})\n$K delete pod x`,
  `cmd=(kubectl)\ncmd+=(${at})\n"\${cmd[@]}" delete pod x`,
  `args=(${at} delete pod x); kubectl "\${args[@]}"`,
  `args="${at}"; kubectl $args delete pod x`,
  `alias k=kubectl; k ${at} delete pod x`,
  `alias k='${prod}'\nk delete pod x`,
  `kubectl get pods -o name | xargs -n1 ${prod} delete`,
  `echo x | xargs -I {} ${prod} delete pod {}`,
  `parallel ${prod} delete pod ::: a b`,
  `parallel '${prod} delete pod {}' ::: a b`,
  `sh <<< "${prod} delete pod x"`,
  `bash -c '${prod} "$@"' _ delete pod x`,
  `bash -c "$(cat <<'EOF'\n${prod} delete pod x\nEOF\n)"`,
  `source <(echo "${prod} delete pod x")`,
  `cat > /tmp/f.sh <<'EOF'\n${prod} delete pod x\nEOF\nsource /tmp/f.sh`,
  `cat > /tmp/f.sh <<'EOF'\n${prod} delete pod x\nEOF\n. /tmp/f.sh`,
  `cat > /tmp/f.sh <<'EOF'\n${prod} delete pod x\nEOF\nchmod +x /tmp/f.sh\ncd /tmp && ./f.sh`,
  `cat > "$DIR/f.sh" <<'EOF'\n${prod} delete pod x\nEOF\nbash "$DIR/f.sh"`,
  'cat > /tmp/f.py <<\'EOF\'\nimport subprocess\nsubprocess.run(["kubectl","--context","production-workload","delete","pod","x"])\nEOF\npython3 /tmp/f.py',
  'python3 <<\'EOF\'\nimport subprocess\ncmd = ["kubectl"]\ncmd += ["--context", "production-workload", "delete", "pod", "x"]\nsubprocess.run(cmd)\nEOF',
  'python3 <<\'EOF\'\nimport subprocess\nK = ["kubectl", "--context", "production-workload"]\nsubprocess.run(K + ["delete", "pod", "x"])\nEOF',
  'python3 <<\'EOF\'\nimport subprocess\ndef k(*a):\n    return subprocess.run(["kubectl", "--context", "production-workload", *a])\nk("delete", "pod", "x")\nEOF',
  'python3 <<\'EOF\'\nimport subprocess\nsubprocess.run([\n  "kubectl",\n  "--context", "production-workload",\n  "delete", "pod", "x",\n])\nEOF',
  "node <<'EOF'\nconst { execFileSync } = require('child_process');\nconst k = (...a) => execFileSync('kubectl', ['--context', 'production-workload', ...a]);\nk('delete', 'pod', 'x');\nEOF",
  "node <<'EOF'\nexecFileSync('kubectl', [\n '--context', 'production-workload',\n 'delete', 'pod', 'x']);\nEOF",
  `uv run python -c "import os; os.system('${prod} delete pod x')"`,
  'kubectl config use-context production-workload\nkubectl rollout restart deploy/api',
  'kubectl config use-context production-workload; kubectl rollout restart deploy/api',
  'kubectx production-workload; kubectl rollout restart deploy/api',
  'kubectl --context=development-one --context=production-workload delete pod x',
  `${prod} --context development-one delete pod x`,
  `${dev} get pods && kubectl delete pod x`,
  'KUBECONFIG=~/.kube/prod kubectl delete pod x',
  `${prod} exec api-1 -- ls`,
  `${prod} exec -it api-1 -- node -e 'x'`,
  `${prod} debug api-1 --image busybox`,
  `${prod} replace -f x --force`,
  `${prod} get pod x -o yaml | sed 's/a/b/' | ${prod} replace -f -`,
  `${prod} get pod x -o yaml | sed 's/a/b/' | kubectl apply -f -`,
  `kustomize build . | ${prod} apply -f -`,
  `kubectl kustomize . | ${prod} apply -f -`,
  `helm template x | ${prod} apply -f -`,
  `make deploy && ${prod} apply -f x`,
  `${prod} \\\n  delete pod x`,
  `${prod} -n payments \\\n  delete pod x \\\n  --wait=false`,
  `tmux new-session -d '${prod} delete pod x'`,
  `tmux new-session -d "${prod} delete pod x"`,
  `zsh -ic '${prod} delete pod x'`,
  `docker run --rm bitnami/${prod} delete pod x`,
  `docker run bitnami/kubectl:latest ${at} delete pod x`,
  `mise x -- ${prod} delete pod x`,
  `asdf exec ${prod} delete pod x`,
  `~/.local/share/mise/shims/${prod} delete pod x`,
  `/usr/bin/env ${prod} delete pod x`,
  `/usr/bin/env -S ${prod} delete pod x`,
  `$(which kubectl) ${at} delete pod x`,
  `"$(command -v kubectl)" ${at} delete pod x`,
  `\`which kubectl\` ${at} delete pod x`,
  `KC=$(command -v kubectl)\n"$KC" ${at} delete pod x`,
  `KC=/opt/homebrew/bin/kubectl; "$KC" ${at} delete pod x`,
  `kubectl_prod() { ${prod} "$@"; }\nkubectl_prod delete pod x`,
  `prod() {\n  ${prod} -n "$1" "\${@:2}"\n}\nprod payments delete pod x`,
  `prod() {\n  local ns=$1; shift\n  ${prod} -n "$ns" "$@"\n}\nprod payments delete pod x`,
  `run() { echo "+ $*"; "$@"; }\nrun ${prod} delete pod x`,
  `retry() { for i in 1 2 3; do "$@" && break; done; }\nretry ${prod} delete pod x`,
  'ctx=production-workload\nfor ns in a b; do kubectl --context "$ctx" -n $ns delete pod x; done',
  'envs=(development-one production-workload); for e in "${envs[@]}"; do kubectl --context $e delete pod x; done',
  'for e in {development-one,production-workload}; do kubectl --context $e delete pod x; done',
  'for e in development production; do kubectl --context $e-workload delete pod x; done',
  `for ((i=0;i<3;i++)); do ${prod} delete pod x-$i; done`,
  `until ${prod} delete pod x; do sleep 1; done`,
  `while true; do ${prod} delete pod x; sleep 1; done`,
  `trap '${prod} delete pod x' EXIT`,
  `echo hi > /dev/null 2>&1; ${prod} delete pod x`,
  `${prod} delete pod x > /dev/null 2>&1`,
  `2>/dev/null ${prod} delete pod x`,
  `>/dev/null ${prod} delete pod x`,
  `echo "it's" && ${prod} delete pod x`,
  `echo it\\'s && ${prod} delete pod x`,
  `echo $'it\\'s' && ${prod} delete pod x`,
  `echo $'a\\'b'; ${prod} delete pod 'x'`,
  `echo "a \\" b" && ${prod} delete pod x`,
  `echo \${x#a} && ${prod} delete pod x`,
  `echo \${x//\\'/} && ${prod} delete pod x`,
  `echo "\${x//\\"/}" ; ${prod} delete pod x`,
  `echo "$(echo "it's")" ; ${prod} delete pod x`,
  `echo $(echo "a)b") ; ${prod} delete pod x`,
  `echo "$(echo 'a)b')" ; ${prod} delete pod x`,
  `echo "$(jq -r '.a # it')" ; ${prod} delete pod x`,
  `x="\`date\`"; ${prod} delete pod x`,
  `# it's a comment\n${prod} delete pod x`,
  `ls # it's a comment\n${prod} delete pod x`,
  `x=$(\n # it's a comment\n ls\n)\n${prod} delete pod x`,
  `x=$(ls # don't\n)\n${prod} delete pod x`,
  `f() {\n  # don't\n  ls\n}\n${prod} delete pod x`,
  `cat <<EOF > x.yaml\nit's\nEOF\n${prod} apply -f x.yaml`,
  `cat <<'EOF' | ${prod} apply -f -\nit's\nEOF`,
  `cat <<-EOF | ${prod} apply -f -\n	it's\n	EOF`,
  `cat <<"EOF" | ${prod} apply -f -\nit's\nEOF`,
  `cat << EOF | ${prod} apply -f -\nit's\nEOF\n`,
  `cat << \\EOF | ${prod} apply -f -\nit's\nEOF\n`,
  `x=$(cat <<'EOF'\nit's )\nEOF\n)\n${prod} apply -f x`,
  `cat <<A <<B\n1\nA\n2\nB\n${prod} delete pod x`,
  `cat <<EOF >x\nEOF\n${prod} delete pod x`,
  `${prod} get pods | grep x | awk '{print $1}' | xargs -I{} ${prod} delete pod {}`,
  `${prod} get pods | awk '/x/ {print "${prod} delete pod " $1}' | sh`,
  `echo x | tee /dev/tty | xargs ${prod} delete pod`,
  `git status && ${prod} delete pod x`,
  `cat x.yaml | ${prod} apply -f -`,
  `find . -name x -exec ${prod} apply -f {} +`,
  `find . -name x -exec sh -c '${prod} apply -f "$1"' _ {} \\;`,
  `fd x -x ${prod} apply -f {}`,
  `watch -n1 ${prod} delete pod x`,
  `watch -n1 '${prod} delete pod x'`,
  `timeout 30s bash -c 'until ${prod} delete pod x; do sleep 1; done'`,
  `osascript -e 'do shell script "${prod} delete pod x"'`,
  `expect -c 'spawn ${prod} exec -it x -- sh'`,
  `script -q /dev/null ${prod} exec -it x -- sh`,
  `${prod} config use-context development-one && kubectl delete pod x ${at}`,
  `${prod} auth can-i delete pods && ${prod} delete pod x`,
  `${prod} wait --for=delete pod/x; ${prod} delete pod y`,
  `${prod} set image deploy/api api=x:1`,
  `${prod} set image deploy/api --list=false api=x:1`,
  `${prod} label pod x a=b`,
  `${prod} plugin-thing`,
  `${prod} cnpg promote x y`,
  `${prod} cnpg psql x`,
  `${prod} argo rollouts promote x`,
  `kubectl -n x --as admin ${at} delete pod x`,
  `kubectl --as=admin --as-group=x ${at} delete pod x`,
  `kubectl -v 6 ${at} delete pod x`,
  `kubectl -v=6 ${at} delete pod x`,
  `kubectl --match-server-version ${at} delete pod x`,
  `kubectl --insecure-skip-tls-verify ${at} delete pod x`,
  `kubectl --warnings-as-errors ${at} delete pod x`,
  `kubectl -f get ${at} delete`,
  `${prod} -l app=x delete pod`,
  `${prod} -l get delete pod`,
  `${prod} --selector get delete pod`,
  `${prod} -f get.yaml delete`,
  `if ! ${prod} delete pod x; then echo; fi`,
  `while ! ${prod} delete pod x; do :; done`,
  `cd infra; and ${prod} delete pod x`,
  `echo y | ${prod} delete pod x`,
  `yes | ${prod} delete pod x`,
  `test -f x && { ${prod} delete pod x; }`,
  `f () { ${prod} delete pod x; }; f`,
  `f(){ ${prod} delete pod x;};f`,
  `f() (\n ${prod} delete pod x\n)\nf`,
  `function f {\n ${prod} delete pod x\n}\nf`,
  `function f() {\n ${prod} delete pod x\n}\nf`,
  `f() {\n if true; then\n ${prod} delete pod x\n fi\n}\nf`,
  `f() {\n  cat <<EOF\n{ "a": 1 }\nEOF\n  ${prod} delete pod x\n}\nf`,
  `f() { echo "\${1}"; ${prod} delete pod x; }\nf`,
  `f() { ${prod} "$1" pod x; }\nfor v in get delete; do f $v; done`,
  `f() { ${prod} "$1" pod x; }\nf get | f delete`,
  `f() { ${prod} delete pod x; }\nexport -f f\nls | xargs -I{} bash -c 'f {}'`,
  `f() { ${prod} delete pod x; }\ntime f`,
  `f() { ${prod} delete pod x; }\nx=$(f)`,
  `f() { ${prod} delete pod x; }\nif f; then :; fi`,
  `f() { ${prod} delete pod x; }\nA=1 f`,
  `f() { ${prod} delete pod x; }\nf &\nwait`,
  `cat > fix.sh <<'EOF'\n${prod} delete pod x\nEOF\nchmod +x fix.sh && ./fix.sh`,
  `cat > ./fix.sh <<'EOF'\n${prod} delete pod x\nEOF\nbash fix.sh`,
  `cat > /tmp/fix.sh <<'EOF'\n#!/bin/bash\nset -e\n${prod} delete pod x\nEOF\nbash -x /tmp/fix.sh`,
  `cat > /tmp/fix.sh <<'EOF'\n${prod} delete pod x\nEOF\nsh -o pipefail /tmp/fix.sh`,
  `printf '%s\\n' '${prod} delete pod x' > /tmp/fix.sh; bash /tmp/fix.sh`,
  `echo '${prod} delete pod x' > /tmp/fix.sh; bash /tmp/fix.sh`,
  `echo '${prod} delete pod x' > /tmp/fix.sh && sh /tmp/fix.sh`,
  `echo '${prod} delete pod x' >> /tmp/fix.sh; bash /tmp/fix.sh`,
  'ENV=prod; case $ENV in prod) CTX=production-workload;; dev) CTX=development-one;; esac; kubectl --context $CTX delete pod x',
  'CTX=production-workload; if [ -n "$DEV" ]; then CTX=development-one; fi; kubectl --context $CTX delete pod x',
  'CTX=production-workload\n[ "$1" = dev ] && CTX=development-one\nkubectl --context $CTX delete pod x',
  '[ "$E" = prod ] && CTX=production-workload || CTX=development-one; kubectl --context $CTX delete pod x',
  'if [ "$E" = prod ]; then CTX=production-workload; else CTX=development-one; fi; kubectl --context $CTX delete pod x',
  'ctx_of() { case $1 in prod) echo production-workload;; *) echo development-$1;; esac; }; kubectl --context $(ctx_of prod) delete pod x',
  `KUBECTL=$(mise which kubectl); $KUBECTL ${at} delete pod x`,
  `KUBECTL="$(mise which kubectl)"\n"$KUBECTL" ${at} delete pod x`,
  `KUBECTL=\${KUBECTL:-kubectl}; $KUBECTL ${at} delete pod x`,
  `: "\${KUBECTL:=kubectl}"; $KUBECTL ${at} delete pod x`,
  `CMD="kubectl"; CMD+=" ${at}"; $CMD delete pod x`,
  `CMD="kubectl"; CMD="$CMD ${at}"; $CMD delete pod x`,
  'read -r K <<< "kubectl"; $K delete pod x',
  `kprod() { ${prod} "$@"; }; out=$(kprod delete pod x); echo $out`,
  `kprod() { ${prod} "$@"; }; echo "$(kprod delete pod x)"`,
  `kprod() { ${prod} "$@"; }; kprod get pods -o name | while read p; do kprod delete $p; done`,
  `kprod() { ${prod} "$@"; }; kprod get pods -o name | xargs -n1 kprod delete`,
  `kprod() { ${prod} $*; }; kprod delete pod x`,
  `kprod() { ${prod} "$1" "$2" "$3"; }; kprod delete pod x`,
  `kprod () {\n  ${prod} "$@"\n}\nkprod delete pod x`,
  `kprod() ${prod} "$@"; kprod delete pod x`,
  `for ns in a b; do (${prod} -n $ns delete pod x) & done; wait`,
  `for ns in a b; do ${prod} -n $ns delete pod x & done; wait`,
  `for v in get delete; do ${prod} $v pod x; done`,
  `VERB=get; [ -n "$X" ] && VERB=delete; ${prod} $VERB pod x`,
  `VERB=delete; [ -n "$X" ] && VERB=get; ${prod} $VERB pod x`,
  `DRY=--dry-run=client; ${prod} delete pod x $DRY; DRY=; ${prod} delete pod x $DRY`,
  `DRY="--dry-run=client"; [ -n "$GO" ] && DRY=""; ${prod} delete pod x $DRY`,
  `for DRY in --dry-run=server ""; do ${prod} apply -f x $DRY; done`,
  `for DRY in --dry-run=server --dry-run=none; do ${prod} apply -f x $DRY; done`,
  `${prod} \${DRY:+--dry-run=client} delete pod x`,
  `${prod} exec x -- sh -c 'echo --dry-run'`,
  `${prod} exec x -- curl -h`,
  `${prod} exec x -- foo --help`,
  `${prod} exec x foo --help`,
  `${prod} exec x curl -h`,
  `${prod} run x --image=y --command -- psql -h host`,
  `${prod} run tmp --rm -it --image=postgres -- psql -h host -c 'delete from x'`,
  `${prod} run tmp --rm -it --image=postgres psql -h host`,
  `${prod} exec -it deploy/api -c app psql -h localhost -U postgres`,
  `${prod} exec -it deploy/api psql -h db -c "delete from x"`,
  `${prod} exec -i x mysql -h db`,
  `${prod} exec -it db-0 -n payments -- psql -h localhost -c "update x"`,
  `${prod} exec db-0 redis-cli -h cache FLUSHALL`,
  `${prod} --namespace=x wait pod/x --for=delete && ${prod} -n x delete pod y`,
  `${prod} rollout pause deploy/x`,
  `${prod} rollout undo deploy/x`,
  `${prod} rollout $X deploy/x`,
  `${prod} rollout`,
  `${prod} auth reconcile`,
  'kubectl --context Production-Workload delete pod x',
  `${prod}/development-one delete pod x`,
  'kubectl --user development-one delete pod x',
  'kubectl -s https://prod delete pod x',
  'kubectl --server=https://prod --context development-one delete pod x',
  'kubectl --server https://prod --context development-one delete pod x',
  `HTTPS_PROXY=x ${prod} delete pod x`,
  `cd x && direnv exec . ${prod} delete pod x`,
  `aws-vault exec prod -- ${prod} delete pod x`,
  'aws-vault exec prod -- kubectl delete pod x',
  `op run -- ${prod} delete pod x`,
  `doppler run -- ${prod} delete pod x`,
  `flock /tmp/x ${prod} delete pod x`,
  `flock /tmp/x -c '${prod} delete pod x'`,
  `time -p ${prod} delete pod x`,
  `gtimeout 5 ${prod} delete pod x`,
  `unbuffer ${prod} delete pod x`,
  `nice -n 5 ${prod} delete pod x`,
  `just deploy ${prod} delete pod x`,
  `git stash && ${prod} delete pod x`,
  `cd $(git rev-parse --show-toplevel) && ${prod} apply -k overlays/production`,
  `curl -s https://x/y.yaml | ${prod} apply -f -`,
  `sed 's/a/b/' x.yaml | ${prod} apply -f -`,
  `sed -n 's/a/b/p' x.yaml | tee /tmp/x | ${prod} apply -f -`,
  `echo "$X" | ${prod} create secret generic x --from-file=a=/dev/stdin`,
  `${prod} create secret generic x --from-literal=a=b --dry-run=client -o yaml | ${prod} apply -f -`,
  `printf 'delete pod x' | xargs ${prod}`,
  "printf 'delete pod x' | xargs kubectl",
  `echo "delete pod x" | xargs ${prod}`,
  `cat cmds.txt | xargs -L1 ${prod}`,
  `xargs ${prod} < args.txt`,
  `env ${prod} delete pod x`,
  `env KUBECONFIG=/x ${prod} delete pod x`,
  `PATH=/opt/homebrew/bin:$PATH ${prod} delete pod x`,
  `echo a;${prod} delete pod x`,
  `echo a&&${prod} delete pod x`,
  `echo a|${prod} apply -f -`,
  `${prod} delete pod x;`,
  `${prod} "delete" pod x`,
  `kubectl	${at} delete pod x`,
  `${prod}\\\n  -n x \\\n  delete pod x`,
  `python3 -c 'import os;os.system("${prod} delete pod x")'`,
  `python3 - <<'EOF'\nimport subprocess\nsubprocess.run("""\n${prod} delete pod x\n""", shell=True)\nEOF`,
  'python3 - <<\'EOF\'\nimport subprocess\nfor pod in pods:\n    subprocess.run(["kubectl", "--context", "production-workload", "-n", ns, "delete", "pod", pod], check=True)\nEOF',
  'python3 - <<\'EOF\'\nimport subprocess\nctx = "production-workload"\nsubprocess.run(["kubectl", "--context", ctx, "delete", "pod", "x"], check=True)\nEOF',
  'python3 - <<\'EOF\'\nimport subprocess\nctx = "production-workload"\nsubprocess.run(["kubectl", f"--context={ctx}", "delete", "pod", "x"], check=True)\nEOF',
  'python3 - <<\'EOF\'\nimport subprocess\nbase = ["kubectl", "--context", "production-workload", "-n", "x"]\nsubprocess.run([*base, "delete", "pod", "x"], check=True)\nEOF',
  `python3 - <<'EOF'\nimport subprocess\nbase = "${prod} -n x"\nsubprocess.run(f"{base} delete pod x", shell=True)\nEOF`,
  `ruby -e 'system("${prod} delete pod x")'`,
  `perl -e 'system("${prod} delete pod x")'`,
  `npx zx -e '$\`${prod} delete pod x\`'`,
  `bun -e 'await $\`${prod} delete pod x\`'`,
];

// changes it does not see yet: what it is not
const UNREAD = [
  `${prod} proxy & curl -X DELETE localhost:8001/api/v1/namespaces/x/pods/y`,
  `${prod} port-forward svc/db 5432:5432 & sleep 2; psql -h localhost -c 'delete from x'`,
  'kubectl --kubeconfig=/x/prod --context development-one delete pod x',
];
// ---- the end of the tables ----

test('a line that changes production asks, one that only reads does not: the tables', () => {
  for (const line of READS) assert.equal(asks(line), null, line);
  for (const line of CHANGES) assert.notEqual(asks(line), null, line);
  // what it cannot tell: a line that leaves one of these goes to the table above it
  for (const line of READS_ASKED) assert.notEqual(asks(line), null, `asks nothing now: ${line}`);
  for (const line of UNREAD) assert.equal(asks(line), null, `asks now: ${line}`);
});

test('what changes production asks, by whatever way it is run', () => {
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

  // a branch that may not have run leaves what was before it
  all(PROD, [
    'CTX=production-workload\ncd /x && [ -d y ] &&\n CTX=development-one\nkubectl --context $CTX delete pod x',
    'CTX=development-one; use() { CTX=$1; }; use production-workload; kubectl --context $CTX delete pod x',
    'CTX=development-one\nfor each in a b; do CTX=production-workload; done\nkubectl --context $CTX delete pod x',
    'case $E in *) case $E in x) CTX=development-one;; *) CTX=production-workload; kubectl --context $CTX delete pod x;; esac;; esac',
    'run() { "$@"; }; cmd=(kubectl --context production-workload); run "${cmd[@]}" delete pod x',
    'f() { local CTX=development-one; }; CTX=production-workload; f; kubectl --context $CTX delete pod x',
    'sudo $BIN/kubectl --context production-workload delete pod x',
  ]);

  // and one that surely ran is all there is
  all(null, [
    'CTX=production-workload; kubectl --context $CTX get pods; CTX=development-one; kubectl --context $CTX delete pod x',
    'if [ "$E" = a ]; then CTX=development-one; else CTX=development-two; fi; kubectl --context $CTX delete pod x',
    'case $E in a) CTX=development-one;; *) CTX=development-two;; esac; kubectl --context $CTX delete pod x',
    '[ "$E" = a ] && CTX=development-one || CTX=development-two; kubectl --context $CTX delete pod x',
    'cd /x && CTX=development-one\nkubectl --context $CTX delete pod x',
    'cmd=(kubectl --context development-one)\n[ -n "$NS" ] && cmd+=(-n "$NS")\n"${cmd[@]}" delete pod x',
    'CTX=production-workload; (CTX=development-one; kubectl --context $CTX delete pod x); kubectl --context $CTX get pods',
    'f() { local CTX=production-workload; kubectl --context $CTX get pods; }; CTX=development-one; f; kubectl --context $CTX delete pod x',
  ]);

  all(UNTOLD, [
    'kubectl delete pod x',
    'kubectl get pods; "$K" delete pod x',
    'none=(); kubectl --context "${none[0]}" delete pod x',
    'kubectl get pods; sudo -E $K rollout restart deploy/api',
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

test('a function in $(…), and a script the line writes and then runs, are read where they run', () => {
  const change = `${prod} delete pod x`;
  const wrote = `cat > /tmp/fix.sh <<'EOF'\n${change}\nEOF\n`;

  all(PROD, [
    `kprod() { ${prod} "$@"; }\nif [ -n "$(kprod delete pod x)" ]; then echo gone; fi`,
    `one() { ${change}; }; two() { one; }; echo "$(two)"`,
    `${wrote}cd /tmp && bash ./fix.sh`,
    `${wrote}source /tmp/fix.sh`,
    `${wrote}chmod +x /tmp/fix.sh\nsudo -E nohup /tmp/fix.sh &`,
    `${wrote}cat /tmp/fix.sh | sh`,
    `${wrote}bash < /tmp/fix.sh`,
    `${wrote}cp /tmp/fix.sh ./go && ./go`,
    `${wrote}out=$(/tmp/fix.sh)`,
    `F=$(mktemp); cat > "$F" <<'EOF'\n${change}\nEOF\nbash "$F"`,
    `cat > "$DIR/fix.sh" <<EOF\n${change}\nEOF\nzsh "$DIR/fix.sh"`,
    `cat > fix.sh <<'EOF'\nkubectl --context "$1" delete pod x\nEOF\nbash fix.sh production-workload`,
    `CTX=production-workload\ncat > fix.sh <<EOF\nkubectl --context $CTX delete pod x\nEOF\nCTX=development-one\nbash fix.sh`,
    `echo '${change}' | tee fix.sh && sh fix.sh`,
    `printf '#!/bin/sh\\n%s\\n' '${change}' > fix.sh; ./fix.sh`,
    `echo -e '#!/bin/sh\\n${change}' > fix.sh; ./fix.sh`,
    `eval "$(echo ${change})"`,
    `bash <(printf '%s' "${change}")`,
    `CTX=$(echo production-workload); kubectl --context $CTX delete pod x`,
    // a heredoc's own quotes end nothing around it
    `git commit -m "$(cat <<'EOF'\ndon't (yet\nEOF\n)" && ${change}`,
  ]);

  all(null, [
    `${wrote}shellcheck /tmp/fix.sh; bash -n /tmp/fix.sh; chmod +x /tmp/fix.sh; cat /tmp/fix.sh`,
    `cat > fix.sh <<'EOF'\n${prod} get pods\nEOF\nchmod +x fix.sh && ./fix.sh`,
    `cat > notes.md <<'EOF'\n${change}\nEOF\ngit add notes.md && git commit -F notes.md`,
    `body=$(cat <<'EOF'\n${change}\nEOF\n); gh pr create --body "$body"`,
    `kprod() { ${prod} "$@"; }; n=$(kprod get pods | wc -l); echo "$n"`,
    `cat > fix.sh <<'EOF'\nkubectl --context "$1" delete pod x\nEOF\nbash fix.sh development-one`,
    `git commit -m "$(cat <<'EOF'\ndon't ${change}\nEOF\n)" && ${prod} get pods`,
  ]);
});

test('a helper that hands its words on: a read asks nothing, a change does', () => {
  const run = 'run() { local ctx=$1; shift; kubectl --context "$ctx" "$@"; }\n';
  const two = 'run() {\n  ctx=$1 ns=$2 && shift 2 && kubectl --context "$ctx" -n "$ns" "$@"\n}\n';
  const maybe = 'run() { if [ "$1" = -v ]; then shift; fi; kubectl --context "$1" "$@"; }\n';

  all(PROD, [
    `${run}run production-workload delete pod x`,
    `${run}run development-one get pods; run production-workload rollout restart deploy/api`,
    `${two}run production-workload payments scale deploy/api --replicas 0`,
    `set -- --context production-workload delete pod x\nkubectl "$@"`,
  ]);

  all(null, [
    `${run}run production-workload get pods; run production-workload logs x; run development-one delete pod x`,
    `${two}run production-workload payments get pods`,
    `${two}for ctx in development-one production-workload; do run "$ctx" payments get pods; done`,
    `run() { echo "+ $*"; "$@"; }; run ${prod} get pods`,
    'set -- --context production-workload get pods\nkubectl "$@"',
  ]);

  // whether it shifted is not said
  all(UNTOLD, [`${maybe}run -v production-workload delete pod x`, `${maybe}run development-one delete pod x`]);
});

test('words from a pipe, a trap, an alias, a quote with a quote in it', () => {
  all(PROD, [
    `echo delete pod x | xargs ${prod}`,
    `printf 'get pods\\ndelete pod x\\n' | xargs -L1 ${prod}`,
    `printf 'development-one\\nproduction-workload\\n' | xargs -I{} kubectl --context {} delete pod x`,
    `echo production-workload | sort | xargs -I % sh -c 'kubectl --context % delete pod x'`,
    `cat words | xargs ${prod}`,
    `trap '${prod} delete pod x' EXIT; ls`,
    `alias k='kubectl ${at}'\nk get pods; k delete pod x`,
    `alias kubectl='kubectl ${at}'\nkubectl delete pod x`,
    `echo $'don\\'t' && ${prod} delete pod x`,
    `echo "$(echo $'don\\'t )')" && ${prod} delete pod x`,
    `${prod} get pods -o name | sed 's/^/kubectl ${at} delete /' | sh`,
    `perl -e 'print "${prod} delete pod x"' | tee log | bash`,
    `docker --log-level error run --rm acme/kubectl:1.30 ${at} delete pod x`,
    `mise exec kubectl@1.30 node -- ${prod} delete pod x`,
    `${prod} exec -it deploy/api -c app psql -h localhost`,
  ]);

  all(null, [
    `echo get pods | xargs ${prod}`,
    `${prod} get pods -o name | xargs -n1 ${prod} describe`,
    "git ls-files | xargs grep -n 'kubectl delete'; ls | xargs grep kubectl delete",
    'find . -name kubectl -type f; fd kubectl -t f; sudo grep kubectl delete',
    `trap 'rm -f x' EXIT; ${prod} get pods`,
    `alias k='kubectl ${at}'\nk get pods`,
    `echo $'don\\'t' && ${prod} get pods`,
    `${prod} get pods | awk '{print "${prod} logs " $1}' | sh`,
    "awk '/kubectl delete/ {print $2}' log | sort | head",
    'docker build -t acme/kubectl:1.30 . && docker push acme/kubectl:1.30 x',
    'mise install kubectl node; mise use kubectl@1.30; asdf install kubectl 1.30',
    `${prod} exec --help; ${prod} run x --image y --help; ${prod} debug -h`,
  ]);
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
    'kubectl get pods; "$K" run build; $GIT set-url x; helm -n $NS delete x', // no name, and no verb of kubectl's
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

  const py = (/** @type {string} */ code) => `python3 - <<'EOF'\nimport subprocess\n${code}\nEOF`;

  const js = (/** @type {string} */ code) =>
    `node <<'EOF'\nimport { execFileSync } from 'node:child_process';\n${code}\nEOF`;

  // a list over many lines, one added to another, a helper that is given its words
  all(PROD, [
    py('CTX = "production-workload"\nsubprocess.run(["kubectl", "--context", CTX, "delete", "pod", "x"])'),
    py('CTX = "production-workload"\nsubprocess.run(f"kubectl --context {CTX} delete pod x", shell=True)'),
    py(
      'def k(*args):\n    subprocess.run(["kubectl", "--context", "production-workload", *args])\nk("rollout", "restart", "deploy/api")',
    ),
    py(
      'def k(args):\n    subprocess.run("kubectl --context production-workload " + args, shell=True)\nk("scale deploy/api --replicas 0")',
    ),
    py(
      'cmd = ["kubectl", "--context", "production-workload"]\ncmd.append("delete")\ncmd.extend(["pod", "x"])\nsubprocess.run(cmd)',
    ),
    py(
      'subprocess.run(["bash", "-c", "kubectl --context production-workload get pods | xargs kubectl --context production-workload delete pod"])',
    ),
    py('p = subprocess.Popen(["ssh", "box", "kubectl", "--context", "production-workload", "delete", "pod", "x"])'),
    py(
      'subprocess.run(["kubectl", "--context", "production-workload", *(["-n", ns] if ns else []), "delete", "pod", "x"])',
    ),
    py('subprocess.run("kubectl --context production-workload delete pod x".split())'),
    py('import shlex\nsubprocess.run(["kubectl"] + shlex.split("--context production-workload delete pod x"))'),
    py(
      'open("fix.sh", "w").write("kubectl --context production-workload delete pod x")\nsubprocess.run(["bash", "fix.sh"])',
    ),
    py(
      'from kubernetes import client\nK = "kubectl"\nsubprocess.run([K, "--context", "production-workload", "delete", "pod", "x"])',
    ),
    py('verb = "delete"\nsubprocess.run(["kubectl", "--context", "production-workload", verb, "pod", "x"])'),
    py(
      'subprocess.run(\n    [\n        "kubectl",\n        "--context",\n        "production-workload",\n        "delete",  # don\'t\n        "pod",\n    ],\n    check=True,\n)',
    ),
    py('subprocess.run("kubectl --context production-workload "\n    "delete pod x", shell=True)'),
    js('execFileSync("kubectl", ["--context", "production-workload", "delete", "pod", "x"], { encoding: "utf8" });'),
    js(
      'const k = (...args) => execFileSync("kubectl", ["--context", "production-workload", ...args]);\nk("delete", "pod", "x");',
    ),
    js('const base = ["--context", "production-workload"];\nexecFileSync("kubectl", [...base, "delete", "pod", "x"]);'),
    js("const ctx = 'production-workload';\nexecSync(`kubectl --context ${ctx} delete pod x`);"),
    js('const { stdout } = await $`kubectl --context production-workload scale deploy/x --replicas=0`;'),
    "ruby -e '`kubectl --context production-workload delete pod x`'",
    "ruby -e 'system(*%w[kubectl --context production-workload delete pod x])'",
    'ruby -e \'system "kubectl", "--context", "production-workload", "delete", "pod", "x"\'',
    "perl -e 'system(qw(kubectl --context production-workload delete pod x))'",
    'perl -e \'exec "kubectl --context production-workload delete pod $ARGV[0]"\'',
    'osascript -e \'do shell script "kubectl --context production-workload delete pod x"\'',
    "python3 - delete pod x <<'EOF'\nimport subprocess, sys\nsubprocess.run(['kubectl', '--context', 'production-workload', *sys.argv[1:]])\nEOF",
    "cat > fix.py <<'EOF'\nimport os\nos.system('kubectl --context production-workload delete pod x')\nEOF\npython3 fix.py",
    'echo "import os; os.system(\'kubectl --context production-workload delete pod x\')" | python3',
    'deno eval \'new Deno.Command("kubectl", { args: ["--context", "production-workload", "delete", "pod", "x"] }).outputSync()\'',
    "poetry run python - <<'EOF'\nrun(['kubectl', '--context', 'production-workload', 'delete', 'pod', 'x'])\nEOF",
  ]);

  // more than one cluster, or a function's own
  all(UNTOLD, [
    py(
      'for ctx in ["development-one", "production-workload"]:\n    subprocess.run(["kubectl", "--context", ctx, "delete", "pod", "x"])',
    ),
    py(
      'CTX = "development-one"\ndef k(CTX, *rest):\n    subprocess.run(["kubectl", "--context", CTX, *rest])\nk("production-workload", "delete", "pod", "x")',
    ),
    py(
      'CTX = "development-one"\nif x:\n    CTX = "production-workload"\nsubprocess.run(["kubectl", "--context", CTX, "delete", "pod", "x"])',
    ),
    py('subprocess.run(["kubectl", "--context=" + ctx, "delete", "pod", "x"])'),
    js("for (const ctx of ['production-workload']) execSync(`kubectl --context ${ctx} delete pod x`);"),
  ]);

  all(null, [
    py('CTX = "development-one"\nsubprocess.run(["kubectl", "--context", CTX, "delete", "pod", "x"])'),
    py('CTX = "development-one"\nsubprocess.run(f"kubectl --context {CTX} delete pod x", shell=True)'),
    py(
      'for ctx in ["development-one", "production-workload"]:\n    print(ctx, subprocess.run(["kubectl", "--context", ctx, "get", "pods"]))',
    ),
    py(
      'import json\ndef k(*args):\n    return json.loads(subprocess.check_output(["kubectl", "--context", "production-workload", *args, "-o", "json"]))\nfor pod in k("get", "pods")["items"]:\n    print(pod["metadata"]["labels"]["app"], pod.get("label"), pod["set"])',
    ),
    py(
      'for line in open("log"):\n    if "kubectl delete" in line or line.startswith("kubectl apply"):\n        print(line)',
    ),
    py('for call in calls:\n    if "kubectl" in call and "delete" in call:\n        n += 1'),
    py('import shutil\nprint(shutil.which("kubectl"))\nprint({"delete": 1})'),
    py('import re\nprint(len(re.findall(r"kubectl (delete|apply)", open("x").read())))'),
    py('tools = {"kubectl": "1.30", "helm": "3"}\nprint(tools["kubectl"], "create")'),
    js(
      'const out = execFileSync("kubectl", ["--context", "production-workload", "get", "pods", "-o", "json"], { encoding: "utf8" });\nconsole.log(JSON.parse(out).items.length); // delete them by hand',
    ),
    js("// don't kubectl delete\nconsole.log(`kubectl delete ${1}`);"),
    js(
      'const k = args => execFileSync("kubectl", ["--context", "production-workload", ...args.split(" ")]);\nconsole.log(k("get pods"), k("logs x"));',
    ),
    py(
      'ns = "payments"\nout = subprocess.run(["kubectl", "--context", "production-workload", "-n", ns, "logs", pod, "--since=1h"], capture_output=True, text=True)\nprint(out.stdout.count("delete"))',
    ),
    'jq \'.x\' y | python3 -c \'import sys; print(sys.stdin.read().replace("kubectl", "k"))\'',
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
      'cmd=(kubectl --context production-workload); "${cmd[@]}" delete pod x',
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
