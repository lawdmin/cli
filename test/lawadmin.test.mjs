import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const cli = new URL('../lawadmin.mjs', import.meta.url);
function run(...args) { return spawnSync(process.execPath, [cli.pathname, ...args], { encoding: 'utf8', timeout: 10000, env: { ...process.env, LAWDMIN_SESSION_PATH: '/tmp/lawadmin-cli-no-session-test/session.json' } }); }
test('help exposes session and draft upload commands', () => {
  const result = run('--help');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /signup/);
  assert.match(result.stdout, /session/);
  assert.match(result.stdout, /login.*existing firm/);
  assert.match(result.stdout, /link-save/);
  assert.match(result.stdout, /entries list/);
  assert.match(result.stdout, /assets upload/);
  assert.match(result.stdout, /publication prepare/);
  assert.match(result.stdout, /logout/);
  assert.doesNotMatch(result.stdout, /channel-import|publication-approve|dns-apply/);
});
test('archived operations are rejected before opening a browser', () => {
  for (const command of ['channel-connect', 'link-preview', 'publication-approve', 'dns-apply']) {
    const result = run('--firm', 'demo', command);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown command/);
  }
});
test('requires an interactive terminal', () => {
  const result = run('--firm', 'demo', 'session');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /interactive terminal/);
});
test('rejects untrusted login origins', () => {
  const result = run('--firm', 'demo', '--base', 'https://attacker.invalid', 'session');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Use https:\/\/app\.lawdmin\.com/);
});

test('signup requires an interactive terminal without requiring a firm first', () => {
  const result = run('signup');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /interactive terminal/);
});
test('signup rejects untrusted origins before opening a browser', () => {
  const result = run('--base', 'https://attacker.invalid', 'signup');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Use https:\/\/app\.lawdmin\.com/);
});

test('signup verifies the new firm session in the CLI entry point', () => {
  for (const entry of [cli]) {
    const fixture = new URL('./fixtures/signup-mock.mjs', import.meta.url);
    const runSignup = denied => spawnSync(process.execPath, ['--import', fixture.pathname, entry.pathname, '--browser', 'signup'], {
      encoding: 'utf8', timeout: 10000, env: { ...process.env, TEST_SIGNUP_DENIED: denied ? '1' : '0', LAWDMIN_SESSION_PATH: '/tmp/lawadmin-cli-no-session-test/session.json' },
    });
    const success = runSignup(false);
    assert.equal(success.status, 0, success.stderr);
    assert.equal(JSON.parse(success.stdout).firm, 'new-firm');
    assert.match(success.stderr, /Platform administrator verification/);
    const failure = runSignup(true);
    assert.equal(failure.status, 1);
    assert.match(failure.stderr, /FIRM_ACCESS_REQUIRED/);
    assert.equal(failure.stdout, '');
  }
});

