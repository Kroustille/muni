#!/usr/bin/env bash
# Makes Playwright's Chromium launch on Debian/Ubuntu/WSL without sudo: installs the browser if
# needed, finds shared libraries it cannot load (ldd) and extracts the Debian packages that
# provide them into a user cache (apt-get download + dpkg -x). Prints the LD_LIBRARY_PATH to use.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/dev/playwright-libs.sh [--print-env] [--probe] [--quiet]

Ensures `npx playwright install chromium` was done and every shared library of the Chromium
binaries resolves. Missing ones are extracted (no sudo) into
  ${XDG_CACHE_HOME:-$HOME/.cache}/muni/playwright-libs
Prints the library directory on stdout (empty when nothing is needed).

  --print-env  print `export LD_LIBRARY_PATH=…` instead (for eval; see pw-env.sh)
  --probe      also launch headless Chromium once to prove it works
  --quiet      no progress messages
EOF
}

# shellcheck source=scripts/dev/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

print_env=0 probe=0 quiet=0
while (($#)); do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --print-env) print_env=1 ;;
    --probe) probe=1 ;;
    --quiet) quiet=1 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done

say() { ((quiet)) || echo "playwright-libs: $*" >&2; }

root="$(muni_repo_root)"
cd "$root"
[[ -d node_modules/playwright-core ]] || muni_die "node_modules/playwright-core missing (run yarn install)"

lib_root="$MUNI_CACHE/playwright-libs"
case "$(uname -m)" in
  x86_64) triplet="x86_64-linux-gnu" ;;
  aarch64 | arm64) triplet="aarch64-linux-gnu" ;;
  *) triplet="$(uname -m)-linux-gnu" ;;
esac
lib_dirs=("$lib_root/usr/lib/$triplet" "$lib_root/usr/lib/$triplet/nss" "$lib_root/lib/$triplet")

browser_paths() {
  node -e '
    const { registry } = require("playwright-core/lib/server");
    for (const name of ["chromium", "chromium-headless-shell"]) {
      const e = registry.findExecutable(name);
      const p = e && e.executablePath();
      if (p) console.log(p);
    }' 2>/dev/null ||
    node -e 'console.log(require("playwright-core").chromium.executablePath())'
}

mapfile -t browsers < <(browser_paths)
missing_browser=0
for b in "${browsers[@]}"; do [[ -x "$b" ]] || missing_browser=1; done
if ((${#browsers[@]} == 0 || missing_browser)); then
  say "installing Chromium (npx playwright install chromium)…"
  npx playwright install chromium >&2
  mapfile -t browsers < <(browser_paths)
fi

existing_lib_path() {
  local d out=""
  for d in "${lib_dirs[@]}"; do [[ -d "$d" ]] && out="${out:+$out:}$d"; done
  printf '%s' "$out"
}

missing_libs() {
  local extra b
  extra="$(existing_lib_path)"
  for b in "${browsers[@]}"; do
    [[ -x "$b" ]] || continue
    LD_LIBRARY_PATH="${extra}${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" ldd "$b" 2>/dev/null |
      awk '/=> not found/ {print $1}'
  done | sort -u
}

# Debian/Ubuntu package candidates per soname (t64 names first: Debian 13 / Ubuntu 24.04).
packages_for() {
  case "$1" in
    libnspr4.so | libplc4.so | libplds4.so) echo "libnspr4" ;;
    libnss3.so | libnssutil3.so | libsmime3.so | libssl3.so) echo "libnss3" ;;
    libatk-1.0.so.0) echo "libatk1.0-0t64 libatk1.0-0" ;;
    libatk-bridge-2.0.so.0) echo "libatk-bridge2.0-0t64 libatk-bridge2.0-0" ;;
    libatspi.so.0) echo "libatspi2.0-0t64 libatspi2.0-0" ;;
    libcups.so.2) echo "libcups2t64 libcups2" ;;
    libasound.so.2) echo "libasound2t64 libasound2" ;;
    libdrm.so.2) echo "libdrm2" ;;
    libgbm.so.1) echo "libgbm1" ;;
    libxkbcommon.so.0) echo "libxkbcommon0" ;;
    libXcomposite.so.1) echo "libxcomposite1" ;;
    libXdamage.so.1) echo "libxdamage1" ;;
    libXfixes.so.3) echo "libxfixes3" ;;
    libXrandr.so.2) echo "libxrandr2" ;;
    libXext.so.6) echo "libxext6" ;;
    libX11.so.6) echo "libx11-6" ;;
    libxcb.so.1) echo "libxcb1" ;;
    libpango-1.0.so.0) echo "libpango-1.0-0" ;;
    libcairo.so.2) echo "libcairo2" ;;
    libdbus-1.so.3) echo "libdbus-1-3" ;;
    libexpat.so.1) echo "libexpat1" ;;
    libglib-2.0.so.0 | libgobject-2.0.so.0 | libgio-2.0.so.0) echo "libglib2.0-0t64 libglib2.0-0" ;;
    *) echo "" ;;
  esac
}

for round in 1 2 3; do
  mapfile -t missing < <(missing_libs)
  ((${#missing[@]} == 0)) && break
  if ((round == 3)); then break; fi
  if ! command -v apt-get >/dev/null || ! command -v dpkg >/dev/null; then
    muni_die "missing ${missing[*]} and no apt-get/dpkg to fetch them; install them system-wide"
  fi
  declare -A wanted=()
  unknown=()
  for so in "${missing[@]}"; do
    candidates="$(packages_for "$so")"
    if [[ -z "$candidates" ]]; then unknown+=("$so"); else wanted["$candidates"]=1; fi
  done
  ((${#unknown[@]} == 0)) || say "no known package for: ${unknown[*]}"
  ((${#wanted[@]} > 0)) || break
  say "missing ${missing[*]}; extracting packages into $lib_root"
  mkdir -p "$lib_root/debs"
  for candidates in "${!wanted[@]}"; do
    got=0
    for pkg in $candidates; do
      if (cd "$lib_root/debs" && apt-get download "$pkg" >/dev/null 2>&1); then got=1; break; fi
    done
    ((got)) || say "apt-get download failed for: $candidates"
  done
  for deb in "$lib_root"/debs/*.deb; do
    [[ -e "$deb" ]] && dpkg -x "$deb" "$lib_root"
  done
  unset wanted
done

if ((${#missing[@]} > 0)); then
  muni_die "Chromium still cannot load: ${missing[*]} (install them system-wide, e.g. npx playwright install-deps chromium)"
fi

lib_path="$(existing_lib_path)"

if ((probe)); then
  if ! LD_LIBRARY_PATH="${lib_path}${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" node -e '
      require("playwright-core").chromium.launch().then((b) => b.close()).catch((e) => {
        console.error(e.message.split("\n").slice(0, 8).join("\n")); process.exit(1);
      })'; then
    muni_die "headless Chromium failed to launch (see above)"
  fi
  say "headless Chromium launches"
fi

if ((print_env)); then
  if [[ -n "$lib_path" ]]; then
    printf 'export LD_LIBRARY_PATH=%q\n' "${lib_path}${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  fi
else
  printf '%s\n' "$lib_path"
fi
