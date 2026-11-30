# Contributing

Thanks for helping improve the LawAdmin CLI.

## Development

Use Node.js 24 or later.

```sh
npm ci
npm test
```

Tests run against local mock servers and never contact `app.lawdmin.com`.
Use only fictional data in tests, issues and pull requests. Never include real
verification codes, session files, cookies or client information.

## Pull requests

- Keep changes focused and add a test for new behavior.
- Add a line under the next version in `CHANGELOG.md`.
- Writes must keep the review summary and `CONFIRM` prompt.

Report security issues privately as described in [SECURITY.md](SECURITY.md),
not in a public issue.
