# Releasing

Releases are published to npm as `@lawdmin/cli` from this repository's `main`.

1. Open a pull request that bumps `version` in `package.json` and
   `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`) and moves the
   notes into a dated `## X.Y.Z` section of `CHANGELOG.md`. Merge it after CI
   passes.
2. From a clean, up-to-date checkout of `main`:

   ```sh
   npm ci
   npm pack --dry-run        # inspect the file list and version
   npm publish               # runs the tests first (prepublishOnly)
   ```

3. Verify and tag:

   ```sh
   npm view @lawdmin/cli@latest version license repository.url dist.integrity
   git tag vX.Y.Z && git push origin vX.Y.Z
   gh release create vX.Y.Z --notes-from-tag   # or paste the changelog section
   ```

npm versions are immutable. If a release is wrong, publish a new patch version
rather than unpublishing.
