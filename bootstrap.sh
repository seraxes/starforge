#!/usr/bin/env bash
# One file to copy onto the server. Downloads @seraxes/core (no git clone),
# then runs that package's install.sh — or the browser gate when --browser.
set -euo pipefail

TOKEN_FILE="${STARFORGE_NPM_TOKEN_FILE:-/etc/starforge/npm-token}"
TARGET="$(pwd)"

BROWSER=0
PASS_ARGS=()
for arg in "$@"; do
  if [[ "$arg" == "--browser" ]]; then
    BROWSER=1
  else
    PASS_ARGS+=("$arg")
  fi
done

if ! command -v node >/dev/null 2>&1; then
  echo "FAIL  node: Node.js not found on PATH" >&2
  exit 1
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "FAIL  npm: npm not found on PATH" >&2
  exit 1
fi
if [[ ! -f "$TOKEN_FILE" ]]; then
  echo "FAIL  token: put a GitHub token that can read packages in $TOKEN_FILE (mode 600)" >&2
  exit 1
fi

TOKEN="$(tr -d '[:space:]' < "$TOKEN_FILE")"
if [[ -z "$TOKEN" ]]; then
  echo "FAIL  token: $TOKEN_FILE is empty" >&2
  exit 1
fi

WORK="$(mktemp -d)"
EXTRACT="$(mktemp -d)"
cleanup() {
  rm -rf "$WORK" "$EXTRACT"
}
trap cleanup EXIT

cat > "$WORK/.npmrc" <<EOF
legacy-peer-deps=true
@seraxes:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=\${NODE_AUTH_TOKEN}
EOF

export NODE_AUTH_TOKEN="$TOKEN"
if ! (cd "$WORK" && npm pack @seraxes/core --pack-destination "$WORK"); then
  echo "FAIL  download: could not fetch @seraxes/core from GitHub Packages" >&2
  exit 1
fi

TARBALL="$(find "$WORK" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [[ -z "$TARBALL" ]]; then
  echo "FAIL  download: npm pack did not write a tarball" >&2
  exit 1
fi

tar -xzf "$TARBALL" -C "$EXTRACT"
if [[ ! -d "$EXTRACT/package" ]]; then
  echo "FAIL  unpack: tarball missing package/" >&2
  exit 1
fi

cp -a "$EXTRACT/package/." "$TARGET/"
# Unpack runs as root. npm ci and the service run as starforge, not www-data.
if id starforge >/dev/null 2>&1; then
  chown -R starforge:starforge "$TARGET"
fi
if [[ ! -f "$TARGET/install.sh" ]]; then
  echo "FAIL  unpack: core package has no install.sh" >&2
  exit 1
fi

if [[ "$BROWSER" -eq 1 ]]; then
  STARTER="$TARGET/scripts/install-browser.mts"
  if [[ ! -f "$STARTER" ]]; then
    echo "FAIL  unpack: core package has no scripts/install-browser.mts" >&2
    exit 1
  fi
  # Thin starter only — do not exec install.sh (no preflight / npm ci / migrate / systemd).
  if [[ -x "$TARGET/node_modules/.bin/tsx" ]]; then
    exec "$TARGET/node_modules/.bin/tsx" "$STARTER" --root "$TARGET" "${PASS_ARGS[@]}"
  fi
  if command -v tsx >/dev/null 2>&1; then
    exec tsx "$STARTER" --root "$TARGET" "${PASS_ARGS[@]}"
  fi
  exec node --experimental-strip-types --no-warnings=ExperimentalWarning "$STARTER" --root "$TARGET" "${PASS_ARGS[@]}"
fi

exec bash "$TARGET/install.sh" "${PASS_ARGS[@]}"
