#!/usr/bin/env bash
# Opens the built desktop app with a few fixtures and saves a screenshot of
# the screen for each, so the window on macOS and Linux can be reviewed
# without a machine of that kind. Used by the Desktop workflow.
#
#   bash apps/desktop/scripts/ci-screenshots.sh <output folder>
#
# On Linux, run it under xvfb-run. Needs ImageMagick's "import" on Linux.

set -euo pipefail

out="${1:-screenshots}"
mkdir -p "$out"
here="$(cd "$(dirname "$0")" && pwd)"
release="$here/../src-tauri/target/release"
exe="$release/rasf-desktop"
[ -f "$exe.exe" ] && exe="$exe.exe"

capture() {
  case "$(uname -s)" in
    Linux) import -window root "$1" ;;
    Darwin) screencapture -x "$1" ;;
    *)
      # Windows: the Rasf window only, never the rest of the screen.
      powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$here/capture-window.ps1")" "$(cygpath -w "$1")"
      ;;
  esac
}

# Only one copy of the app can run at a time (its web engine data folder is
# locked), so make sure each one has really gone before the next starts.
stop() {
  kill "$1" 2>/dev/null || true
  if [[ "$exe" == *.exe ]]; then
    taskkill //F //IM rasf-desktop.exe >/dev/null 2>&1 || true
    while tasklist //FI "IMAGENAME eq rasf-desktop.exe" 2>/dev/null | grep -q rasf-desktop; do sleep 0.25; done
    # WebView2's helper processes release the data folder a moment later.
    sleep 2
  fi
  wait "$1" 2>/dev/null || true
}

# Starts the app and waits until the page is ready. Returns 1 on timeout,
# leaving the app running so the screen can still be captured.
launch() {
  local query="$1" ready="$2"
  rm -f "$ready"
  RASF_START_QUERY="$query" RASF_READY_FILE="$ready" "$exe" &
  pid=$!
  for _ in $(seq 1 240); do
    [ -f "$ready" ] && return 0
    sleep 0.25
  done
  return 1
}

failures=0

shoot() {
  local name="$1" query="$2"
  local ready="$out/.ready-$name"
  if ! launch "$query" "$ready"; then
    # Keep a picture of what the window shows, to see why.
    capture "$out/$name-not-ready.png"
    stop "$pid"
    echo "The app did not report ready for $name" >&2
    failures=$((failures + 1))
    return 0
  fi
  # Let background parsing finish and the regions settle.
  sleep 2
  capture "$out/$name.png"
  stop "$pid"
  rm -f "$ready"
  echo "saved $out/$name.png"
}

shoot json-ar "fixture=json/content.json&lang=ar&theme=light"
shoot xml-en "fixture=xml/content.xml&lang=en&theme=light"
shoot yaml-en "fixture=yaml/content.yaml&lang=en&theme=light"
shoot markdown-ar "fixture=markdown/content.md&lang=ar&theme=dark"
shoot controls-en "fixture=bytes/utf8-direction-controls.txt&lang=en&theme=light"

# Before release: every look, and the parts of the window, so the
# three systems can be compared side by side (scripts/compare-systems.mjs).
for family in rasf paper khuzama sadu diriyah; do
  for scheme in light dark; do
    shoot "theme-$family-$scheme" "fixture=json/content.json&lang=ar&family=$family&theme=$scheme"
  done
done
shoot modes-left-ar "fixture=markdown/content.md&lang=ar&theme=light&mode=left"
shoot modes-right-ar "fixture=markdown/content.md&lang=ar&theme=light&mode=right"
shoot fields-ar "fixture=json/content.json&lang=ar&theme=light&fields=1"
shoot fields-yaml-en "fixture=yaml/content.yaml&lang=en&theme=light&fields=1"
shoot preview-en "fixture=markdown/content.md&lang=en&theme=light&preview=1"
shoot marks-ar "fixture=bytes/utf8-direction-controls.txt&lang=ar&theme=light&marks=1"
for section in look text direction editing language help about; do
  shoot "settings-$section-ar" "fixture=json/content.json&lang=ar&theme=light&section=$section"
done
shoot settings-look-en "fixture=json/content.json&lang=en&theme=dark&section=look"

exit $((failures > 0))
