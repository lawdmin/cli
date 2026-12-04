import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';

const path = name => fileURLToPath(new URL(name, import.meta.url));
test('browser verification, signup and MFA resume the original read once', {
  skip: !existsSync(chromium.executablePath()) && !process.env.CI_BROWSER_TEST,
}, async t => {
  const visits = [];
  const reads = [];
  const email = 'new@example.test';
  const server = createServer(async (req, res) => {
    if (req.method === 'GET') {
      visits.push(req.url.split('?')[0]);
      res.setHeader('content-type', 'text/html; charset=utf-8');
      if (req.url === '/login/cli') {
        res.end('<label>이메일<input oninput="document.cookie=\'signed=in;path=/\'"></label>');
        return;
      }
      if (req.url === '/signup/setup') res.setHeader('set-cookie', 'firm=ready; Path=/');
      if (req.url.startsWith('/auth/mfa?')) res.setHeader('set-cookie', 'mfa=yes; Path=/');
      res.end('Done');
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const { action } = JSON.parse(body);
    const cookies = req.headers.cookie || '';
    let data;
    let code;
    if (action === 'send') data = {};
    else if (!cookies.includes('signed=in')) code = 'LOGIN_REQUIRED';
    else if (action === 'access') data = { email, userId: 'actor', signupEnabled: true, firms: cookies.includes('firm=ready') ? ['example'] : [] };
    else if (req.url !== '/api/cli/v1?firm=example' || !cookies.includes('firm=ready')) code = 'FIRM_ACCESS_REQUIRED';
    else if (!cookies.includes('mfa=yes')) code = 'MFA_REQUIRED';
    else if (action === 'session') data = { userId: 'actor', firm: 'example' };
    else { reads.push(action); data = { items: [] }; }
    res.writeHead(code === 'LOGIN_REQUIRED' ? 401 : code ? 403 : 200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(code ? { error: { code } } : { data }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const { stdout } = await promisify(execFile)(process.execPath, [
    '--import', path('./fixtures/terminal-prompts.mjs'), '--import', path('./fixtures/onboarding-browser.mjs'),
    path('../lawadmin.mjs'), '--base', 'http://127.0.0.1:' + server.address().port, '--no-session', 'entries', 'list',
  ], { env: { ...process.env, TEST_ANSWERS: JSON.stringify([email, 'browser']) }, timeout: 20000 });
  assert.deepEqual(JSON.parse(stdout), { items: [] });
  assert.deepEqual(reads, ['entries.list']);
  for (const url of ['/login/cli', '/signup/setup', '/auth/mfa']) assert.ok(visits.includes(url));
});
