#!/usr/bin/env bash
# Build the Material qBittorrent desktop app on Linux or macOS.
#   scripts/build.sh            install dependencies, test, build the unpacked app
#   scripts/build.sh --run      build, then launch it
#   scripts/build.sh --installer  also build the distributable packages (AppImage and deb on Linux, dmg on macOS)
#   scripts/build.sh -s         silent (also --silent or SILENT=1)
# If Node.js 22 or newer is missing, a pinned portable Node.js is downloaded into .tools and checked
# against the SHASUMS256.txt that nodejs.org publishes. Nothing is installed system-wide.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE_PIN="22.12.0"
RUN_AFTER=0
INSTALLER=0
SILENT="${SILENT:-0}"
for a in "$@"; do
  case "$a" in
    --run) RUN_AFTER=1 ;;
    --installer) INSTALLER=1 ;;
    -s|/s|--silent) SILENT=1 ;;
    *) echo "Unknown option: $a" >&2; exit 64 ;;
  esac
done
say() { [ "$SILENT" = 1 ] || echo "== $*"; }
NPMQ=()
[ "$SILENT" = 1 ] && NPMQ=(--loglevel=error)

sha256() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }

node_ok() { command -v node >/dev/null 2>&1 && [ "$(node -p "process.versions.node.split('.')[0]")" -ge 22 ]; }

fetch_node() {
  local os arch ext name dir tools="$ROOT/.tools"
  case "$(uname -s)" in Linux) os=linux; ext=tar.xz ;; Darwin) os=darwin; ext=tar.gz ;; *) echo "Unsupported system: $(uname -s)" >&2; return 2 ;; esac
  case "$(uname -m)" in x86_64|amd64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) echo "Unsupported CPU: $(uname -m)" >&2; return 2 ;; esac
  name="node-v$NODE_PIN-$os-$arch"
  dir="$tools/$name"
  if [ ! -x "$dir/bin/node" ]; then
    say "Node.js 22 or newer not found; fetching portable Node.js $NODE_PIN"
    mkdir -p "$tools"
    [ -f "$tools/.gitignore" ] || echo '*' > "$tools/.gitignore"
    local base="https://nodejs.org/dist/v$NODE_PIN" tmp
    tmp="$(mktemp -d "$tools/unpack.XXXXXX")"
    curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
    curl -fsSL "$base/$name.$ext" -o "$tmp/$name.$ext"
    local expected actual
    expected="$(grep " $name.$ext\$" "$tmp/SHASUMS256.txt" | cut -d' ' -f1)"
    [ -n "$expected" ] || { echo "SHASUMS256.txt has no entry for $name.$ext" >&2; rm -rf "$tmp"; return 2; }
    actual="$(sha256 "$tmp/$name.$ext")"
    [ "$expected" = "$actual" ] || { echo "SHA-256 mismatch for $name.$ext (expected $expected, got $actual)" >&2; rm -rf "$tmp"; return 2; }
    say "SHA-256 verified: $actual"
    tar -xf "$tmp/$name.$ext" -C "$tmp"
    mv "$tmp/$name" "$dir"
    rm -rf "$tmp"
  fi
  export PATH="$dir/bin:$PATH"
}

say "Checking Node.js"
node_ok || fetch_node
node_ok || { echo "[x] Node.js 22 or newer is required." >&2; exit 2; }

cd "$ROOT/desktop"
say "Installing dependencies"
npm ci --no-audit --no-fund ${NPMQ[@]+"${NPMQ[@]}"}
say "Vendoring fonts"
node scripts/vendor-fonts.mjs
say "Running tests"
npm test
if [ "$INSTALLER" = 1 ]; then
  say "Building packages"
  case "$(uname -s)" in Linux) npx electron-builder --linux AppImage deb ;; Darwin) npx electron-builder --mac dmg ;; esac
  say "SHA-256 of each built package"
  found=0
  for f in dist/*.AppImage dist/*.deb dist/*.dmg; do
    [ -f "$f" ] || continue
    found=1; echo "$(sha256 "$f")  desktop/$f"
  done
  [ "$found" = 1 ] || { echo "[x] No package was produced." >&2; exit 7; }
  echo "These packages are not code-signed."
else
  say "Building the app"
  npx electron-builder --dir
  echo "Built: desktop/dist"
fi

if [ "$RUN_AFTER" = 1 ]; then
  case "$(uname -s)" in
    Linux) bin="$(ls dist/linux-unpacked/material-qbittorrent 2>/dev/null || true)"; [ -n "$bin" ] || { echo "[x] Built app not found in dist/linux-unpacked" >&2; exit 8; }; exec "$bin" ;;
    Darwin) open "$(ls -d dist/mac*/*.app | head -n1)" ;;
  esac
fi
