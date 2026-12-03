#!/bin/sh
# H1 on the laptop: no secret in the code or in its history. Uses gitleaks, pinned and checked against the
# checksum its project publishes. The binary is kept outside the repository, in ~/.cache/scribe-tools.
#   sh scripts/secret-scan.sh
set -eu
VERSION=8.30.1
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) ASSET=darwin_arm64; SHA=b40ab0ae55c505963e365f271a8d3846efbc170aa17f2607f13df610a9aeb6a5 ;;
  *) echo "No pinned gitleaks for $(uname -s)-$(uname -m). Add its asset name and checksum here."; exit 1 ;;
esac
DIR="$HOME/.cache/scribe-tools/gitleaks-$VERSION"
BIN="$DIR/gitleaks"
if [ ! -x "$BIN" ]; then
  mkdir -p "$DIR"
  URL="https://github.com/gitleaks/gitleaks/releases/download/v$VERSION/gitleaks_${VERSION}_$ASSET.tar.gz"
  curl -fsSL -o "$DIR/gl.tar.gz" "$URL"
  GOT=$(shasum -a 256 "$DIR/gl.tar.gz" | cut -d' ' -f1)
  if [ "$GOT" != "$SHA" ]; then
    echo "gitleaks download does not match its published checksum. Not used."
    rm -f "$DIR/gl.tar.gz"
    exit 1
  fi
  tar -xzf "$DIR/gl.tar.gz" -C "$DIR" gitleaks
  rm -f "$DIR/gl.tar.gz"
fi
echo "== history ($(git rev-list --count HEAD) commits)"
nice -n 19 "$BIN" git --no-banner --redact .
echo "== working folder"
nice -n 19 "$BIN" dir --no-banner --redact .
echo "secret-scan: no leaks found (gitleaks $VERSION)"
