# Backend API - Détection de Scanners

Ce serveur backend Node.js permet la détection réelle des scanners connectés à votre système macOS.

## Installation

```bash
cd server
npm install
```

## Démarrage

```bash
npm run dev
```

Le serveur sera accessible sur `http://localhost:3001`

## Fonctionnalités

### Démarrage rapide sur Mac

Double-cliquez sur `Demarrer-Scan-Mac.command` (Node.js requis). Au premier lancement, macOS peut
demander l'autorisation d'ouvrir le fichier (clic droit > Ouvrir) et l'accès au réseau local : acceptez.

### Détection des scanners

Le backend utilise plusieurs méthodes pour détecter les scanners :

1. **Scanners réseau AirScan / eSCL (recommandé, sans pilote)** : découverte Bonjour (mDNS) en Node pur
   (`escl.js`), puis numérisation par HTTP. Fonctionne sur macOS, Windows et Linux avec la plupart des
   multifonctions récents (Canon imageRUNNER / i-SENSYS, HP LaserJet, Epson, Brother, Xerox…).
   Un scanneur ajouté à la main avec son adresse IP est aussi interrogé en eSCL.
2. **SANE** (macOS / Linux) : `scanimage -L`, pour les scanneurs USB ou réseau non AirScan
3. **Scanners USB** : via `system_profiler` et `ioreg` (macOS)
4. **TWAIN / WIA** (Windows)

Test rapide d'un scanneur réseau : `curl http://<ip>/eSCL/ScannerCapabilities` doit renvoyer du XML.

### API Endpoints

- `GET /api/scanners/detect` - Détecter tous les scanners disponibles
- `POST /api/scanners/:id/status` - Vérifier le statut d'un scanner
- `POST /api/scanners/:id/scan` - Initier un scan (à implémenter avec TWAIN/SANE)
- `GET /api/health` - Vérifier l'état du serveur

## Notes importantes

- Le scan réseau peut prendre quelques secondes car il teste plusieurs adresses IP
- Les scanners USB sont détectés via les commandes système macOS
- Pour une détection plus avancée, vous pouvez installer SANE (Scanner Access Now Easy) et utiliser `node-sane`

## Installation de SANE (optionnel)

Pour une meilleure détection et support de scan, installez SANE :

```bash
brew install sane-backends
```

Ensuite, installez la bibliothèque Node.js :

```bash
npm install sane
```

