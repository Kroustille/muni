#!/usr/bin/env bash
# Starts / stops / reports one Muni server per port, in the background, for agents running in
# parallel. Kills only the exact PID it started (or that PID's child listening on the port).
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  scripts/dev/serve.sh start <port> [--prod|--dev] [--build|--build-if-stale] [--isolated-db]
                                    [--env KEY=VALUE]... [--restart] [--no-migrate] [--timeout SEC]
  scripts/dev/serve.sh stop <port>
  scripts/dev/serve.sh status <port>

start   Runs `next start` (--prod, default) or `next dev --webpack` (--dev) from this working
        tree with PORT=<port> and APP_URL=http://localhost:<port> (magic links otherwise point
        at :3000); the rest of the env comes from the environment, then .env.local (the main
        checkout's when a worktree has none). Runs migrations first (failures on the shared
        database are reported but do not stop the start). Waits until the server answers.
        Idempotent: an identical server already running on the port is reused.
  stop    Stops the server on <port> only if serve.sh started it (pid file matches the PID that
        listens on the port); otherwise refuses.
  status  Exit 0 running (ours), 3 stopped, 4 port used by something else.

  --prod            serve the existing .next build (built first when missing)
  --build           rebuild .next before starting
  --build-if-stale  rebuild only when sources changed since the last build (tests/docs ignored)
  --dev             next dev (hot reload); first request compiles, so allow time
  --isolated-db     use database muni_app_e2e_<port> (created + migrated) instead of DATABASE_URL
  --env KEY=VALUE   extra server environment (repeatable), e.g. --env COVER_FETCHER=fixture
  --restart         replace our own server on the port when its settings differ
  --no-migrate      skip `yarn migrate:up`
  --timeout SEC     readiness timeout (default 90 prod, 240 dev)
  --allow-3000      permit port 3000 (reserved for the owner's own dev server)

Files: ${TMPDIR:-/tmp}/muni-serve-<port>.log, .pid, .state
EOF
}

# shellcheck source=scripts/dev/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cmd="${1:-}"
case "$cmd" in
  -h | --help) usage; exit 0 ;;
  start | stop | status) shift ;;
  *) usage >&2; exit 2 ;;
esac
port="${1:-}"
[[ -n "$port" && "$port" != -* ]] || { usage >&2; exit 2; }
shift

mode=prod build=none isolated_db=0 restart=0 migrate=1 timeout="" allow_3000=0
extra_env=()
while (($#)); do
  case "$1" in
    --prod) mode=prod ;;
    --dev) mode=dev ;;
    --build) build=force ;;
    --build-if-stale) build=stale ;;
    --isolated-db) isolated_db=1 ;;
    --env)
      [[ "${2:-}" == *=* ]] || muni_die "--env needs KEY=VALUE"
      extra_env+=("$2")
      shift
      ;;
    --restart) restart=1 ;;
    --no-migrate) migrate=0 ;;
    --timeout) timeout="${2:?--timeout needs seconds}"; shift ;;
    --allow-3000) allow_3000=1 ;;
    -h | --help) usage; exit 0 ;;
    *) muni_die "unknown option: $1 (see --help)" ;;
  esac
  shift
done

muni_check_port "$port" "$allow_3000"
root="$(muni_repo_root)"
log="$MUNI_TMP/muni-serve-$port.log"
pid_file="$MUNI_TMP/muni-serve-$port.pid"
state_file="$MUNI_TMP/muni-serve-$port.state"
url="http://localhost:$port"

recorded_pid() { if [[ -f "$pid_file" ]]; then tr -dc '0-9' <"$pid_file"; fi; }
alive() { [[ -n "$1" ]] && kill -0 "$1" 2>/dev/null; }

# Prints the listening PID when the server on the port is the one serve.sh recorded.
ours() {
  local rec listener
  rec="$(recorded_pid)"
  alive "$rec" || return 1
  listener="$(muni_port_pid "$port")"
  [[ -n "$listener" ]] && muni_is_descendant "$rec" "$listener" || return 1
  printf '%s\n' "$listener"
}

state_get() { if [[ -f "$state_file" ]]; then sed -n "s/^$1=//p" "$state_file" | head -n1; fi; }

do_status() {
  local listener
  if listener="$(ours)"; then
    echo "running: $url (pid $listener, $(state_get mode), db $(state_get db), tree $(state_get root))"
    echo "log: $log"
    return 0
  fi
  if muni_port_busy "$port"; then
    listener="$(muni_port_pid "$port")"
    echo "port $port is used by ${listener:+pid $listener, }a process serve.sh did not start"
    return 4
  fi
  echo "stopped: nothing listens on $port"
  return 3
}

kill_exact() {
  local pids=("$@") pid i
  for pid in "${pids[@]}"; do if alive "$pid"; then kill -TERM "$pid" 2>/dev/null || true; fi; done
  for ((i = 0; i < 50; i++)); do
    local any=0
    for pid in "${pids[@]}"; do alive "$pid" && any=1; done
    ((any)) || return 0
    sleep 0.2
  done
  for pid in "${pids[@]}"; do if alive "$pid"; then kill -KILL "$pid" 2>/dev/null || true; fi; done
}

