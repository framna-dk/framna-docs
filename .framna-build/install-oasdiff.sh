#!/bin/sh
# Installs the oasdiff binary used by the diff view into .framna-build/bin,
# using the version and checksum pinned in the Dockerfile. Skips the download
# when the right version is already installed. Linux x86_64 only, like the
# Docker image.
set -eu

cd "$(dirname "$0")/.."

version=$(sed -n 's/^ARG OASDIFF_VERSION=//p' Dockerfile)
checksum=$(sed -n 's/^ARG OASDIFF_CHECKSUM=//p' Dockerfile)
bin_dir=.framna-build/bin
bin="$bin_dir/oasdiff"

if [ -x "$bin" ] && "$bin" --version 2>/dev/null | grep -q "$version"; then
  exit 0
fi

mkdir -p "$bin_dir"
archive=$(mktemp)
trap 'rm -f "$archive"' EXIT
curl -fsSL "https://github.com/oasdiff/oasdiff/releases/download/v${version}/oasdiff_${version}_linux_amd64.tar.gz" -o "$archive"
echo "${checksum}  ${archive}" | sha256sum -c - >/dev/null
tar -xz -C "$bin_dir" -f "$archive" oasdiff
echo "Installed oasdiff ${version} to ${bin}"
