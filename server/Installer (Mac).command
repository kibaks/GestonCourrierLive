#!/bin/bash
# Installe l'agent de numérisation ARMP sur ce Mac (double-clic).
cd "$(dirname "$0")" || exit 1
bash install-agent-mac.sh
echo
read -r -p "Appuyez sur Entrée pour fermer cette fenêtre…" _
