#!/bin/bash
# Construit les installateurs de l'agent de numérisation, à lancer sur un Mac (pkgbuild + Go) :
#   public/downloads/Agent-Numerisation-ARMP-Windows.exe  (Windows 10/11, x64 et ARM par émulation)
#   public/downloads/Agent-Numerisation-ARMP-Mac.pkg       (macOS 12 et plus)
#   public/downloads/agent-numerisation-armp.json          (empreintes des fichiers de l'agent)
# À relancer après toute modification de server/ ou installers/ (le test server/package.test.js le vérifie).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="agent-numerisation-armp"
OUT="$ROOT/public/downloads"
VERSION="1.1.0"
mkdir -p "$OUT"
# Anciens paquets .zip : remplacés par les installateurs.
rm -f "$OUT/$NAME.zip" "$OUT/$NAME-windows.zip" "$OUT/$NAME-mac.zip"

# Copie les fichiers de l'agent pour un système dans $2/$NAME.
stage() {
  local platform="$1" dest="$2/$NAME" files
  files=$(cd "$ROOT/server" && node --input-type=module -e "import { filesFor } from './package-files.js'; console.log(filesFor('$platform').join('\n'))")
  mkdir -p "$dest"
  while IFS= read -r f; do
    mkdir -p "$dest/$(dirname "$f")"
    cp -p "$ROOT/server/$f" "$dest/$f"
  done <<< "$files"
}

# Windows : exécutable Go qui contient l'agent et lance install-agent-windows.ps1.
STAGE="$(mktemp -d)"
stage windows "$STAGE"
(cd "$STAGE" && TZ=UTC find "$NAME" -exec touch -t 202601010000 {} + && zip -qrX "$ROOT/installers/windows/payload.zip" "$NAME")
rm -rf "$STAGE"
(cd "$ROOT/installers/windows" && go test ./... >/dev/null && \
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 GOTOOLCHAIN=local go build -trimpath -ldflags '-s -w' -o "$OUT/Agent-Numerisation-ARMP-Windows.exe" .)
rm -f "$ROOT/installers/windows/payload.zip"
echo "Windows : public/downloads/Agent-Numerisation-ARMP-Windows.exe ($(du -h "$OUT/Agent-Numerisation-ARMP-Windows.exe" | cut -f1))"

# Mac : paquet d'installation dont le script installe l'agent pour l'utilisateur connecté.
SCRIPTS="$(mktemp -d)"
stage mac "$SCRIPTS"
mv "$SCRIPTS/$NAME" "$SCRIPTS/agent"
cp "$ROOT/installers/mac/postinstall" "$SCRIPTS/postinstall"
chmod +x "$SCRIPTS/postinstall" "$SCRIPTS/agent/install-agent-mac.sh"
pkgbuild --quiet --nopayload --scripts "$SCRIPTS" --identifier online.armp.agent-numerisation \
  --version "$VERSION" "$OUT/Agent-Numerisation-ARMP-Mac.pkg"
rm -rf "$SCRIPTS"
echo "Mac : public/downloads/Agent-Numerisation-ARMP-Mac.pkg ($(du -h "$OUT/Agent-Numerisation-ARMP-Mac.pkg" | cut -f1))"

(cd "$ROOT/server" && node --input-type=module -e "import { manifest } from './package-files.js'; process.stdout.write(JSON.stringify(manifest(), null, 2) + '\n')") > "$OUT/$NAME.json"
