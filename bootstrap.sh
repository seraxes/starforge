#!/usr/bin/env bash
# One file to copy onto the server. Downloads @seraxes/core at the version on
# the git `stable` branch (not the npm `latest` tag), refuses the copy when the
# unpacked version differs, then runs that package's install.sh — or the
# browser gate when --browser.
set -euo pipefail

TOKEN_FILE="${STARFORGE_NPM_TOKEN_FILE:-/etc/starforge/npm-token}"
STABLE_PACKAGE_JSON_URL="${STARFORGE_STABLE_PACKAGE_JSON_URL:-https://raw.githubusercontent.com/seraxes/starforge/stable/package.json}"

fail_target() {
  echo "FAIL  target: $*" >&2
  exit 1
}

# Absolute path; collapse . / ..; strip trailing slash (except /).
canonicalize_target_path() {
  local raw="$1"
  local abs
  if [[ "$raw" == /* ]]; then
    abs="$raw"
  else
    abs="$(pwd)/$raw"
  fi
  if command -v realpath >/dev/null 2>&1; then
    if abs="$(realpath -m "$abs" 2>/dev/null)"; then
      :
    elif [[ -e "$abs" ]] && abs="$(realpath "$abs" 2>/dev/null)"; then
      :
    fi
  elif [[ -d "$abs" ]]; then
    abs="$(cd "$abs" && pwd -P)"
  fi
  if [[ "$abs" != "/" ]]; then
    abs="${abs%/}"
  fi
  printf '%s' "$abs"
}

is_home_directory() {
  local dir="$1"
  if [[ "$dir" == "/root" || "$dir" == "/home" ]]; then
    return 0
  fi
  if [[ -n "${HOME:-}" ]]; then
    local home_canon
    home_canon="$(canonicalize_target_path "$HOME")"
    if [[ "$dir" == "$home_canon" || "$dir" == "$HOME" ]]; then
      return 0
    fi
  fi
  # Exactly one level under /home (a user's home path form).
  if [[ "$dir" == /home/* && "$dir" != /home/*/* ]]; then
    return 0
  fi
  if command -v getent >/dev/null 2>&1; then
    local home
    while IFS=: read -r _ _ _ _ _ home _; do
      [[ -z "$home" || "$home" == "/" ]] && continue
      local home_c
      home_c="$(canonicalize_target_path "$home")"
      if [[ "$dir" == "$home" || "$dir" == "$home_c" ]]; then
        return 0
      fi
    done < <(getent passwd 2>/dev/null || true)
  elif [[ -r /etc/passwd ]]; then
    local home
    while IFS=: read -r _ _ _ _ _ home _; do
      [[ -z "$home" || "$home" == "/" ]] && continue
      local home_c
      home_c="$(canonicalize_target_path "$home")"
      if [[ "$dir" == "$home" || "$dir" == "$home_c" ]]; then
        return 0
      fi
    done < /etc/passwd
  fi
  return 1
}

is_mount_point() {
  local dir="$1"
  if [[ "$dir" == "/" ]]; then
    return 0
  fi
  if command -v findmnt >/dev/null 2>&1; then
    if findmnt -n --mountpoint "$dir" >/dev/null 2>&1; then
      return 0
    fi
  fi
  local parent dev_dir dev_parent
  parent="$(dirname "$dir")"
  if [[ -d "$dir" && -d "$parent" ]]; then
    if dev_dir="$(stat -c '%d' "$dir" 2>/dev/null)" &&
      dev_parent="$(stat -c '%d' "$parent" 2>/dev/null)"; then
      if [[ "$dev_dir" != "$dev_parent" ]]; then
        return 0
      fi
    fi
  fi
  return 1
}

