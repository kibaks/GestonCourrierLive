#!/bin/bash
# Lanceur de l'utilitaire de scan Gestion des Courriers pour macOS.
# Double-cliquez sur ce fichier : il installe les dépendances au premier lancement
# puis démarre le serveur de scan sur http://localhost:3001.
#
# Aucun pilote n'est nécessaire pour les scanneurs réseau AirScan / eSCL
# (Canon imageRUNNER et i-SENSYS, HP LaserJet, Epson, Brother…).

cd "$(dirname "$0")" || exit 1

# Node.js installé hors du PATH des applications graphiques (Homebrew Intel / Apple Silicon)
export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "❌ Node.js n'est pas installé."
  echo "   Installez la version LTS depuis https://nodejs.org puis relancez ce fichier."
  read -r -p "Appuyez sur Entrée pour fermer…"
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "📦 Premier lancement : installation des dépendances…"
  npm install --omit=dev || { read -r -p "Échec de l'installation. Entrée pour fermer…"; exit 1; }
fi

if curl -s -m 2 http://localhost:3001/api/health >/dev/null 2>&1; then
  echo "✅ L'utilitaire de scan tourne déjà sur http://localhost:3001"
  read -r -p "Appuyez sur Entrée pour fermer…"
  exit 0
fi

echo "🚀 Démarrage de l'utilitaire de scan (laissez cette fenêtre ouverte)…"
exec node server.js
