#!/bin/bash
# Construit le paquet téléchargeable de l'agent de numérisation :
#   public/downloads/agent-numerisation-armp.zip (+ .json : empreintes des fichiers inclus)
# À relancer après toute modification de server/ (le test server/package.test.js le vérifie).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="agent-numerisation-armp"
OUT="$ROOT/public/downloads"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

FILES=$(cd "$ROOT/server" && node --input-type=module -e "import { PACKAGE_FILES } from './package-files.js'; console.log(PACKAGE_FILES.join('\n'))")
mkdir -p "$STAGE/$NAME"
while IFS= read -r f; do
  mkdir -p "$STAGE/$NAME/$(dirname "$f")"
  cp -p "$ROOT/server/$f" "$STAGE/$NAME/$f"
done <<< "$FILES"
chmod +x "$STAGE/$NAME/Installer (Mac).command" "$STAGE/$NAME/install-agent-mac.sh"

mkdir -p "$OUT"
rm -f "$OUT/$NAME.zip"
(cd "$STAGE" && TZ=UTC find "$NAME" -exec touch -t 202601010000 {} + && zip -qrX "$OUT/$NAME.zip" "$NAME")
(cd "$ROOT/server" && node --input-type=module -e "import { manifest } from './package-files.js'; process.stdout.write(JSON.stringify(manifest(), null, 2) + '\n')") > "$OUT/$NAME.json"
echo "Paquet : public/downloads/$NAME.zip ($(du -h "$OUT/$NAME.zip" | cut -f1))"
