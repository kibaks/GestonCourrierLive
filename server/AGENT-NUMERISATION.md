# Agent de numérisation ARMP (Windows et Mac)

Petit service local, installé sur chaque poste qui numérise. L'application web l'appelle sur
`http://127.0.0.1:3001` pour trouver les scanners et numériser.

## Ce qu'il détecte automatiquement

| Méthode | Ce qu'elle trouve |
|---|---|
| mDNS / AirScan (`_uscan._tcp`) | la plupart des multifonctions réseau récents (HP, Canon, Epson, Brother, Xerox, Ricoh…) |
| WS-Discovery (WSD) | les scanners réseau que Windows sait voir |
| Sondage eSCL du réseau local (/24) | les appareils qui n'annoncent rien (lancé seulement si rien d'autre n'est trouvé, ou avec `?deep=1`) |
| WIA / TWAIN (Windows) | les scanners USB et ceux déjà ajoutés dans Windows |
| SANE (Mac, si installé) | les scanners USB pris en charge par SANE |

Chaque scanner réseau est confirmé par ses capacités eSCL (modèle, couleur, résolutions, vitre,
chargeur, recto-verso) : une imprimante sans scanner ou un routeur ne sont pas listés.

Les scanners AirScan se numérisent **sans pilote fabricant** (badge « Sans pilote (AirScan) »).
Un scanner WSD sans eSCL doit être ajouté dans Windows (Paramètres › Imprimantes et scanners) ;
il passe alors par WIA.

## Le plus simple : double-clic

Téléchargez le paquet de votre système depuis l'application (Paramètres › Gestion des scanners ;
le bouton s'adapte : Windows ou Mac), décompressez-le, puis :

- **Windows** : double-cliquez sur `Installer (Windows).cmd`. Si Windows affiche « Windows a
  protégé votre ordinateur », cliquez sur « Informations complémentaires » puis « Exécuter quand même ».
- **Mac** : ouvrez le Terminal (Applications › Utilitaires), tapez `bash ` (avec l'espace),
  glissez `Installer (Mac).command` dans la fenêtre, puis appuyez sur Entrée. Cette méthode
  fonctionne sur toutes les versions de macOS. Si vous préférez double-cliquer sur le fichier et
  que macOS le bloque (il vient d'Internet) : sur macOS 15 ou plus récent, Réglages Système ›
  Confidentialité et sécurité › « Ouvrir quand même » ; sur les versions plus anciennes,
  clic droit › Ouvrir › Ouvrir.

Le reste de cette notice décrit l'installation en ligne de commande, qui fait la même chose.

## Installation sur Windows (une fois par poste)

1. Copier le dossier `server` sur le poste.
2. Dans ce dossier, PowerShell (sans droits administrateur) :

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install-agent-windows.ps1
   ```

   Le script installe Node.js 20+ si besoin (winget), copie l'agent dans
   `%LOCALAPPDATA%\ARMP\AgentNumerisation`, le lance à chaque ouverture de session (fenêtre
   masquée) et vérifie qu'il répond.
3. Dans l'application : Paramètres › Gestion des scanners › Détecter.

Désinstallation : `install-agent-windows.ps1 -Desinstaller`. Journal : `agent.log` dans le dossier d'installation.

Au premier lancement, le pare-feu Windows peut demander d'autoriser Node.js sur les **réseaux
privés** : accepter (nécessaire pour recevoir les réponses mDNS / WSD).

## Installation sur Mac (une fois par poste)

1. Copier le dossier `server` sur le Mac.
2. Dans le Terminal, depuis ce dossier (sans `sudo`) :

   ```bash
   bash install-agent-mac.sh
   ```

   Le script utilise Node.js 20+ (installé via Homebrew si besoin, sinon il indique de le prendre
   sur nodejs.org), copie l'agent dans `~/Library/Application Support/ARMP/AgentNumerisation`,
   crée un LaunchAgent qui le lance à chaque ouverture de session et le relance s'il s'arrête,
   puis vérifie qu'il répond.
3. Si macOS demande d'autoriser « node » à accéder au **réseau local** (macOS 15 et plus) ou à
   accepter des connexions entrantes, accepter : sinon aucun scanner réseau ne sera trouvé.
4. Dans l'application : Paramètres › Gestion des scanners › Détecter.

Désinstallation : `bash install-agent-mac.sh --desinstaller`. Journal :
`~/Library/Logs/ARMP-agent-numerisation.log`.

Sur Mac, un appareil vu à la fois par SANE et par AirScan n'apparaît qu'une fois, en AirScan
(sans pilote).

## Sécurité

- Écoute uniquement sur `127.0.0.1` : l'agent n'est pas joignable depuis le réseau.
- Seules les origines de l'application sont acceptées (production, recette, développement local) ;
  d'autres peuvent être ajoutées avec la variable `SCANNER_ALLOWED_ORIGINS` (liste séparée par des virgules).
- Les valeurs reçues sont filtrées avant usage ; la numérisation eSCL n'utilise que les adresses
  trouvées par la détection de l'agent, sur un réseau privé.

## Tests

```bash
cd server && node --test security.test.js discovery/discovery.test.js
```
