#!/bin/bash
# Construit les paquets téléchargeables de l'agent de numérisation, un par système :
#   public/downloads/agent-numerisation-armp-windows.zip
#   public/downloads/agent-numerisation-armp-mac.zip
#   public/downloads/agent-numerisation-armp.json (empreintes des fichiers inclus)
# À relancer après toute modification de server/ (le test server/package.test.js le vérifie).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="agent-numerisation-armp"
OUT="$ROOT/public/downloads"
mkdir -p "$OUT"
# Ancien paquet commun aux deux systèmes : remplacé par les paquets Windows et Mac.
rm -f "$OUT/$NAME.zip"

for PLATFORM in windows mac; do
  STAGE="$(mktemp -d)"
  FILES=$(cd "$ROOT/server" && node --input-type=module -e "import { filesFor } from './package-files.js'; console.log(filesFor('$PLATFORM').join('\n'))")
  mkdir -p "$STAGE/$NAME"
  while IFS= read -r f; do
    mkdir -p "$STAGE/$NAME/$(dirname "$f")"
    cp -p "$ROOT/server/$f" "$STAGE/$NAME/$f"
  done <<< "$FILES"
  if [[ "$PLATFORM" == "mac" ]]; then
    chmod +x "$STAGE/$NAME/Installer (Mac).command" "$STAGE/$NAME/install-agent-mac.sh"
  fi
  ZIP="$OUT/$NAME-$PLATFORM.zip"
  rm -f "$ZIP"
  (cd "$STAGE" && TZ=UTC find "$NAME" -exec touch -t 202601010000 {} + && zip -qrX "$ZIP" "$NAME")
  rm -rf "$STAGE"
  echo "Paquet $PLATFORM : public/downloads/$NAME-$PLATFORM.zip ($(du -h "$ZIP" | cut -f1))"
done

(cd "$ROOT/server" && node --input-type=module -e "import { manifest } from './package-files.js'; process.stdout.write(JSON.stringify(manifest(), null, 2) + '\n')") > "$OUT/$NAME.json"
node "$ROOT/scripts/scanner-installers.mjs"
