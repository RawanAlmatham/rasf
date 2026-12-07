#!/usr/bin/env bash
# Builds the Linux installers of the last commit of the current branch inside
# the rasf-linux-build image (see the Dockerfile beside this file) and puts
# them in <output folder>. The working copy is cloned inside the container:
# nothing is written into the project folder.
#
#   bash apps/desktop/scripts/linux/build.sh <output folder>

set -euo pipefail
out="${1:?output folder}"
mkdir -p "$out"
# On Windows, git gives the folder as D:/..., which Docker Desktop accepts.
root="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"

MSYS_NO_PATHCONV=1 docker run --rm -v "$root:/src:ro" -v "$out:/out" rasf-linux-build bash -c '
  set -e
  git clone -q /src /work && cd /work && git log --oneline -1
  npm ci --no-audit --no-fund
  npm run app:build -w @rasf/desktop -- --target x86_64-unknown-linux-gnu --bundles deb,rpm,appimage
  node scripts/release.mjs collect x86_64-unknown-linux-gnu linux-x86_64 /out
'
