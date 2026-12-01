"""Exercise the installed launcher against a disposable local CLI API."""
from contextlib import ExitStack
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread

launcher = Path(sys.argv[1]).resolve(strict=True)
actions = []

class Fixture(BaseHTTPRequestHandler):
    def do_POST(self):
        data = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        action = data['action']
        actions.append(action)
        verified = self.headers.get('Cookie') == 'verified=yes'
        login = self.path == '/api/cli/v1/auth'
        valid = login and (action == 'send' or (action == 'verify' and data['code'] == '123456'))
        valid |= self.path == '/api/cli/v1?firm=demo' and verified and action in ('session', 'types.list', 'entries.save')
        self.send_response(200 if valid else 403)
        if valid and action == 'verify':
            self.send_header('Set-Cookie', 'verified=yes; HttpOnly; Path=/')
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        result = {'firm': 'demo'}
        if action == 'types.list':
            result = {'items': [{'key': 'digital_content', 'lifecycle': 'active', 'id': 'type-1', 'versionId': 'version-1'}], 'nextCursor': None}
        self.wfile.write(json.dumps({'data': result}).encode())
        if valid and action == 'entries.save':
            drafts.append(data)

drafts = []
with HTTPServer(('127.0.0.1', 0), Fixture) as server, tempfile.TemporaryDirectory() as tmp, ExitStack() as cleanup:
    worker = Thread(target=server.serve_forever)
    worker.start()
    cleanup.callback(worker.join)
    cleanup.callback(server.shutdown)
    fixture = Path(__file__).resolve().parents[1] / 'test/fixtures/terminal-prompts.mjs'
    windows = os.name == 'nt'
    system_path = str(Path(os.environ['SystemRoot'], 'System32')) if windows else '/usr/bin:/bin'
    env = dict(os.environ, PATH=system_path, LAWDMIN_SESSION_PATH=str(Path(tmp, 'session.json')),
               NODE_OPTIONS='--import=' + fixture.as_uri(),
               TEST_ANSWERS=json.dumps(['staff@example.test', '123456', '첫 상담', '본문', 'CONFIRM']))
    args = [str(launcher), '--firm', 'demo', '--no-session', '--base',
            f'http://127.0.0.1:{server.server_port}', 'draft', 'new']
    assert shutil.which("node", path=system_path) is None
    subprocess.run(args, env=env, check=True, timeout=30)
    assert actions == ['send', 'verify', 'session', 'types.list', 'entries.save']
    assert len(drafts) == 1
    document = drafts[0]['document']
    assert document['title'] == '첫 상담'
    assert document['values'] == {'kind': 'news', 'body': '본문', 'website': False}
