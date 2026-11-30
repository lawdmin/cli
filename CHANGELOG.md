# Changelog

## Unreleased

- License the CLI under MIT and publish its source at https://github.com/lawdmin/cli.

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
