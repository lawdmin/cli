#!/usr/bin/env node
import { chromium, request as http } from 'playwright';
import { createInterface } from 'node:readline/promises';
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { stdin, stdout, stderr, env } from 'node:process';

const help = `LawAdmin CLI (email code sign-in)
Usage: lawadmin [--browser] [--base URL] [--no-session] signup [--firm SLUG]
       lawadmin [--firm SLUG] [--browser] [--base URL] [--no-session] COMMAND [arguments]
       lawadmin logout
  signup   Register a new firm (requires confirmation)
  login    Enter your email to sign in (default when no command is given)
  session  Alias for login
  draft new
  firm save JSON_FILE
  brand upload-logo FILE [--slot header|footer|wordmark] [--request-id UUID]
  link-save JSON_FILE [JSON_FILE...]
  profiles list [--limit N] [--cursor UUID]
  profiles create JSON_FILE
  profiles history-add PROFILE_ID JSON_FILE
  entries list [--limit N] [--cursor UUID]
  entries get ID
  entries save JSON_FILE
  types list [--limit N] [--cursor KEY]
  types get ID
  assets list [--limit N] [--cursor UUID]
  assets get ID
  assets upload FILE [FILE...]
  template get
  template save JSON_FILE
  publication catalog
  publication changes [--site SITE_ID]
  publication history --site SITE_ID [--limit N] [--cursor UUID]
  publication site JSON_FILE
  publication prepare JSON_FILE

Enter the verification code from your email in the terminal. Type browser at the code prompt or use --browser for
browser sign-in instead. A successful sign-in is kept in a short-lived session
file for later commands; use --no-session for a one-shot sign-in and logout to
remove the session file. Publication approval is not a CLI command.
`;
const argv = process.argv.slice(2);
if (argv.includes('--help')) { stdout.write(help); process.exit(0); }
function takeOption(name, fallback) {
  const index = argv.indexOf(name);
  if (index < 0) return fallback;
  if (!argv[index + 1] || argv[index + 1].startsWith('--')) throw new Error(`Missing ${name}`);
  return argv.splice(index, 2)[1];
}
function takeFlag(name) {
  const index = argv.indexOf(name);
  if (index < 0) return false;
  argv.splice(index, 1);
  return true;
}
function takeArgOption(args, name) {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  if (!args[index + 1] || args[index + 1].startsWith('--')) throw new Error(`Missing ${name}`);
  return args.splice(index, 2)[1];
}
/** @param {unknown} value @returns {boolean} */
function validFirmSlug(value) {
  return typeof value === 'string' && /^[a-z0-9-]{1,63}$/.test(value);
}
function sessionPath() {
  const configured = env.LAWDMIN_SESSION_PATH;
  if (configured) {
    if (!isAbsolute(configured)) throw new Error('LAWDMIN_SESSION_PATH must be an absolute path');
    return configured;
  }
  return join(homedir(), '.config', 'lawadmin', 'session.json');
}
async function deleteSession() {
  await rm(sessionPath(), { force: true });
}
async function readStoredSession(base, firm) {
  let parsed;
  try { parsed = JSON.parse(await readFile(sessionPath(), 'utf8')); } catch { return null; }
  if (!parsed || parsed.version !== 1 || parsed.origin !== base.origin || !validFirmSlug(parsed.firm) || (firm && parsed.firm !== firm)) return null;
  if (!parsed.storageState || !parsed.expiresAt || Date.parse(parsed.expiresAt) <= Date.now()) {
    await deleteSession();
    return null;
  }
  return parsed;
}
async function saveSession(base, firm, client) {
  if (typeof client?.storageState !== 'function') return;
  const storageState = await client.storageState();
  const issuedAt = new Date();
  const record = {
    version: 1, origin: base.origin, firm,
    issuedAt: issuedAt.toISOString(),
    expiresAt: new Date(issuedAt.getTime() + 3600_000).toISOString(),
    storageState,
  };
  const path = sessionPath();
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await chmod(dirname(path), 0o700).catch(() => {});
  await writeFile(path, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  await chmod(path, 0o600);
}
/**
 * @param {import('playwright').APIRequestContext} client
 * @param {URL} url
 * @param {Record<string, unknown>} data
 * @param {string} [idempotencyKey]
 */
async function post(client, url, data, idempotencyKey = randomUUID()) {
  const response = await client.post(url.href, {
    headers: { origin: url.origin, 'idempotency-key': idempotencyKey, 'content-type': 'application/json' },
    data, maxRedirects: 0, timeout: 180000,
  });
  let json;
  try { json = await response.json(); } catch { throw new Error(`LawAdmin returned HTTP ${response.status()} without JSON`); }
  if (!response.ok()) {
    const error = new Error(`LawAdmin request failed (${response.status()}): ${json.error?.code ?? 'UNKNOWN'}`);
    error.status = response.status();
    error.code = json.error?.code ?? 'UNKNOWN';
    throw error;
  }
  return json.data;
}
function sniffImage(bytes) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) return 'image/gif';
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  throw new Error('Unsupported image file; use PNG, JPEG, GIF, or WebP');
}
async function postAsset(client, url, file, bytes, requestId) {
  const response = await client.post(url.href, {
    headers: { origin: url.origin, 'idempotency-key': requestId, 'content-type': sniffImage(bytes), 'x-filename': encodeURIComponent(basename(file)) },
    data: bytes, maxRedirects: 0, timeout: 180000,
  });
  let json;
  try { json = await response.json(); } catch { throw new Error(`LawAdmin returned HTTP ${response.status()} without JSON`); }
  if (!response.ok()) {
    const error = new Error(`LawAdmin request failed (${response.status()}): ${json.error?.code ?? 'UNKNOWN'}`);
    error.status = response.status();
    error.code = json.error?.code ?? 'UNKNOWN';
    throw error;
  }
  return json.data;
}