# Refuse unsafe install directories before download / copy / chown.
check_bootstrap_target() {
  local target
  target="$(canonicalize_target_path "$1")"

  if [[ "$target" == "/" ]]; then
    fail_target "refusing to install into /"
  fi
  if is_home_directory "$target"; then
    fail_target "refusing to install into a home directory ($target)"
  fi
  if [[ ! -d "$target" ]]; then
    fail_target "not a directory ($target)"
  fi
  if is_mount_point "$target"; then
    fail_target "refusing to install onto a mount point ($target)"
  fi

  local entries=()
  local old_nullglob old_dotglob
  old_nullglob="$(shopt -p nullglob || true)"
  old_dotglob="$(shopt -p dotglob || true)"
  shopt -s nullglob dotglob
  entries=("$target"/*)
  eval "$old_nullglob" 2>/dev/null || shopt -u nullglob
  eval "$old_dotglob" 2>/dev/null || shopt -u dotglob

  if [[ ${#entries[@]} -ne 1 ]]; then
    fail_target "directory must contain only bootstrap.sh ($target)"
  fi
  local only="${entries[0]}"
  if [[ "$(basename "$only")" != "bootstrap.sh" ]]; then
    fail_target "directory must contain only bootstrap.sh ($target)"
  fi
  if [[ ! -f "$only" ]]; then
    fail_target "bootstrap.sh must be a regular file ($target)"
  fi
}

BROWSER=0
CHECK_TARGET=""
PASS_ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --check-target)
      shift
      if [[ $# -lt 1 || -z "${1:-}" ]]; then
        fail_target "--check-target requires a directory"
      fi
      CHECK_TARGET="$1"
      shift
      ;;
    --browser)
      BROWSER=1
      shift
      ;;
    *)
      PASS_ARGS+=("$1")
      shift
      ;;
  esac
done

if [[ -n "$CHECK_TARGET" ]]; then
  check_bootstrap_target "$CHECK_TARGET"
  exit 0
fi

TARGET="$(pwd)"
check_bootstrap_target "$TARGET"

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

# Resolve the version from stable's package.json (not modules-check-result.json).
VERSION="$(
  STABLE_PACKAGE_JSON_URL="$STABLE_PACKAGE_JSON_URL" NODE_AUTH_TOKEN="$TOKEN" node --input-type=module <<'EOF'
const url = process.env.STABLE_PACKAGE_JSON_URL
const token = process.env.NODE_AUTH_TOKEN
const headers = {
  Accept: 'application/vnd.github.raw',
  'User-Agent': 'starforge-bootstrap',
}
if (token) headers.Authorization = `Bearer ${token}`
const res = await fetch(url, { headers })
if (!res.ok) {
  console.error(`stable package.json HTTP ${res.status}`)
  process.exit(2)
}
const body = await res.text()
let version
try {
  const raw = JSON.parse(body)
  version = typeof raw.version === 'string' ? raw.version.trim() : ''
} catch {
  console.error('stable package.json is not JSON')
  process.exit(3)
}
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`stable package.json version is not exact semver (got ${JSON.stringify(version)})`)
  process.exit(4)
}
process.stdout.write(version)
EOF
)" || {
  echo "FAIL  download: could not read core version from stable package.json" >&2
  exit 1
}

if [[ -z "$VERSION" ]]; then
  echo "FAIL  download: stable package.json did not yield a version" >&2
  exit 1
fi

cat > "$WORK/.npmrc" <<EOF
legacy-peer-deps=true
@seraxes:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=\${NODE_AUTH_TOKEN}
EOF

export NODE_AUTH_TOKEN="$TOKEN"
PACK_ARG="@seraxes/core@${VERSION}"
if ! (cd "$WORK" && npm pack "$PACK_ARG" --pack-destination "$WORK"); then
  echo "FAIL  download: could not fetch $PACK_ARG from GitHub Packages" >&2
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
if [[ ! -f "$EXTRACT/package/package.json" ]]; then
  echo "FAIL  download: unpacked core package is missing package.json" >&2
  exit 1
fi

UNPACKED_VERSION="$(
  node --input-type=module -e '
import { readFileSync } from "node:fs"
const raw = JSON.parse(readFileSync(process.argv[1], "utf8"))
const version = typeof raw.version === "string" ? raw.version.trim() : ""
process.stdout.write(version)
' "$EXTRACT/package/package.json"
)"
if [[ "$UNPACKED_VERSION" != "$VERSION" ]]; then
  echo "FAIL  download: unpacked core version ${UNPACKED_VERSION} does not match requested ${VERSION}" >&2
  exit 1
fi

cp -a "$EXTRACT/package/." "$TARGET/"
# Unpack runs as root. Keep install.sh and scripts/ root-owned so starforge
# cannot edit files the host later runs as root. Only writable app dirs go to
# starforge (same plan as serviceUserTreePlans).
chown root:root "$TARGET/install.sh" 2>/dev/null || true
chmod 755 "$TARGET/install.sh" 2>/dev/null || true
for d in scripts src packages public; do
  if [[ -e "$TARGET/$d" ]]; then
    chown -R root:root "$TARGET/$d"
    chmod -R 755 "$TARGET/$d"
  fi
done
if id starforge >/dev/null 2>&1; then
  for d in media .starforge .next node_modules .npm; do
    install -d -o starforge -g starforge -m 755 "$TARGET/$d"
    chown -R starforge:starforge "$TARGET/$d"
  done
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
  # Node's type stripper does not resolve the @/ path alias. tsx does.
  exec npx --yes tsx@4.20.5 "$STARTER" --root "$TARGET" "${PASS_ARGS[@]}"
fi

exec bash "$TARGET/install.sh" "${PASS_ARGS[@]}"
