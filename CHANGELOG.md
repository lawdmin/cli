# Changelog

## 0.5.0 (2026-12-04)

- Add `profiles create JSON_FILE` to save a private member draft with its history and return an Admin review link.
- Add `profiles list` and `profiles history-add` to append reviewed member history.
- Add `brand upload-logo` to upload an image and assign it to a draft brand logo slot.
- Add `firm save JSON_FILE` to upload basic firm information into the website draft.

## 0.4.1 (2026-12-01)

- Add `ldm --firm SLUG login` for existing firm members. The `session` command remains available.
- Ask users to confirm new firm registration before starting signup.

## 0.4.0 (2026-12-01)

- Install ldm on Windows x64 and macOS with a bundled runtime.
- Create a private news draft interactively with `ldm --firm YOUR_FIRM draft new`. Both npm executable names remain available.

## 0.3.1 (2026-11-30)

- License the CLI under MIT. Source, issues and releases now live at https://github.com/lawdmin/cli.
- Add `repository` and issue-tracker links to the package metadata, and ship `README.md` and `LICENSE` in the package.
- No behavior change: `lawadmin.mjs` is identical to 0.3.0.

## 0.3.0

- Add staff read commands for entries, content types, assets, website template state, and publication catalog, changes, and history.
- Add confirmed draft writes: generic entry save, image upload, website template save, publication site selection, and publication prepare (freeze). Publication approval remains a web action.
- Keep one short-lived sign-in in `~/.config/lawadmin/session.json` (mode `0600`, one hour) for later commands. `--no-session` keeps one-shot sign-in; `logout` removes the file.

## 0.2.2

- Publish under the `@lawdmin/cli` organization scope. The `lawadmin` command is unchanged.

## 0.2.1

- Document the CLI's identity, network destinations, sign-in flows and security reporting contact.

## 0.2.0

- Published release. Earlier release details have not been reconstructed.