/**
 * @param {import('playwright').APIRequestContext} client
 * @param {URL} base
 * @param {import('node:readline/promises').Interface} prompt
 * @param {string} command
 * @param {string | undefined} firm
 */
async function createPrivateDraft(firm, invoke, prompt) {
  let cursor;
  let type;
  do {
    const page = await invoke({ action: 'types.list', ...(cursor ? { cursor } : {}) });
    type = page.items.find(item => item.key === 'digital_content' && item.lifecycle === 'active');
    cursor = page.nextCursor;
  } while (!type && cursor);
  if (!type) throw new Error('Ask a firm administrator to initialize the digital content type.');
  const title = (await prompt.question('Draft title: ')).trim();
  if (!title || title.length > 200) throw new Error('Enter a title of 1 to 200 characters.');
  const body = (await prompt.question('Draft text: ')).trim();
  if (!body || body.length > 100000) throw new Error('Enter draft text of 1 to 100000 characters.');
  stderr.write(`Private draft for ${firm}\n${JSON.stringify({ title, body }, null, 2)}\n`);
  if ((await prompt.question('Type CONFIRM to save: ')) !== 'CONFIRM') throw new Error('Cancelled');
  const requestId = randomUUID();
  const document = {
    typeVersionId: type.versionId, title, slug: `asset-${requestId}`,
    values: { kind: 'news', body, website: false }, relations: {}, media: {},
  };
  return invoke({ action: 'entries.save', requestId, typeId: type.id, document }, requestId);
}

async function terminalSignup(client, base, prompt, firm) {
  const auth = data => post(client, new URL('/api/cli/v1/auth', base), data);
  const email = (await prompt.question('Email: ')).trim();
  await auth({ action: 'send', purpose: 'signup', email });
  const code = (await prompt.question('Verification code from your email: ')).trim();
  await auth({ action: 'verify', email, code });
  const name = await prompt.question('Firm name: ');
  const slug = firm ?? (await prompt.question('Firm subdomain: ')).trim();
  const lawyer = await prompt.question('Lawyer name: ');
  const bar = await prompt.question('Bar association: ');
  const number = await prompt.question('Attorney registration number: ');
  const result = await auth({ action: 'signup', firm: { name, slug, lawyer, bar, number } });
  return result.firm;
}

