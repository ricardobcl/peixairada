// The board's own update (2026-11-06) takes only commits signed by a key in .github/allowed_signers, and follows a
// rewritten history only through .github/rewritten. The project is test/update-project.mjs's; the pull asked for is
// test/update.test.mjs.
import './env.mjs'; // first: server.mjs reads where its state lives as it is imported
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startTestServer, waitFor } from '../lib/testserver.mjs';
import { PAGE, project } from './update-project.mjs';

test(
  'only a signed commit is taken (2026-11-06): not one unsigned, nor one a key off the list signed — not even by update now; a key the list gains is trusted once a trusted one signed it',
  { timeout: 60_000 },
  async () => {
    const testProject = project();
    const srv = await startTestServer({ env: { ...testProject.env, UPDATE_QUIET_MS: '60000' } });
    const look = async (body = {}) => (await srv.post('api/update', body)).body;

    try {
      await waitFor(async () => (await srv.api('api/update')).body.checkout, { what: 'the checkout read at boot' });
      const first = testProject.head();

      const unsignedCommit = testProject.push({ 'public/index.html': `${PAGE}<!-- unsigned -->\n` }, 'unsigned', {
        sign: false,
      });

      let st = await look({ apply: true });

      assert.deepEqual(
        [st.why, st.sign.ok, st.sign.why, st.behind, testProject.head()],
        ['unsigned', false, 'is not signed', 1, first],
        'unsigned: said, not taken',
      );

      assert.deepEqual(
        st.commits.map(commit => [commit.h, commit.s]),
        [[unsignedCommit.slice(0, 7), 'unsigned']],
        'the commits it would take, named',
      );

      const stranger = testProject.keygen('stranger');

      testProject.push({ 'public/index.html': `${PAGE}<!-- a stranger -->\n` }, "a stranger's", { sign: stranger });
      // where the list went before 2026-11-27, a name of the server's pid in the temp folder: another account's to plant
      // first. Nothing reads it now, nor writes over it
      const planted = join(tmpdir(), `peixairada-signers.${srv.proc.pid}`);

      writeFileSync(planted, testProject.signers(stranger));
      st = await look({ apply: true });

      assert.deepEqual(
        [st.why, st.sign.why, testProject.head()],
        ['unsigned', 'is not signed by a key this board trusts', first],
      );

      assert.equal(
        readFileSync(planted, 'utf8'),
        testProject.signers(stranger),
        'the list went to a folder of its own',
      );

      rmSync(planted);

      // a stranger's commit that names its own key: the list at HEAD decides, not the one it brings
      testProject.push({ '.github/allowed_signers': testProject.signers(testProject.signer, stranger) }, 'trust me', {
        sign: stranger,
      });

      st = await look({ apply: true });
      assert.deepEqual([st.why, testProject.head()], ['unsigned', first]);

      // the same list signed by the trusted key: taken, and then the new key is trusted too
      const keyCommit = testProject.push(
        { '.github/allowed_signers': testProject.signers(testProject.signer, stranger), 'README.md': 'a second key\n' },
        'a second key',
      );

      st = await look({ apply: true });

      assert.deepEqual(
        [st.why, st.sign, testProject.head()],
        ['current', null, keyCommit],
        'the tip signed by a trusted key brings the commits under it',
      );

      const secondKeyCommit = testProject.push(
        { 'public/index.html': `${PAGE}<!-- the second key -->\n` },
        'by the second key',
        {
          sign: stranger,
        },
      );

      st = await look({ apply: true });
      assert.deepEqual([st.why, testProject.head()], ['current', secondKeyCommit]);
    } finally {
      await srv.stop();
    }
  },
);

test(
  "a rewritten history (2026-11-06) is followed when every commit here is one its tip names as rewritten, and signed — not unsigned, not over a commit of this checkout's own",
  { timeout: 90_000 },
  async () => {
    const testProject = project();
    const dev = join(testProject.root, 'dev');

    const srv = await startTestServer({ env: { ...testProject.env, UPDATE_QUIET_MS: '60000' } });
    const look = async (body = {}) => (await srv.post('api/update', body)).body;

    // every commit made again, a name taken out of the README, the rewrite signed throughout; its tip names the old ones
    const rewrite = (sign = true) => {
      const named = existsSync(join(dev, '.github/rewritten'))
        ? readFileSync(join(dev, '.github/rewritten'), 'utf8')
            .split('\n')
            .filter(line => /^[0-9a-f]{40}$/.test(line))
        : [];

      const old = [...named, ...testProject.git(dev, 'rev-list', 'HEAD').split('\n')]; // a rewrite of a rewrite names both

      for (const [setting, value] of [
        ['gpg.format', 'ssh'],
        ['user.signingkey', testProject.signer],
        ['commit.gpgsign', 'true'],
      ]) {
        testProject.git(dev, 'config', setting, value);
      }

      testProject.git(
        dev,
        'rebase',
        '-q',
        '--root',
        '--force-rebase',
        '--exec',
        "perl -pi -e 's/the old name/a name/' README.md; git add -A && git commit -q --amend --no-edit --allow-empty",
      );

      testProject.write(dev, { '.github/rewritten': `# the commits this history replaces\n${old.join('\n')}\n` });
      testProject.git(dev, 'add', '-A');
      testProject.git(dev, '-c', `commit.gpgsign=${sign}`, 'commit', '-q', '-m', 'the commits it replaces');
      testProject.git(dev, 'push', '-q', '--force');
      return testProject.git(dev, 'rev-parse', 'HEAD');
    };

    try {
      await waitFor(async () => (await srv.api('api/update')).body.checkout, { what: 'the checkout read at boot' });
      testProject.push({ 'README.md': 'tiny, with the old name\n' }, 'a line that names it');
      testProject.push({ 'public/index.html': `${PAGE}<!-- b -->\n` }, 'the page');
      let st = await look({ apply: true });

      assert.equal(st.why, 'current');
      const was = testProject.head();

      const unsignedRewrite = rewrite(false); // its tip unsigned: never followed

      st = await look({ apply: true });
      assert.deepEqual([st.why, st.rewritten, testProject.head()], ['unsigned', true, was]);

      const signedRewrite = rewrite();

      st = await look();

      assert.deepEqual(
        [st.why, st.rewritten, st.ahead > 0, st.fresh],
        ['off', true, true, 3],
        "said, as news: what is new is the line changed and the two lists (the unsigned rewrite's, rewritten in its turn)",
      );

      st = await look({ apply: true });

      assert.deepEqual(
        [
          st.why,
          testProject.head(),
          readFileSync(join(testProject.co, 'README.md'), 'utf8'),
          st.last.rewritten,
          st.last.count,
        ],
        ['current', signedRewrite, 'tiny, with a name\n', true, 3],
        'onto the rewritten history',
      );

      assert.notEqual(unsignedRewrite, signedRewrite);

      // a commit of this checkout's own, then another rewrite: diverged, as ever — never reset away
      const mine = testProject.commit({ 'mine.txt': 'mine\n' });

      rewrite();
      st = await look({ apply: true });
      assert.deepEqual([st.why, st.rewritten, testProject.head()], ['diverged', false, mine]);
    } finally {
      await srv.stop();
    }
  },
);
