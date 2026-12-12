// A skill's files, read and saved by the editor (2026-12-12): one file of a skill the board lists, by its path inside
// the folder as its Files tab names it — never a link, never out of it; text alone, 256 kB at most. A save goes over the
// hash it opened, or is refused with the text as it is now; it keeps the file's mode and its CRLF lines. Where it may
// write: a project's skills, and yours in ~/.claude/skills — the one place under CLAUDE_DIR —, never an old command of
// yours, claude.ai's or a plugin's; a blank skill begun there too, never in synced/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestServer, tmpDir } from '../lib/testserver.mjs';
import { makeFixture } from '../scripts/fixture.mjs';

const hash = text => createHash('sha256').update(text).digest('hex');

const put = (srv, path, body) =>
  srv.api(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const skillFile = (dir, front, body = '# It\n\nDo it.\n') => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'SKILL.md'), `---\n${front}\n---\n\n${body}`);
  return join(dir, 'SKILL.md');
};

test(
  'a skill’s files: read, saved over what was opened, only where the board may write',
  { timeout: 60_000 },
  async () => {
    const root = tmpDir('peix-skfiles-');
    const repo = join(root, 'storefront');
    const claudeDir = join(root, 'claude');
    const deploy = join(repo, '.claude', 'skills', 'deploy');
    const mine = join(claudeDir, 'skills', 'mine');
    const synced = join(claudeDir, 'skills', 'synced', 'bucket-1', 'research');

    mkdirSync(join(repo, '.git'), { recursive: true });
    const skillMd = skillFile(deploy, 'name: deploy\ndescription: Ship the storefront');

    mkdirSync(join(deploy, 'scripts'), { recursive: true });
    writeFileSync(join(deploy, 'scripts', 'go.sh'), 'echo go\n');
    chmodSync(join(deploy, 'scripts', 'go.sh'), 0o750);
    writeFileSync(join(deploy, 'notes.md'), 'one\r\ntwo\r\n');
    writeFileSync(join(deploy, 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]));
    writeFileSync(join(deploy, 'huge.txt'), 'x'.repeat(300 * 1024));
    writeFileSync(join(root, 'secret.txt'), 'not the skill’s\n');
    symlinkSync(join(root, 'secret.txt'), join(deploy, 'out.txt'));
    const mineMd = skillFile(mine, 'name: mine\ndescription: Your own');

    mkdirSync(join(claudeDir, 'commands'), { recursive: true });
    writeFileSync(join(claudeDir, 'commands', 'standup.md'), '---\ndescription: The day\n---\nWrite it.\n');
    skillFile(synced, 'name: research\ndescription: Research a topic');
    makeFixture(claudeDir, [{ cwd: repo, title: 'Ship it', prompt: 'ship it', reply: 'shipped', at: new Date() }]);

    const srv = await startTestServer({ claudeDir });

    const file = (dir, path = '', known = '') =>
      srv.api(
        `api/skills/file?dir=${encodeURIComponent(dir)}&path=${encodeURIComponent(path)}${known ? `&known=${known}` : ''}`,
      );

    try {
      // ---- where it may write, on every skill the list names ----
      const list = await srv.api(`api/skills?cwd=${encodeURIComponent(repo)}`);
      const why = name => list.body.skills.find(skill => skill.name === name)?.writeWhy;

      assert.deepEqual(
        [why('deploy'), why('mine')],
        [null, null],
        'a project’s, and yours in ~/.claude/skills: the one place under it',
      );

      assert.match(why('standup'), /your skills alone/, 'not an old command of yours');
      assert.match(why('research'), /claude\.ai/, 'not claude.ai’s');

      // ---- read ----
      const opened = await file(deploy, 'SKILL.md');
      const text = readFileSync(skillMd, 'utf8');

      assert.equal(opened.status, 200);
      assert.equal(opened.body.text, text);
      assert.equal(opened.body.hash, hash(text));
      assert.equal(opened.body.writeWhy, null);
      assert.equal(opened.body.file, skillMd);

      assert.deepEqual(
        (await file(deploy, 'SKILL.md', hash(text))).body,
        { same: true, hash: hash(text) },
        'unmoved: no text',
      );

      assert.equal((await file(deploy, 'scripts/go.sh')).body.script, true, 'a script, by its execute bit');

      assert.deepEqual(
        [(await file(deploy, 'logo.png')).body.binary, (await file(deploy, 'logo.png')).body.text],
        [true, undefined],
        'not text: no text',
      );

      assert.equal((await file(deploy, 'huge.txt')).body.big, true);
      assert.match((await file(deploy, 'huge.txt')).body.writeWhy, /over 256 kB/);
      assert.equal((await file(deploy, 'out.txt')).status, 404, 'a link: not opened');
      assert.equal((await file(deploy, '../../../secret.txt')).status, 404, 'nothing out of its folder');
      assert.equal((await file(deploy, 'scripts/../../../../secret.txt')).status, 404);
      assert.equal((await file(join(root, 'nowhere'), 'SKILL.md')).status, 404, 'only a skill the board knows');

      // ---- saved over what was opened ----
      const next = text.replace('Ship the storefront', 'Ship the storefront to production');
      const saved = await put(srv, 'api/skills/file', { dir: deploy, path: 'SKILL.md', text: next, base: hash(text) });

      assert.equal(saved.status, 200);
      assert.equal(saved.body.hash, hash(next));
      assert.equal(readFileSync(skillMd, 'utf8'), next);

      // a chat changed it since: refused, with the text as it is now
      writeFileSync(skillMd, `${next}\n## 2. A step a chat added\n`);

      const late = await put(srv, 'api/skills/file', {
        dir: deploy,
        path: 'SKILL.md',
        text: `${next}mine\n`,
        base: hash(next),
      });

      assert.equal(late.status, 409);
      assert.equal(late.body.text, `${next}\n## 2. A step a chat added\n`);
      assert.equal(late.body.hash, hash(late.body.text));
      assert.equal(readFileSync(skillMd, 'utf8'), late.body.text, 'nothing written over it');

      // its mode kept; its CRLF lines kept
      assert.equal(
        (
          await put(srv, 'api/skills/file', {
            dir: deploy,
            path: 'scripts/go.sh',
            text: 'echo gone\n',
            base: hash('echo go\n'),
          })
        ).status,
        200,
      );

      assert.equal(statSync(join(deploy, 'scripts', 'go.sh')).mode & 0o777, 0o750);

      assert.equal(
        (
          await put(srv, 'api/skills/file', {
            dir: deploy,
            path: 'notes.md',
            text: 'one\ntwo\nthree\n',
            base: hash('one\r\ntwo\r\n'),
          })
        ).status,
        200,
      );

      assert.equal(readFileSync(join(deploy, 'notes.md'), 'utf8'), 'one\r\ntwo\r\nthree\r\n');

      // not text, too big, a link
      assert.equal(
        (await put(srv, 'api/skills/file', { dir: deploy, path: 'logo.png', text: 'x', base: '' })).status,
        400,
      );

      assert.equal(
        (await put(srv, 'api/skills/file', { dir: deploy, path: 'notes.md', text: 'x'.repeat(257 * 1024), base: '' }))
          .status,
        413,
      );

      assert.equal(
        (await put(srv, 'api/skills/file', { dir: deploy, path: 'out.txt', text: 'x', base: '' })).status,
        404,
      );

      assert.equal(readFileSync(join(root, 'secret.txt'), 'utf8'), 'not the skill’s\n');

      // ---- yours: the exception; your command, claude.ai's: never ----
      const yours = readFileSync(mineMd, 'utf8');

      assert.equal(
        (await put(srv, 'api/skills/file', { dir: mine, path: 'SKILL.md', text: `${yours}More.\n`, base: hash(yours) }))
          .status,
        200,
      );

      assert.equal(readFileSync(mineMd, 'utf8'), `${yours}More.\n`);
      const command = join(claudeDir, 'commands', 'standup.md');
      const said = readFileSync(command, 'utf8');

      assert.equal((await file(command)).body.text, said, 'read, a command by its own file');

      assert.equal(
        (await put(srv, 'api/skills/file', { dir: command, path: '', text: 'x', base: hash(said) })).status,
        403,
      );

      assert.equal(readFileSync(command, 'utf8'), said);
      const theirs = readFileSync(join(synced, 'SKILL.md'), 'utf8');

      assert.equal(
        (await put(srv, 'api/skills/file', { dir: synced, path: 'SKILL.md', text: 'x', base: hash(theirs) })).status,
        403,
      );

      // ---- a blank skill of yours ----
      const made = await srv.post('api/skills', {
        name: 'standup-notes',
        description: 'Notes for the standup',
        where: 'yours',
      });

      assert.equal(made.status, 201);
      assert.equal(made.body.file, join(claudeDir, 'skills', 'standup-notes', 'SKILL.md'));
      assert.match(readFileSync(made.body.file, 'utf8'), /^---\nname: standup-notes\n/);

      assert.equal(
        (await srv.post('api/skills', { name: 'synced', description: 'x', where: 'yours' })).status,
        400,
        'never synced/, claude.ai’s',
      );

      assert.equal(existsSync(join(claudeDir, 'skills', 'synced', 'SKILL.md')), false);
    } finally {
      await srv.stop();
    }
  },
);