async function waitForBrowser(check, page) {
  const deadline = Date.now() + 15 * 60_000;
  while (Date.now() < deadline && !page.isClosed()) {
    const result = await check();
    if (result) return result;
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw new Error('Browser sign-in ended or timed out. Run the command again to continue.');
}

function parseLimit(value, max) {
  if (value === undefined) return undefined;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > max) throw new Error(`--limit must be an integer between 1 and ${max}`);
  return limit;
}

function isRequestUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

async function readJsonFile(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function main() {
  let firm = takeOption('--firm');
  const requestedFirm = firm;
  const base = new URL(takeOption('--base', 'https://app.lawdmin.com'));
  if (base.username || base.password || base.search || base.hash || base.pathname !== '/' || !((base.protocol === 'https:' && base.hostname === 'app.lawdmin.com' && !base.port) || (base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname)))) throw new Error('Use https://app.lawdmin.com or a local development origin');
  const useBrowser = takeFlag('--browser');
  const noSession = takeFlag('--no-session');
  const [requestedCommand = 'login', ...args] = argv;
  const command = requestedCommand === 'login' ? 'session' : requestedCommand;

  if (command === 'logout') {
    if (args.length) throw new Error('Unknown command or arguments; use --help');
    await deleteSession();
    stdout.write(`${JSON.stringify({ loggedOut: true }, null, 2)}\n`);
    return;
  }

  const groupCommands = {
    firm: ['save'],
    brand: ['upload-logo'],
    profiles: ['list', 'create', 'history-add'],
    entries: ['list', 'get', 'save'],
    types: ['list', 'get'],
    assets: ['list', 'get', 'upload'],
    template: ['get', 'save'],
    publication: ['catalog', 'changes', 'history', 'site', 'prepare'],
  };
  const isGroup = Object.hasOwn(groupCommands, command ?? '');
  const guidedDraft = command === 'draft' && args.length === 1 && args[0] === 'new';
  if (!guidedDraft && !['signup', 'session', 'link-save'].includes(command) && !isGroup) throw new Error('Unknown command or arguments; use --help');
  if (isGroup && !groupCommands[command].includes(args[0])) throw new Error('Unknown command or arguments; use --help');
  if (['signup', 'session'].includes(command) && args.length) throw new Error('Unknown command or arguments; use --help');
  if (firm !== undefined && !validFirmSlug(firm)) throw new Error('Specify a valid --firm slug');
  if (command === 'link-save' && (!args.length || args.length > 20)) throw new Error('Specify between 1 and 20 JSON files');

  // Validate group arguments before any sign-in.
  let plan = null;
  if (isGroup) {
    const [sub, ...rest] = args;
    const working = [...rest];
    if (command === 'brand') {
      const slot = takeArgOption(working, '--slot') ?? 'header';
      const requestId = takeArgOption(working, '--request-id') ?? randomUUID();
      if (!['header', 'footer', 'wordmark'].includes(slot)) throw new Error('Use --slot header, footer, or wordmark');
      if (!isRequestUuid(requestId)) throw new Error('--request-id must be a UUID');
      if (working.length !== 1 || working[0].startsWith('--')) throw new Error('Specify one logo image file');
      plan = { fileWrite: 'brand.upload-logo', files: working, slot, requestId };
    } else if (command === 'profiles' && sub === 'history-add') {
      const [profileId, file] = working;
      if (working.length !== 2 || !isRequestUuid(profileId) || file.startsWith('--')) {
        throw new Error('Specify PROFILE_ID (UUID) and one JSON file');
      }
      plan = { fileWrite: 'profiles.history-add', profileId, files: [file] };
    } else if (sub === 'list') {
      const limit = parseLimit(takeArgOption(working, '--limit'), 100);
      const cursor = takeArgOption(working, '--cursor');
      if (working.length) throw new Error('Unknown command or arguments; use --help');
      plan = { action: `${command}.list`, ...(limit ? { limit } : {}), ...(cursor ? { cursor } : {}) };
    } else if (sub === 'get' && command !== 'template') {
      if (working.length !== 1) throw new Error('Specify one ID');
      plan = { action: `${command}.get`, id: working[0] };
    } else if (command === 'template' && sub === 'get') {
      if (working.length) throw new Error('Unknown command or arguments; use --help');
      plan = { action: 'template.get' };
    } else if (command === 'publication' && sub === 'catalog') {
      if (working.length) throw new Error('Unknown command or arguments; use --help');
      plan = { action: 'publication.catalog' };
    } else if (command === 'publication' && sub === 'changes') {
      const siteId = takeArgOption(working, '--site');
      if (working.length) throw new Error('Unknown command or arguments; use --help');
      plan = { action: 'publication.changes', ...(siteId ? { siteId } : {}) };
    } else if (command === 'publication' && sub === 'history') {
      const siteId = takeArgOption(working, '--site');
      const limit = parseLimit(takeArgOption(working, '--limit'), 50);
      const cursor = takeArgOption(working, '--cursor');
      if (!siteId || working.length) throw new Error('Specify --site SITE_ID');
      plan = { action: 'publication.history', siteId, ...(limit ? { limit } : {}), ...(cursor ? { cursor } : {}) };
    } else {
      // save, upload, site, prepare are file-driven writes handled after sign-in.
      plan = { fileWrite: `${command}.${sub}`, files: working };
      if (!working.length) throw new Error('Specify a JSON file');
      if (command !== 'assets' && working.length !== 1) throw new Error('Specify one JSON file');
      if (command === 'assets') {
        const requestId = takeArgOption(working, '--request-id');
        if (requestId && working.length !== 1) throw new Error('--request-id requires one file');
        plan.requestId = requestId;
        plan.files = working;
        if (!working.length) throw new Error('Specify an image file');
      }
    }
  }

  let prompt = null;
  const getPrompt = () => {
    if (!stdin.isTTY || !stderr.isTTY) throw new Error('An interactive terminal is required for sign-in and review');
    prompt ??= createInterface({ input: stdin, output: stderr });
    return prompt;
  };
  let browser, client;
  try {
    const endpoint = () => new URL(`/api/cli/v1?firm=${encodeURIComponent(firm)}`, base);
    const invoke = (data, key) => post(client, endpoint(), data, key);

    let session = null;
    let reused = false;
    const stored = (!noSession && command !== 'signup') ? await readStoredSession(base, firm) : null;
    if (stored) {
      try {
        firm = stored.firm;
        client = await http.newContext({ storageState: stored.storageState });
        session = await invoke({ action: 'session' });
        reused = true;
      } catch (error) {
        await client?.dispose().catch(() => {});
        client = undefined;
        if (error?.status !== 401) throw error;
        firm = requestedFirm;
        await deleteSession();
      }
    }
    if (!session) {
      if (command === 'signup') {
        const confirmation = await getPrompt().question(
          'Register a new firm? Type SIGNUP to continue. For an existing firm, use ldm --firm SLUG login: ',
        );
        if (confirmation !== 'SIGNUP') throw new Error('New firm signup cancelled');
      }
      let verifiedUser;
      if (command !== 'signup') {
        const activePrompt = getPrompt();
        client = await http.newContext();
        let page;
        async function open(path) {
          if (!page) {
            try { browser = await chromium.launch({ headless: false }); }
            catch { browser = await chromium.launch({ channel: 'chrome', headless: false }); }
            const context = await browser.newContext({ storageState: await client.storageState() });
            await client.dispose();
            client = context.request;
            page = await context.newPage();
          }
          await page.goto(new URL(path, base).href);
        }
        const auth = data => post(client, new URL('/api/cli/v1/auth', base), data);
        const email = (await activePrompt.question('Email: ')).trim().toLowerCase();
        await auth({ action: 'send', purpose: 'onboard', email });
        const code = useBrowser ? 'browser' : (await activePrompt.question('Verification code (or type browser): ')).trim();
        async function access() {
          const state = await auth({ action: 'access' });
          if (state.email?.toLowerCase() !== email) throw new Error('The browser signed in with a different email.');
          return state;
        }
        if (code.toLowerCase() === 'browser') {
          await open('/login/cli');
          await page.getByLabel('이메일', { exact: true }).fill(email);
          stderr.write('Complete sign-in in the opened browser.\n');
          await waitForBrowser(async () => {
            try { return await access(); }
            catch (error) { if (error.code !== 'LOGIN_REQUIRED') throw error; }
          }, page);
        } else {
          await auth({ action: 'verify', email, code });
        }
        let state = await access();
        if (!state.firms.length) {
          if (!state.signupEnabled) throw new Error('Firm access is required. Ask your firm administrator for an invitation.');
          await open('/signup/setup');
          stderr.write('Complete web signup. The command will continue when your firm is available.\n');
          state = await waitForBrowser(async () => {
            const current = await access();
            if (current.firms.length) return current;
          }, page);
        }
        if (!firm) firm = state.firms.length === 1 ? state.firms[0] :
          (await activePrompt.question('Select a firm (' + state.firms.join(', ') + '): ')).trim();
        if (!validFirmSlug(firm) || !state.firms.includes(firm)) throw new Error('Firm access required for the selected firm.');
        verifiedUser = state.userId;
        try { session = await invoke({ action: 'session' }); }
        catch (error) {
          if (error.code !== 'MFA_REQUIRED') throw error;
          await open('/auth/mfa?next=' + encodeURIComponent('/admin?firm=' + firm));
          stderr.write('Complete staff MFA in the opened browser.\n');
          session = await waitForBrowser(async () => {
            try { return await invoke({ action: 'session' }); }
            catch (err) { if (err.code !== 'MFA_REQUIRED') throw err; }
          }, page);
        }
        if (browser) {
          const storageState = await client.storageState();
          await browser.close();
          browser = undefined;
          client = await http.newContext({ storageState });
          session = await invoke({ action: 'session' });
        }
        if (!verifiedUser || verifiedUser !== session.userId) throw new Error('Signed-in account changed.');
      } else if (useBrowser) {
        browser = await chromium.launch({ headless: false });
        const context = await browser.newContext();
        client = context.request;
        const page = await context.newPage();
        const activePrompt = getPrompt();
        await page.goto(new URL('/signup', base).href);
        await activePrompt.question('Complete signup in the opened browser, then press Enter here: ');
        if (!firm) firm = (await activePrompt.question('Enter the new firm subdomain: ')).trim();
      } else {
        client = await http.newContext();
        firm = await terminalSignup(client, base, getPrompt(), firm);
      }
      if (!validFirmSlug(firm)) throw new Error('Invalid firm subdomain');
      session ??= await invoke({ action: 'session' });
      if (!noSession) await saveSession(base, firm, client);
    }
    if (!validFirmSlug(firm)) throw new Error('Invalid firm subdomain');

    let result = session;
    if (command === 'signup') stderr.write('Firm membership verified. Platform administrator verification is required before website delivery.\n');
    if (guidedDraft) {
      result = await createPrivateDraft(firm, invoke, getPrompt());
    } else if (command === 'link-save') {
      const drafts = await Promise.all(args.map(async path => JSON.parse(await readFile(path, 'utf8'))));
      if (drafts.some(item => !item.requestId || !item.fields) || new Set(drafts.map(item => item.requestId)).size !== drafts.length) throw new Error('Each JSON file needs unique requestId and fields');
      stderr.write(`Save private content drafts\n${JSON.stringify(drafts.map(item => item.fields), null, 2)}\n`);
      if ((await getPrompt().question('Type CONFIRM to continue: ')) !== 'CONFIRM') throw new Error('Cancelled');
      result = [];
      try { for (const { requestId, fields } of drafts) result.push(await invoke({ action: 'link.save', requestId, fields }, requestId)); }
      catch (error) { error.completed = result; if (error?.status === 401 && !noSession) await deleteSession(); throw error; }
    } else if (plan && !plan.fileWrite) {
      const { action, ...body } = plan;
      try { result = await invoke({ action, ...body }); }
      catch (error) { if (error?.status === 401 && !noSession) await deleteSession(); throw error; }
    } else if (plan?.fileWrite) {
      result = await runFileWrite({ plan, client, base, firm, invoke, postAsset, getPrompt });
    }
    void reused;
    stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally { prompt?.close(); if (browser) await browser.close(); else await client?.dispose(); }
}

async function runFileWrite({ plan, client, base, firm, invoke, postAsset, getPrompt }) {
  const action = plan.fileWrite;
  if (action === 'brand.upload-logo') {
    const [file] = plan.files;
    const { slot, requestId } = plan;
    const info = await stat(file);
    if (!info.isFile() || info.size > 20 * 1024 * 1024) throw new Error('Specify an image file no larger than 20 MiB');
    const bytes = await readFile(file);
    sniffImage(bytes);
    stderr.write(`Review brand logo upload\n${JSON.stringify({ firm, slot, file, bytes: bytes.length, requestId }, null, 2)}\n`);
    if ((await getPrompt().question('Type CONFIRM to continue: ')) !== 'CONFIRM') throw new Error('Cancelled');
    const url = new URL('/api/cli/v1/assets/brand-logo', base);
    url.search = new URLSearchParams({ firm, slot }).toString();
    const logo = await postAsset(client, url, file, bytes, requestId);
    if (!logo?.id || logo.slot !== slot) throw new Error('LawAdmin did not confirm the draft logo assignment');
    return { ...logo, requestId };
  }
  if (action === 'assets.upload') {
    const files = plan.files;
    const summaries = [];
    for (const file of files) {
      const info = await stat(file);
      summaries.push({ file, bytes: info.size });
    }
    stderr.write(`Upload private images\n${JSON.stringify(summaries, null, 2)}\n`);
    if ((await getPrompt().question('Type CONFIRM to continue: ')) !== 'CONFIRM') throw new Error('Cancelled');
    const url = new URL(`/api/cli/v1/assets?firm=${encodeURIComponent(firm)}`, base);
    const results = [];
    for (const file of files) {
      const requestId = plan.requestId ?? randomUUID();
      const bytes = await readFile(file);
      const data = await postAsset(client, url, file, bytes, requestId);
      results.push({ file, requestId, ...data });
    }
    return results.length === 1 ? results[0] : results;
  }
  const file = plan.files[0];
  const payload = await readJsonFile(file);
  if (!payload || typeof payload !== 'object' || !payload.requestId) throw new Error('JSON file needs requestId');
  const { requestId } = payload;
  let summary;
  let body;
  if (action === 'firm.save') {
    const { fields } = payload;
    const allowedFields = ['name', 'description', 'phoneDisplay', 'phone', 'email', 'address', 'hours', 'mapUrl'];
    if (!fields || typeof fields !== 'object' || Array.isArray(fields) || !Object.keys(fields).length ||
        Object.entries(fields).some(([key, value]) => !allowedFields.includes(key) || typeof value !== 'string')) {
      throw new Error('firm save JSON needs a non-empty fields object containing only firm information strings');
    }
    if (Object.keys(payload).some(key => key !== 'requestId' && key !== 'fields')) {
      throw new Error('firm save JSON only accepts requestId and fields at the top level');
    }
    if (!isRequestUuid(requestId)) {
      throw new Error('firm save JSON needs a UUID for requestId');
    }
    summary = { firm, fields };
    body = { action, requestId, fields };
  } else if (action === 'profiles.history-add' || action === 'profiles.create') {
    const { entries } = payload;
    const create = action === 'profiles.create';
    const allowedKeys = create ? ['requestId', 'name', 'jobTitle', 'entries'] : ['requestId', 'entries'];
    const categories = ['학력', '경력', '주요사건', '방송출연', '수상', '자문', '강의'];
    if (!isRequestUuid(requestId) || Object.keys(payload).some(key => !allowedKeys.includes(key)) ||
        !Array.isArray(entries) || entries.length < 1 || entries.length > 200) {
      throw new Error('History JSON needs a UUID requestId, 1–200 entries, and only the supported fields');
    }
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || Object.keys(entry).some(key => !['category', 'period', 'content'].includes(key)) ||
          !categories.includes(entry.category) || typeof entry.period !== 'string' ||
          typeof entry.content !== 'string' || !entry.content.trim() || entry.content.trim().length > 2000) {
        throw new Error('Each history entry needs a category, period and content');
      }
      const period = entry.period.trim();
      const dates = /^(\d{4})(?:\s*[-–~]\s*(\d{4}|현재))?$/.exec(period);
      if (period.length > 30 || (period && (!dates || (dates[2] && dates[2] !== '현재' && dates[2] < dates[1])))) {
        throw new Error('Use a year or ascending year range for period (for example 2020–2022 or 2025–현재)');
      }
    }
    if (create) {
      const { name, jobTitle } = payload;
      if ([name, jobTitle].some(value => typeof value !== 'string' || !value.trim() || value.trim().length > 200)) {
        throw new Error('Profile JSON needs name and jobTitle, each 1–200 characters');
      }
      const draft = { name: name.trim(), jobTitle: jobTitle.trim(), entries };
      summary = { firm, visibility: 'private', ...draft };
      body = { action, requestId, ...draft };
    } else {
      summary = { firm, profileId: plan.profileId, entries };
      body = { action, requestId, id: plan.profileId, entries };
    }
  } else if (action === 'entries.save') {
    if (!payload.typeId || !payload.document) throw new Error('entries save JSON needs typeId and document');
    summary = { requestId, id: payload.id ?? null, typeId: payload.typeId, title: payload.document.title ?? null, slug: payload.document.slug ?? null };
    body = { action, requestId, ...(payload.id ? { id: payload.id } : {}), ...(payload.expectedRevision ? { expectedRevision: payload.expectedRevision } : {}), typeId: payload.typeId, document: payload.document };
  } else if (action === 'template.save') {
    summary = {
      requestId,
      pages: payload.expected?.pages ?? [],
      structureRevision: payload.expected?.structure ?? null,
      settingsRevision: payload.expected?.settings ?? null,
      replacementPaths: (payload.replacements ?? []).map(item => item.path),
      replacementCount: (payload.replacements ?? []).length,
    };
    body = { action, requestId, structure: payload.structure, settings: payload.settings, expected: payload.expected, replacements: payload.replacements };
  } else if (action === 'publication.site') {
    if (!payload.hostname) throw new Error('publication site JSON needs hostname');
    summary = { requestId, hostname: payload.hostname };
    body = { action, requestId, hostname: payload.hostname };
  } else if (action === 'publication.prepare') {
    if (!payload.siteId || payload.generation === undefined || !payload.selections) throw new Error('publication prepare JSON needs siteId, generation and selections');
    summary = {
      requestId, siteId: payload.siteId, generation: payload.generation, savedVersionId: payload.savedVersionId ?? null,
      entries: payload.selections.entries?.length ?? 0, pages: payload.selections.pages?.length ?? 0,
      profileIds: payload.selections.profileIds?.length ?? 0, practiceIds: payload.selections.practiceIds?.length ?? 0,
      settingsRevisionId: payload.selections.settingsRevisionId ?? null,
    };
    body = { action, requestId, ...(payload.savedVersionId ? { savedVersionId: payload.savedVersionId } : {}), siteId: payload.siteId, generation: payload.generation, selections: payload.selections };
  } else {
    throw new Error('Unknown command or arguments; use --help');
  }
  stderr.write(`Review write\n${JSON.stringify(summary, null, 2)}\n`);
  if ((await getPrompt().question('Type CONFIRM to continue: ')) !== 'CONFIRM') throw new Error('Cancelled');
  return invoke(body, requestId);
}

main().catch(error => { stderr.write(`${error.message}\n`); if (error.completed) stderr.write(`Completed actions: ${JSON.stringify(error.completed)}\n`); process.exitCode = 1; });
