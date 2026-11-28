#!/bin/sh
# Replaces lekha/ with the template's, at a commit, and records which in lekha/VERSION.
#   scripts/update-lekha.sh [commit]      main by default
set -eu
cd "$(dirname "$0")/.."
ref="${1:-main}"
tmp="dump/lekha-update"
rm -rf "$tmp"
mkdir -p dump
git clone --quiet https://github.com/RSamyak/kaystandard-template-app-lekha.git "$tmp"
git -C "$tmp" checkout --quiet "$ref"
rm -rf lekha
cp -R "$tmp/lekha" lekha
git -C "$tmp" rev-parse HEAD > lekha/VERSION
rm -rf "$tmp"
echo "lekha/ is now $(cat lekha/VERSION)"