test('default commands use email codes and carry verified cookies to staff operations', async t => {
  const { createServer } = await import('node:http');
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const actions = [];
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const command = JSON.parse(body);
    actions.push(command);
    const auth = req.url === '/api/cli/v1/auth';
    const verified = req.headers.cookie === 'verified=yes';
    let allowed = false;
    if (auth && command.action === 'send') allowed = true;
    if (auth && command.action === 'verify' && command.code === '123456') {
      res.setHeader('Set-Cookie', 'verified=yes; HttpOnly; Path=/');
      allowed = true;
    }
    if (verified && (auth ? command.action === 'signup' : req.url === '/api/cli/v1?firm=demo')) allowed = true;
    res.writeHead(allowed ? 200 : 401, { 'content-type': 'application/json' });
    res.end(JSON.stringify(allowed ? { data: { firm: 'demo' } } : { error: { code: 'DENIED' } }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const dir = await mkdtemp(join(tmpdir(), 'lawadmin-cli-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'draft.json');
  await writeFile(file, JSON.stringify({ requestId: 'draft-1', fields: { title: 'Private draft' } }));
  const fixture = new URL('./fixtures/terminal-prompts.mjs', import.meta.url);
  const base = 'http://127.0.0.1:' + server.address().port;
  async function invoke(args, answers) {
    actions.length = 0;
    return promisify(execFile)(process.execPath, ['--import', fixture.pathname, cli.pathname, '--base', base, ...args], {
      env: { ...process.env, TEST_ANSWERS: JSON.stringify(answers) }, timeout: 10000,
    });
  }
  await assert.rejects(invoke(['--no-session', 'signup'], ['']), /New firm signup cancelled/);
  assert.deepEqual(actions, []);
  await invoke(['--no-session', 'signup'], ['SIGNUP', 'staff@example.test', '123456', 'Example', 'demo', 'Applicant', 'Bar', '123']);
  assert.deepEqual(actions.map(a => a.action), ['send', 'verify', 'signup', 'session']);
  assert.equal(actions[0].purpose, 'signup');
  assert.equal(actions[2].firm.number, '123');
  for (const command of ['login', 'session']) {
    await invoke(['--firm', 'demo', '--no-session', command], ['staff@example.test', '123456']);
    assert.equal(actions[0].purpose, 'staff');
    assert.deepEqual(actions.map(a => a.action), ['send', 'verify', 'session']);
  }
  await invoke(['--firm', 'demo', '--no-session', 'link-save', file], ['staff@example.test', '123456', 'CONFIRM']);
  assert.deepEqual(actions.map(a => a.action), ['send', 'verify', 'session', 'link.save']);
  await assert.rejects(invoke(['--firm', 'demo', '--no-session', 'link-save', file], ['staff@example.test', '000000']), /DENIED/);
  assert.deepEqual(actions.map(a => a.action), ['send', 'verify']);
});

test('session file is reused, writes use stable idempotency keys, and logout removes it', async t => {
  const { createServer } = await import('node:http');
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  const { mkdtemp, writeFile, rm, stat, access } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const actions = [];
  const keys = [];
  const server = createServer(async (req, res) => {
    if (req.url.startsWith('/api/cli/v1/assets')) {
      actions.push({ action: 'assets.upload' });
      keys.push(req.headers['idempotency-key']);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: { id: 'asset-1', revision: 1 } }));
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const command = JSON.parse(body);
    actions.push(command);
    keys.push(req.headers['idempotency-key']);
    const auth = req.url === '/api/cli/v1/auth';
    const verified = (req.headers.cookie ?? '').includes('verified=yes');
    let allowed = false;
    if (auth && command.action === 'send') allowed = true;
    if (auth && command.action === 'verify' && command.code === '123456') {
      res.setHeader('Set-Cookie', 'verified=yes; HttpOnly; Path=/');
      allowed = true;
    }
    if (verified && !auth) allowed = true;
    let data = { firm: 'demo', organizationId: 'org-1', userId: 'user-1', access: null };
    if (command.action === 'entries.list') data = { items: [{ id: 'entry-1' }], nextCursor: null };
    if (command.action === 'entries.save') data = { id: 'entry-1', revision: 2 };
    if (command.action === 'publication.prepare') data = { id: 'release-1', digest: 'd'.repeat(64), generation: 1 };
    res.writeHead(allowed ? 200 : 401, { 'content-type': 'application/json' });
    res.end(JSON.stringify(allowed ? { data } : { error: { code: 'DENIED' } }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const dir = await mkdtemp(join(tmpdir(), 'lawadmin-cli-session-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sessionFile = join(dir, 'session.json');
  const entryFile = join(dir, 'entry.json');
  const requestId = '10000000-0000-4000-8000-000000000009';
  await writeFile(entryFile, JSON.stringify({ requestId, typeId: '10000000-0000-4000-8000-000000000002', document: { typeVersionId: '10000000-0000-4000-8000-000000000003', title: 'T', slug: 't', values: {}, relations: {}, media: {} } }));
  const prepareFile = join(dir, 'prepare.json');
  await writeFile(prepareFile, JSON.stringify({ requestId, siteId: '10000000-0000-4000-8000-000000000004', generation: 0, selections: { entries: [], pages: [], profileIds: [], practiceIds: [], settingsRevisionId: null } }));
  const fixture = new URL('./fixtures/terminal-prompts.mjs', import.meta.url);
  const base = 'http://127.0.0.1:' + server.address().port;
  async function invoke(args, answers) {
    actions.length = 0; keys.length = 0;
    return promisify(execFile)(process.execPath, ['--import', fixture.pathname, cli.pathname, '--base', base, ...args], {
      env: { ...process.env, LAWDMIN_SESSION_PATH: sessionFile, TEST_ANSWERS: JSON.stringify(answers) }, timeout: 10000,
    });
  }
  // First command signs in and writes the session file at 0600.
  const first = await invoke(['--firm', 'demo', 'session'], ['staff@example.test', '123456']);
  assert.equal(JSON.parse(first.stdout).firm, 'demo');
  assert.deepEqual(actions.map(a => a.action), ['send', 'verify', 'session']);
  assert.equal((await stat(sessionFile)).mode & 0o777, 0o600);
  // Second command reuses the file: no email or code prompts.
  const second = await invoke(['--firm', 'demo', 'entries', 'list', '--limit', '5'], []);
  assert.deepEqual(JSON.parse(second.stdout), { items: [{ id: 'entry-1' }], nextCursor: null });
  assert.deepEqual(actions.map(a => a.action), ['session', 'entries.list']);
  // Confirmed write carries its requestId as the idempotency key.
  await invoke(['--firm', 'demo', 'entries', 'save', entryFile], ['CONFIRM']);
  assert.deepEqual(actions.map(a => a.action), ['session', 'entries.save']);
  assert.equal(keys.at(-1), requestId);
  // Publication prepare returns the frozen identifiers and stays in the CLI.
  const prepared = await invoke(['--firm', 'demo', 'publication', 'prepare', prepareFile], ['CONFIRM']);
  assert.equal(JSON.parse(prepared.stdout).digest, 'd'.repeat(64));
  // Image upload posts raw bytes to the assets route under the reused session.
  const pngFile = join(dir, 'photo.png');
  await writeFile(pngFile, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]));
  const uploaded = await invoke(['--firm', 'demo', 'assets', 'upload', pngFile], ['CONFIRM']);
  assert.equal(JSON.parse(uploaded.stdout).id, 'asset-1');
  assert.deepEqual(actions.map(a => a.action), ['session', 'assets.upload']);
  // --no-session does not replace the stored file, and logout deletes it.
  await invoke(['--firm', 'demo', '--no-session', 'session'], ['staff@example.test', '123456']);
  await access(sessionFile);
  const out = await promisify(execFile)(process.execPath, [cli.pathname, 'logout'], { env: { ...process.env, LAWDMIN_SESSION_PATH: sessionFile }, timeout: 10000 });
  assert.equal(JSON.parse(out.stdout).loggedOut, true);
  await assert.rejects(access(sessionFile));
});