do_stop() {
  local rec listener
  rec="$(recorded_pid)"
  listener="$(muni_port_pid "$port")"
  if [[ -z "$rec" ]]; then
    if muni_port_busy "$port"; then
      echo "refusing: port $port is used by ${listener:+pid $listener, }a process serve.sh did not start (no $pid_file)" >&2
      return 1
    fi
    echo "stopped: nothing listens on $port"
    return 0
  fi
  if [[ -n "$listener" ]] && ! { alive "$rec" && muni_is_descendant "$rec" "$listener"; }; then
    echo "refusing: pid $listener listens on $port but $pid_file records pid $rec; not killing it" >&2
    return 1
  fi
  if [[ -z "$listener" ]] && muni_port_busy "$port"; then
    echo "refusing: port $port is busy but its process is not visible (another user/container?)" >&2
    return 1
  fi
  local to_kill=()
  [[ -n "$listener" ]] && to_kill+=("$listener")
  alive "$rec" && [[ "$rec" != "$listener" ]] && to_kill+=("$rec")
  ((${#to_kill[@]} == 0)) || kill_exact "${to_kill[@]}"
  rm -f "$pid_file" "$state_file"
  echo "stopped: $url (pid ${to_kill[*]:-none})"
}

wait_ready() {
  local pid="$1" deadline=$((SECONDS + $2)) code
  while ((SECONDS < deadline)); do
    alive "$pid" || return 1
    if muni_port_busy "$port"; then
      code="$(curl -s -o /dev/null -m "$((deadline - SECONDS + 1))" -w '%{http_code}' "$url/" || true)"
      [[ "$code" != 000 && -n "$code" ]] && return 0
    fi
    sleep 0.5
  done
  return 2
}

do_start() {
  muni_load_env "$(muni_env_file "$root")"
  export PORT="$port" APP_URL="$url"
  local kv
  for kv in "${extra_env[@]}"; do export "${kv?}"; done

  if ((isolated_db)); then
    local exports
    exports="$("$script_dir/test-db.sh" --app "e2e_$port" --quiet)" || muni_die "could not prepare the isolated database"
    eval "$exports"
  fi
  local db_name="${DATABASE_URL##*/}"
  db_name="${db_name%%\?*}"

  if [[ "$mode" == prod ]]; then
    local build_log
    build_log="$MUNI_TMP/muni-build-$(basename "$root").log"
    if [[ "$build" == force || ! -f "$root/.next/BUILD_ID" ]]; then
      echo "building $root (log: $build_log)…" >&2
      MUNI_FORCE_BUILD=1 muni_build "$root" "$build_log" || muni_die "yarn build failed (log: $build_log)"
    elif [[ "$build" == stale ]] && ! muni_build_fresh "$root"; then
      echo "sources changed since the last build; rebuilding (log: $build_log)…" >&2
      muni_build "$root" "$build_log" || muni_die "yarn build failed (log: $build_log)"
    fi
  fi
  local build_id=""
  [[ "$mode" == prod ]] && build_id="$(cat "$root/.next/BUILD_ID")"
  local signature
  signature="$(printf '%s|' "$mode" "$root" "$DATABASE_URL" "${COVER_FETCHER:-}" "$build_id" "${extra_env[@]}")"

  local listener
  if listener="$(ours)"; then
    if [[ "$(state_get signature)" == "$signature" ]]; then
      echo "already running: $url (pid $listener, $mode, db $db_name, covers ${COVER_FETCHER:-live})"
      echo "log: $log"
      return 0
    fi
    ((restart)) || muni_die "our server on $port runs with other settings (or an older build); pass --restart or stop it first"
    echo "restarting $url with new settings…" >&2
    do_stop >/dev/null
  elif muni_port_busy "$port"; then
    listener="$(muni_port_pid "$port")"
    muni_die "port $port is in use by ${listener:+pid $listener, }a process serve.sh did not start; pick another port"
  fi

  : >"$log"
  if ((migrate)); then
    if ! (cd "$root" && yarn -s migrate:up) >>"$log" 2>&1; then
      if ((isolated_db)); then muni_die "migrations failed (log: $log)"; fi
      echo "warning: migrations failed on the shared database $db_name (log: $log); starting anyway" >&2
    fi
  fi

  local next_cmd=("$root/node_modules/.bin/next")
  if [[ "$mode" == prod ]]; then next_cmd+=(start --port "$port"); else next_cmd+=(dev --webpack --port "$port"); fi
  echo "--- serve.sh $(date -Is): ${next_cmd[*]}" >>"$log"
  # setsid: own session, so the server outlives the shell that started it.
  (cd "$root" && exec setsid "${next_cmd[@]}" >>"$log" 2>&1 </dev/null) &
  local pid=$!
  printf '%s\n' "$pid" >"$pid_file"
  {
    echo "pid=$pid"
    echo "mode=$mode"
    echo "root=$root"
    echo "db=$db_name"
    echo "build_id=$build_id"
    echo "signature=$signature"
  } >"$state_file"

  local wait_s="${timeout:-$([[ "$mode" == dev ]] && echo 240 || echo 90)}" rc=0
  wait_ready "$pid" "$wait_s" || rc=$?
  if ((rc != 0)); then
    ((rc == 2)) && echo "error: $url did not answer within ${wait_s}s" >&2
    ((rc == 1)) && echo "error: the server exited during startup" >&2
    tail -n 15 "$log" >&2
    do_stop >/dev/null 2>&1 || true
    echo "log: $log" >&2
    exit 1
  fi
  echo "started: $url (pid $(muni_port_pid "$port"), $mode, db $db_name, covers ${COVER_FETCHER:-live})"
  echo "log: $log"
}

case "$cmd" in
  start) do_start ;;
  stop) do_stop ;;
  status) do_status ;;
esac
