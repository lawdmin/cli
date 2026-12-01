#!/bin/sh
# Run from the package root with an official standalone Node 24 binary.
set -eu
: "${LDM_NODE:?Set LDM_NODE to the standalone Node 24 executable}"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
lib="$stage/usr/local/lib/lawdmin"
mkdir -p "$lib" "$stage/usr/local/bin" dist
cp "$LDM_NODE" "$lib/node"
cp lawadmin.mjs package.json package-lock.json LICENSE installers/NODE-LICENSE.txt "$lib/"
npm ci --omit=dev --ignore-scripts
mkdir "$lib/node_modules"
cp -R node_modules/playwright node_modules/playwright-core "$lib/node_modules/"
cat > "$stage/usr/local/bin/ldm" <<'LAUNCH'
#!/bin/sh
lib=$(CDPATH= cd -- "$(dirname "$0")/../lib/lawdmin" && pwd)
exec "$lib/node" "$lib/lawadmin.mjs" "$@"
LAUNCH
chmod 755 "$stage/usr/local/bin/ldm"
version=$(node -p "require('./package.json').version")
pkgbuild --root "$stage" --ownership recommended --identifier com.lawdmin.cli --version "$version" --install-location / "dist/ldm-macos-$(uname -m).pkg"
