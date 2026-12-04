# LawAdmin CLI

[![npm](https://img.shields.io/npm/v/@lawdmin/cli)](https://www.npmjs.com/package/@lawdmin/cli) [![CI](https://github.com/lawdmin/cli/actions/workflows/ci.yml/badge.svg)](https://github.com/lawdmin/cli/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

The LawAdmin CLI is provided by [LawAdmin](https://lawdmin.com/landing). The published package is [`@lawdmin/cli`](https://www.npmjs.com/package/@lawdmin/cli). It signs in to LawAdmin, reads firm content, and saves reviewed data as private drafts.

## Standalone installation

The default distribution for macOS and Windows is a runtime-bundled installer.
Download the installer from [GitHub Releases](https://github.com/lawdmin/cli/releases/latest). These installer packages are unsigned. On macOS, open the package for
your processor. On Windows x64, run the installer for your user. Open a new
terminal or PowerShell window and start sign-in:

```sh
ldm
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
npx --no-install ldm
npx --no-install lawadmin --firm YOUR_FIRM link-save article.json
```

On first use, enter your email. Enter the emailed code in the terminal or type `browser` to sign in on the web. If you have no firm yet, the CLI opens web signup and waits. Choose a firm if you belong to several. After any required MFA, the original command continues. An explicit `--firm` must match your membership. To register a new firm, run `ldm signup` and type `SIGNUP` when prompted. Signup also asks for the firm name, subdomain, lawyer name, bar association and registration number. For draft uploads, review the displayed fields and type `CONFIRM` before saving. Drafts are private; the CLI does not publish them. Signup and publication are separate: delivery requires platform administrator verification and a separate publication request.

Commands:

```text
signup, login, session, logout, draft new, link-save
firm save JSON_FILE
brand upload-logo FILE
profiles list|create|history-add
entries list|get|save
types list|get
assets list|get|upload
template get|save
publication catalog|changes|history|site|prepare
```

Reads print JSON. Writes (`save`, `upload`, `site`, `prepare`) display a review summary and require typing `CONFIRM`. `publication prepare` freezes a release; publication approval is a separate web action.

For browser sign-in, pass `--browser` and install Chromium with `npx --no-install playwright install chromium`. Complete sign-in in the opened browser. The browser option does not require entering the verification code in the terminal.

## Upload basic firm information

After a website template has been set up in LawAdmin, create a file named
`firm.json` with a UUID for `requestId` and the fields you want to update.

```json
{
  "requestId": "45cca8e8-2c21-4a7d-a256-32a95c631215",
  "fields": {
    "name": "Example Law Firm",
    "phone": "02-1234-5678",
    "email": "contact@example.com"
  }
}
```

Run the command in your terminal, review the firm and fields, and type
`CONFIRM` in the terminal.

```sh
ldm --firm YOUR_FIRM firm save firm.json
```

You can also supply `description`, `phoneDisplay`, `address`, `hours`, and
`mapUrl`. Each value is a string. Omitted fields keep their current values.
Use a new UUID for each new change. The information is saved in the website
draft under 법인정보 → 브랜드 → 기본 정보. Publishing requires a separate web action.

## Upload a brand logo

Pass the image file directly in your terminal. Review the firm, file, and
logo slot, then type `CONFIRM`.

```sh
ldm --firm YOUR_FIRM brand upload-logo logo.png
```

This uploads a private PNG, JPEG, GIF, or WebP image to the existing website's
draft and assigns it as the header logo. Use `--slot footer` or `--slot wordmark`
to assign a different logo. Publishing requires the website's review flow.
If an upload or draft save fails, retry with the same file, slot, and
`--request-id UUID` shown in the review.

### Create a private member draft

Run this command in the terminal.

```sh
ldm --firm YOUR_FIRM profiles create member.json
```

Put the member's name, job title, and 1–200 history entries in `member.json`.
Use a fresh UUID for a new draft and keep the same file for retries.

```json
{
  "requestId": "81cf8b80-4c5c-45f2-a3ee-1c7be4cd4137",
  "name": "Example Lawyer",
  "jobTitle": "Attorney",
  "entries": [
    { "category": "경력", "period": "2020–2022", "content": "Example Law Firm, attorney" }
  ]
}
```

Review the profile and history in the terminal, then type `CONFIRM`.
Open the returned `reviewUrl` in Admin to review the saved private draft.
Website publication is a separate action.

### Add history to a member profile

Run these commands in the terminal. Get the member profile ID from the first command.

```sh
ldm --firm YOUR_FIRM profiles list
ldm --firm YOUR_FIRM profiles history-add PROFILE_ID history.json
```

Put the history in `history.json`. Use a fresh UUID for each set of changes and keep it for retries.

```json
{
  "requestId": "eaa2e648-fb6a-4bca-95ee-0bccfb55faf4",
  "entries": [
    { "category": "경력", "period": "2020–2022", "content": "Example Law Firm, lawyer" },
    { "category": "학력", "period": "2020", "content": "Example University, law degree" }
  ]
}
```

Review the firm, profile ID, and entries shown in the terminal. Type `CONFIRM` to save the additions to the member draft. The result reports how many entries were added. Exact repeats with equivalent year-range separators are skipped. Website publication is a separate action.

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
