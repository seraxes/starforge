#!/usr/bin/env bash
# Starforge Linux installer bootstrap (I1–I5).
# Version, download, wizard, migrate, owner, build, systemd, nginx, and update
# rules live in scripts/*.mts — not here.
set -euo pipefail
# Host units may set UMask=0117. That drops the search bit on node_modules.
umask 022

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

if ! command -v node >/dev/null 2>&1; then
  echo "FAIL  node: Node.js not found on PATH (need ^22.23.4 or >=24.22.1)" >&2
  exit 1
fi

run_mts() {
  local script="$1"
  shift
  if [[ ! -f "$script" ]]; then
    echo "FAIL  installer: missing $script" >&2
    exit 1
  fi
  if [[ -x "$ROOT/node_modules/.bin/tsx" ]]; then
    "$ROOT/node_modules/.bin/tsx" "$script" "$@"
    return $?
  fi
  if command -v tsx >/dev/null 2>&1; then
    tsx "$script" "$@"
    return $?
  fi
  # Fresh host before npm ci: Node 22.6+ / 24 can strip types without tsx.
  node --experimental-strip-types --no-warnings=ExperimentalWarning "$script" "$@"
}

PREFLIGHT="$ROOT/scripts/install-preflight.mts"
CORE="$ROOT/scripts/install-core.mts"
CONFIGURE="$ROOT/scripts/install-configure.mts"
SERVICE="$ROOT/scripts/install-service.mts"
UPDATE="$ROOT/scripts/install-update.mts"
MODULES_APPLY="$ROOT/scripts/modules-apply.mts"
RESET_ADMIN="$ROOT/scripts/install-reset-admin.mts"

if [[ "${1:-}" == "update" ]]; then
  shift
  run_mts "$UPDATE" "$@"
  exit $?
fi

# Settings → Modules Core Update (no modules:sync of optional packs).
if [[ "${1:-}" == "core-update" ]]; then
  shift
  run_mts "$UPDATE" --no-modules-sync "$@"
  exit $?
fi

# Settings → Modules pack Install / Update / Remove (one id).
if [[ "${1:-}" == "modules" && "${2:-}" == "apply" ]]; then
  shift 2
  run_mts "$MODULES_APPLY" "$@"
  exit $?
fi

# Reset the first STARFORGE_ADMIN_EMAILS password (does not create a user).
if [[ "${1:-}" == "reset-admin" ]]; then
  shift
  run_mts "$RESET_ADMIN" "$@"
  exit $?
fi

run_mts "$PREFLIGHT" "$@"
run_mts "$CORE" "$@"
run_mts "$CONFIGURE" "$@"
run_mts "$SERVICE" "$@"
