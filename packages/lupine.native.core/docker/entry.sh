# lupine-entry <path of lupine-native.js> <arguments>: in the folder of the project, which is where it is on the computer
set -e
mkdir -p "$HOME" "$LUPINE_DEPS"
# esbuild of the project is that of the computer (macOS): the same version for Linux
version=$(node -p "require(require.resolve('esbuild/package.json', { paths: [process.cwd(), '$(dirname "$1")'] })).version")
arch=$([ "$(uname -m)" = aarch64 ] && echo arm64 || echo x64)
dir="/cache/esbuild-$version-$arch"
[ -x "$dir/node_modules/@esbuild/linux-$arch/bin/esbuild" ] || npm install --silent --no-save --prefix "$dir" "@esbuild/linux-$arch@$version"
export ESBUILD_BINARY_PATH="$dir/node_modules/@esbuild/linux-$arch/bin/esbuild"
node "$@"
# what it made belongs to the user of the computer (Linux)
[ -n "$LUPINE_OWNER" ] && chown -R "$LUPINE_OWNER" dist 2>/dev/null || true
