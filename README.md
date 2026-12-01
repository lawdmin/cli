# LawAdmin CLI

[![npm](https://img.shields.io/npm/v/@lawdmin/cli)](https://www.npmjs.com/package/@lawdmin/cli) [![CI](https://github.com/lawdmin/cli/actions/workflows/ci.yml/badge.svg)](https://github.com/lawdmin/cli/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

The LawAdmin CLI is provided by [LawAdmin](https://lawdmin.com/landing). The published package is [`@lawdmin/cli`](https://www.npmjs.com/package/@lawdmin/cli). It signs in to LawAdmin, reads firm content, and saves reviewed data as private drafts.

## Standalone installation

The default distribution for macOS and Windows is a runtime-bundled installer.
Download the installer from [GitHub Releases](https://github.com/lawdmin/cli/releases/latest). These installer packages are unsigned. On macOS, open the package for
your processor. On Windows x64, run the installer for your user. Open a new
terminal or PowerShell window and run `ldm --help`. For an existing firm, including litigation staff, sign in with your invited email and emailed verification code:

```sh
ldm --firm YOUR_FIRM login
```

To create your first private news draft:

```sh
ldm --firm YOUR_FIRM draft new
```

Enter your email and verification code, enter your title and text, review the firm and draft, and type
`CONFIRM` to save the private draft.

## Optional npm installation

If you previously installed `lawadmin-cli`, remove it with `npm uninstall lawadmin-cli` before installing `@lawdmin/cli`. Both packages provide the `lawadmin` command.

With Node.js 24 or later, install the CLI in your working directory:

```sh
npm install --save-exact @lawdmin/cli@latest
npx --no-install ldm --firm YOUR_FIRM login
npx --no-install lawadmin --firm YOUR_FIRM link-save article.json
```

Each sign-in prompts for your email and an emailed verification code in the terminal. To register a new firm, run `ldm signup` and type `SIGNUP` when prompted. Signup also asks for the firm name, subdomain, lawyer name, bar association and registration number. For draft uploads, review the displayed fields and type `CONFIRM` before saving. Drafts are private; the CLI does not publish them. Signup and publication are separate: delivery requires platform administrator verification and a separate publication request.

Commands:

```text
signup, login, session, logout, draft new, link-save
entries list|get|save
types list|get
assets list|get|upload
template get|save
publication catalog|changes|history|site|prepare
```

Reads print JSON. Writes (`save`, `upload`, `site`, `prepare`) display a review summary and require typing `CONFIRM`. `publication prepare` freezes a release; publication approval is a separate web action.

For browser sign-in, pass `--browser` and install Chromium with `npx --no-install playwright install chromium`. Complete sign-in in the opened browser. The browser option does not require entering the verification code in the terminal.

## Data and sessions

By default, the CLI sends authentication requests and the information needed for your selected command to `https://app.lawdmin.com`. Signup sends the firm and lawyer details you enter; `link-save` sends the reviewed fields from your JSON files. With `--base`, the CLI also permits a local development origin (`http://localhost` or `http://127.0.0.1`, optionally with a port). It rejects other origins. Browser sign-in opens the LawAdmin web application, whose own network requests are separate from the CLI's API requests.

A successful sign-in is stored for one hour in `~/.config/lawadmin/session.json` with file mode `0600`, so later commands for the same firm reuse it without a new code. The file holds session cookies; never share its contents. An expired session, a different firm, or `--no-session` requires a fresh sign-in. `lawadmin logout` deletes the file. Set `LAWDMIN_SESSION_PATH` to an absolute path to relocate the file (intended for tests).

## Security and releases

Report suspected vulnerabilities privately to [contact@lawdmin.com](mailto:contact@lawdmin.com); see [SECURITY.md](SECURITY.md). See [CHANGELOG.md](CHANGELOG.md) for release notes.

## Development

```sh
npm ci
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md). The CLI source is public in this repository; the LawAdmin application it talks to is not.

## License

[MIT](LICENSE)
