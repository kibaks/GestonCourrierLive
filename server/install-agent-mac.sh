#!/bin/bash
# Agent de numérisation ARMP — installation sur un Mac (macOS 12 ou plus).
#  - Copie l'agent dans ~/Library/Application Support/ARMP/AgentNumerisation
#  - Installe ses dépendances
#  - Le lance à chaque ouverture de session et le relance s'il s'arrête (LaunchAgent)
#  - Vérifie qu'il répond sur http://127.0.0.1:3001
#
# Utilisation (Terminal, dans le dossier « server », sans sudo) :
#   bash install-agent-mac.sh
#   bash install-agent-mac.sh --desinstaller
set -euo pipefail

PORT="${PORT:-3001}"
LABEL="online.armp.agent-numerisation"
TARGET="$HOME/Library/Application Support/ARMP/AgentNumerisation"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/ARMP-agent-numerisation.log"
DOMAIN="gui/$(id -u)"
SOURCE="$(cd "$(dirname "$0")" && pwd)"

if [[ "$(uname)" != "Darwin" ]]; then echo "Ce script est réservé à macOS." >&2; exit 1; fi
if [[ "$(id -u)" == "0" ]]; then echo "Lancez ce script sans sudo (installation pour votre session)." >&2; exit 1; fi

stop_agent() {
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
}

if [[ "${1:-}" == "--desinstaller" ]]; then
  stop_agent
  rm -f "$PLIST"
  rm -rf "$TARGET"
  echo "Agent de numérisation désinstallé."
  exit 0
fi

# 1. Node.js 20 ou plus (Homebrew, ou installateur officiel nodejs.org)
NODE="$(command -v node || true)"
for candidate in /opt/homebrew/bin/node /usr/local/bin/node; do
  [[ -z "$NODE" && -x "$candidate" ]] && NODE="$candidate"
done
MAJOR=0
[[ -n "$NODE" ]] && MAJOR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
if (( MAJOR < 20 )); then
  if command -v brew >/dev/null 2>&1; then
    echo "Node.js 20+ est requis. Installation via Homebrew…"
    brew install node
    NODE="$(brew --prefix)/bin/node"
  else
    echo "Node.js 20+ est requis : installez-le depuis https://nodejs.org (version LTS), puis relancez ce script." >&2
    exit 1
  fi
fi
NPM="$(dirname "$NODE")/npm"

# 2. Copie des fichiers (sans node_modules, journaux ni documentation)
stop_agent
mkdir -p "$TARGET" "$(dirname "$PLIST")" "$(dirname "$LOG")"
rsync -a --delete --exclude node_modules --exclude known-scanners.json --exclude '*.log' --exclude '*.md' --exclude .DS_Store "$SOURCE/" "$TARGET/"

# 3. Dépendances
(cd "$TARGET" && PATH="$(dirname "$NODE"):$PATH" "$NPM" ci --omit=dev --no-audit --no-fund >/dev/null)

# 4. LaunchAgent : démarrage à l'ouverture de session, relance automatique
xml_escape() { sed -e 's/&/\&amp;/g' -e 's/</\&lt;/g' -e 's/>/\&gt;/g' <<<"$1"; }
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$(xml_escape "$NODE")</string>
    <string>server.js</string>
  </array>
  <key>WorkingDirectory</key><string>$(xml_escape "$TARGET")</string>
  <key>EnvironmentVariables</key>
  <dict><key>PORT</key><string>$PORT</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Standard</string>
  <key>StandardOutPath</key><string>$(xml_escape "$LOG")</string>
  <key>StandardErrorPath</key><string>$(xml_escape "$LOG")</string>
</dict>
</plist>
EOF
plutil -lint "$PLIST" >/dev/null
launchctl bootstrap "$DOMAIN" "$PLIST"

# 5. Vérification
echo "Démarrage de l'agent (jusqu'à 2 minutes la première fois, macOS vérifie les nouveaux fichiers)…"
for _ in $(seq 1 150); do
  if curl -fsS -m 2 "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
    echo "Agent de numérisation installé et démarré (http://127.0.0.1:$PORT)."
    echo "Ouvrez l'application : Paramètres > Gestion des scanners > Détecter."
    echo "Si macOS demande d'autoriser « node » à accéder au réseau local, acceptez."
    exit 0
  fi
  sleep 1
done
echo "L'agent ne répond pas. Consultez $LOG" >&2
exit 1
