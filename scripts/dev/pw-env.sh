#!/usr/bin/env bash
# Source me (bash or zsh): `source scripts/dev/pw-env.sh` exports LD_LIBRARY_PATH so Playwright's
# Chromium launches without sudo (libraries extracted by playwright-libs.sh into the user cache).
# Running it instead (`scripts/dev/pw-env.sh`) prints the export line, for `eval "$(…)"`.
# The work runs in a strict-mode child script, so sourcing never changes your shell options.

if [ -n "${ZSH_VERSION:-}" ]; then
  # zsh only gets here through `source` (the shebang runs bash); $0 is the sourced file.
  __muni_pw_dir="$(dirname "$0")"
  __muni_pw_sourced=1
else
  __muni_pw_dir="$(dirname "${BASH_SOURCE[0]}")"
  __muni_pw_sourced=0
  [ "${BASH_SOURCE[0]}" != "$0" ] && __muni_pw_sourced=1
fi

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  echo "Usage: source scripts/dev/pw-env.sh   (or: eval \"\$(scripts/dev/pw-env.sh)\")"
  echo "Exports LD_LIBRARY_PATH for Playwright's Chromium; see scripts/dev/playwright-libs.sh --help."
elif [ "$__muni_pw_sourced" = 0 ]; then
  set -euo pipefail
  exec "$__muni_pw_dir/playwright-libs.sh" --print-env "$@"
else
  __muni_pw_env="$("$__muni_pw_dir/playwright-libs.sh" --print-env "$@")" &&
    eval "$__muni_pw_env"
fi
unset __muni_pw_dir __muni_pw_sourced __muni_pw_env
