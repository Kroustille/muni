# shellcheck shell=bash
# Shared helpers for scripts/dev/*.sh and scripts/integrate-branch.sh. Source it; do not run it.
# Keeps output short: helpers print to stderr, callers print the verdict.

# shellcheck disable=SC2034 # read by the scripts that source this file
MUNI_TMP="${TMPDIR:-/tmp}"
# shellcheck disable=SC2034
MUNI_CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/muni"

muni_die() {
  echo "error: $*" >&2
  exit 2
}

muni_info() {
  echo "$*" >&2
}

# Absolute path of the working tree that contains the calling script.
muni_repo_root() {
  git -C "$(dirname "${BASH_SOURCE[1]}")" rev-parse --show-toplevel
}

# Main checkout of this repository (differs from muni_repo_root inside a linked worktree).
muni_main_root() {
  local common
  common="$(git -C "$1" rev-parse --path-format=absolute --git-common-dir)"
  dirname "$common"
}

# Env file the app reads: $MUNI_ENV_FILE, else the tree's .env.local, else the main checkout's
# .env.local (worktrees have none), else .env.example. Prints nothing when none exists.
muni_env_file() {
  local root="$1" main
  if [[ -n "${MUNI_ENV_FILE:-}" ]]; then
    printf '%s\n' "$MUNI_ENV_FILE"
    return
  fi
  main="$(muni_main_root "$root")"
  local candidate
  for candidate in "$root/.env.local" "$main/.env.local" "$root/.env.example"; do
    if [[ -f "$candidate" ]]; then
      printf '%s\n' "$candidate"
      return
    fi
  done
}

# Exports KEY=VALUE lines of an env file without overriding variables already set (like
# db/load-env.ts). The file is parsed, never sourced: values such as `Muni <a@b>` are not shell.
muni_load_env() {
  local file="$1" line key value
  [[ -n "$file" && -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
    key="${line%%=*}"
    key="${key%"${key##*[![:space:]]}"}"
    key="${key#export }"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    [[ -n "${!key+x}" ]] && continue
    value="${line#*=}"
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    if [[ ${#value} -ge 2 && ( "$value" == \"*\" || "$value" == \'*\' ) ]]; then
      value="${value:1:${#value}-2}"
    fi
    export "$key=$value"
  done <"$file"
}

# Refuses port 3000 (the owner's own dev server) unless explicitly allowed.
muni_check_port() {
  local port="$1" allow_3000="${2:-0}"
  if ! [[ "$port" =~ ^[0-9]+$ ]] || ((port < 1024 || port > 65535)); then
    muni_die "invalid port: $port (1024-65535)"
  fi
  if [[ "$port" == 3000 && "$allow_3000" != 1 ]]; then
    muni_die "port 3000 is reserved for the owner's dev server; pick another port (or pass --allow-3000)"
  fi
}

# PID listening on a TCP port, or nothing.
muni_port_pid() {
  local port="$1" out
  if command -v ss >/dev/null 2>&1; then
    out="$(ss -ltnpH "sport = :$port" 2>/dev/null || true)"
    if [[ "$out" =~ pid=([0-9]+) ]]; then
      printf '%s\n' "${BASH_REMATCH[1]}"
      return
    fi
  fi
  if command -v lsof >/dev/null 2>&1; then
    lsof -t -nP -iTCP:"$port" -sTCP:LISTEN 2>/dev/null | head -n1
  fi
}

# True when something (even a process we cannot see) listens on the port.
muni_port_busy() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    [[ -n "$(ss -ltnH "sport = :$port" 2>/dev/null)" ]]
  else
    [[ -n "$(muni_port_pid "$port")" ]]
  fi
}

# True when pid $2 is $1 or one of its descendants.
muni_is_descendant() {
  local ancestor="$1" pid="$2" ppid
  while [[ -n "$pid" && "$pid" != 0 && "$pid" != 1 ]]; do
    [[ "$pid" == "$ancestor" ]] && return 0
    ppid="$(awk '{print $4}' "/proc/$pid/stat" 2>/dev/null || true)"
    [[ -z "$ppid" ]] && return 1
    pid="$ppid"
  done
  return 1
}

muni_postgres_url_with_db() {
  local url="$1" db="$2"
  local base="${url%%\?*}" query=""
  [[ "$url" == *\?* ]] && query="?${url#*\?}"
  printf '%s/%s%s\n' "${base%/*}" "$db" "$query"
}

# Fingerprint of everything that changes the production build (sources, config, lockfile,
# public assets), ignoring tests, docs, specs and scripts so editing a spec never forces a rebuild.
muni_build_fingerprint() {
  local root="$1"
  (
    cd "$root" || exit 1
    git ls-files -co --exclude-standard -- . \
      ':(exclude)tests' ':(exclude)docs' ':(exclude)specs' ':(exclude)scripts' \
      ':(exclude).claude' ':(exclude).github' ':(exclude).specify' ':(exclude).cursor' \
      ':(exclude)*.md' ':(exclude)playwright.config.ts' ':(exclude)vitest.config.ts' |
      LC_ALL=C sort |
      while IFS= read -r f; do [[ -f "$f" ]] && printf '%s\n' "$f"; done |
      { mapfile -t files; printf '%s\n' "${files[@]}"; printf '%s\n' "${files[@]}" | git hash-object --stdin-paths; } |
      sha1sum | cut -c1-16
  )
}

MUNI_BUILD_STAMP=".next/muni-build-fingerprint"

# 0 when .next exists and was built from the current sources.
muni_build_fresh() {
  local root="$1"
  [[ -f "$root/.next/BUILD_ID" && -f "$root/$MUNI_BUILD_STAMP" ]] || return 1
  [[ "$(cat "$root/$MUNI_BUILD_STAMP")" == "$(muni_build_fingerprint "$root")" ]]
}

# Builds the tree (serialised per tree with flock) and records the fingerprint. Log: $2.
muni_build() {
  local root="$1" log="$2" lock fingerprint
  lock="$(git -C "$root" rev-parse --path-format=absolute --git-dir)/muni-build.lock"
  (
    flock 9
    cd "$root" || exit 1
    fingerprint="$(muni_build_fingerprint "$root")"
    if [[ "${MUNI_FORCE_BUILD:-0}" != 1 ]] && muni_build_fresh "$root"; then
      exit 0
    fi
    # The type check is integrate-branch.sh's job: 3 to 20 s less on each served build.
    if ! MUNI_SKIP_BUILD_TYPECHECK=1 yarn -s build >"$log" 2>&1; then
      exit 1
    fi
    printf '%s\n' "$fingerprint" >"$root/$MUNI_BUILD_STAMP"
  ) 9>"$lock"
}
