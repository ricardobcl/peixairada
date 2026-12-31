// Routes: skills (2026-12-12, night, later still) — what chats can reach, how they used it, a state, a skill begun or
// copied into a folder, a skill's file read and saved by the editor, the marketplaces' offer. And agents, the other tab
// of Skills: the library, a page, the runs. (`/api/agents` is the new chat's picker's.)
import { agentLibrary, agentPage, copyAgent, makeAgent, readAgentFile, writeAgentFile } from '../agents/library.mjs';
import { json, jsonBody, NEXT } from '../http.mjs';
import {
  copySkill,
  gallery,
  makeSkill,
  readSkillFile,
  setSkillState,
  skillPage,
  skillsFor,
  writeSkillFile,
} from '../skills.mjs';
import { agentUsage, chatSkills, scanSkills, skillUsage } from '../skills-usage.mjs';

const SCAN_WAIT_MS = 200; // for a chat's own skills: a page has six connections, and each chat opened asks

const cwdsOf = url => url.searchParams.getAll('cwd').filter(cwd => cwd.startsWith('/'));

/** Skills: the list, a page, the uses, a state, a new one, a copy, the gallery. */
export async function skillRoutes(req, res, url, path) {
  let match;

  if (req.method === 'GET' && path === '/api/skills') return json(res, 200, skillsFor(cwdsOf(url))); // ?cwd=… each folder the list is for

  if (req.method === 'GET' && path === '/api/skills/page') {
    // one skill's SKILL.md, fields and files — a folder the list named, nothing else
    const result = skillPage(url.searchParams.get('dir') || '', cwdsOf(url));

    return json(res, result.code, result.error ? { error: result.error } : result);
  }

  if (req.method === 'GET' && path === '/api/skills/usage') {
    // every transcript's uses, read on first ask and then as they grow: `wait` holds the answer till the read is done
    const reading = scanSkills();

    if (url.searchParams.get('wait')) await reading;
    return json(res, 200, skillUsage());
  }

  if (req.method === 'GET' && (match = path.match(/^\/api\/sessions\/([\w-]+)\/skills$/))) {
    // the first read of every transcript takes seconds: what is known so far, `scanning` said, and the page asks again
    await Promise.race([scanSkills(), new Promise(resolve => setTimeout(resolve, SCAN_WAIT_MS))]);
    return json(res, 200, chatSkills(match[1]));
  }

  if (req.method === 'PUT' && path === '/api/skills/state') {
    // a skill's state in a folder: skillOverrides in its .claude/settings.local.json
    const body = await jsonBody(req);
    const result = setSkillState(body.cwd, body.name, body.state);

    return json(res, result.code, result.error ? { error: result.error } : result);
  }

  if (req.method === 'POST' && path === '/api/skills') {
    // a skill begun in a folder: its SKILL.md, for you to write
    const body = await jsonBody(req);
    const result = makeSkill(body.cwd, body.name, body.description, body.where);

    return json(res, result.code, result.error ? { error: result.error } : result);
  }

  if (req.method === 'GET' && path === '/api/skills/file') {
    // one of a skill's files, to edit: its text and hash; `known` a hash, only whether it moved
    const { code, ...out } = readSkillFile(
      url.searchParams.get('dir') || '',
      url.searchParams.get('path') || '',
      url.searchParams.get('known') || '',
    );

    return json(res, code, out);
  }

  if (req.method === 'PUT' && path === '/api/skills/file') {
    // a file saved over the text it was opened as (`base`, its hash), where the board may write
    const body = await jsonBody(req);
    const { code, ...out } = writeSkillFile(body.dir, body.path, body.text, body.base); // a 409 has the text as it is now

    return json(res, code, out);
  }

  if (req.method === 'POST' && path === '/api/skills/copy') {
    // a skill the board knows, copied into a folder's .claude/skills
    const body = await jsonBody(req);
    const result = copySkill(body.dir, body.cwd);

    return json(res, result.code, result.error ? { error: result.error } : result);
  }

  if (req.method === 'GET' && path === '/api/skills/gallery') return json(res, 200, gallery()); // the marketplaces you added, from their clones
  if (req.method === 'GET' && path === '/api/skills/agents') return json(res, 200, agentLibrary(cwdsOf(url))); // ?cwd=… each folder the list is for

  if (req.method === 'GET' && path === '/api/skills/agents/page') {
    // one agent's file and fields — a file the list named, nothing else
    const result = agentPage(url.searchParams.get('file') || '', cwdsOf(url));

    return json(res, result.code, result.error ? { error: result.error } : result);
  }

  if (req.method === 'POST' && path === '/api/skills/agents') {
    // an agent begun in a project or yours: its file, for you to write
    const body = await jsonBody(req);
    const result = makeAgent(body.cwd, body.name, body.description, body.where);

    return json(res, result.code, result.error ? { error: result.error } : result);
  }

  if (req.method === 'POST' && path === '/api/skills/agents/copy') {
    // an agent the board knows, copied into a folder's .claude/agents
    const body = await jsonBody(req);
    const result = copyAgent(body.file, body.cwd);

    return json(res, result.code, result.error ? { error: result.error } : result);
  }

  if (req.method === 'GET' && path === '/api/skills/agents/file') {
    // an agent's file, to edit: its text and hash; `known` a hash, only whether it moved
    const { code, ...out } = readAgentFile(url.searchParams.get('file') || '', url.searchParams.get('known') || '');

    return json(res, code, out);
  }

  if (req.method === 'PUT' && path === '/api/skills/agents/file') {
    // saved over the text it was opened as (`base`), where the board may write; a 409 has the text as it is now
    const body = await jsonBody(req);
    const { code, ...out } = writeAgentFile(body.file, body.text, body.base);

    return json(res, code, out);
  }

  if (req.method === 'GET' && path === '/api/skills/agents/usage') {
    // every run and each chat's listing, from the skills' one read of the transcripts
    const reading = scanSkills();

    if (url.searchParams.get('wait')) await reading;
    return json(res, 200, agentUsage());
  }

  return NEXT;
}
