import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faDownload } from '@fortawesome/free-solid-svg-icons';

/** Installateur de chaque système : le bouton unique donne celui du poste. */
const SCANNER_AGENT_INSTALLERS = {
  windows: { url: '/downloads/Agent-Numerisation-ARMP-Windows.exe', file: 'Agent-Numerisation-ARMP-Windows.exe' },
  mac: { url: '/downloads/Agent-Numerisation-ARMP-Mac.pkg', file: 'Agent-Numerisation-ARMP-Mac.pkg' },
} as const;

type Platform = 'windows' | 'mac' | 'other';

export function detectPlatform(userAgent: string): Platform {
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return 'mac';
  return 'other';
}

const STEPS: Record<Exclude<Platform, 'other'>, React.ReactNode[]> = {
  windows: [
    <>Ouvrez le fichier téléchargé. Si Windows affiche « Windows a protégé votre ordinateur » : <em>Informations complémentaires</em> › <em>Exécuter quand même</em>.</>,
    <>Laissez la fenêtre d’installation se terminer (Node.js est installé automatiquement si besoin).</>,
    <>Si le pare-feu le demande, autorisez Node.js sur les <strong>réseaux privés</strong>.</>,
  ],
  mac: [
    <>Ouvrez le fichier téléchargé et suivez l’installateur. Si macOS le bloque : sur macOS 15 ou plus récent, <em>Réglages Système › Confidentialité et sécurité</em> › <em>Ouvrir quand même</em> ; sur les versions plus anciennes, clic droit › <em>Ouvrir</em>.</>,
    <>Si macOS demande d’autoriser « node » sur le <strong>réseau local</strong>, acceptez.</>,
  ],
};

/** Téléchargement de l'agent de numérisation à installer sur le poste qui numérise. */
export default function ScannerAgentDownload({ compact = false }: { compact?: boolean }) {
  const platform = typeof navigator === 'undefined' ? 'other' : detectPlatform(navigator.userAgent);

  return (
    <div className={compact ? 'mt-3' : 'mt-4 p-4 bg-white border border-gray-200 rounded-xl'}>
      {!compact && (
        <>
          <h3 className="text-sm font-semibold text-gray-900">Agent de numérisation pour ce poste</h3>
          <p className="text-xs text-gray-600 mt-1">
            À installer une fois sur chaque ordinateur qui numérise. Il détecte automatiquement les scanners du réseau
            et démarre tout seul à chaque ouverture de session.
          </p>
        </>
      )}
      {platform === 'other' ? (
        <p className="mt-3 text-xs text-gray-700">
          L’agent s’installe sur un ordinateur Windows ou Mac : ouvrez cette page depuis le poste qui numérise.
        </p>
      ) : (
        <>
          {/* Un seul bouton : il donne l’installateur du système de ce poste. */}
          <a
            href={SCANNER_AGENT_INSTALLERS[platform].url}
            download={SCANNER_AGENT_INSTALLERS[platform].file}
            className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <FontAwesomeIcon icon={faDownload} aria-hidden="true" />
            Télécharger l’installateur
          </a>
          <ol className="mt-3 list-decimal pl-5 space-y-1 text-xs text-gray-700">
            {STEPS[platform].map((step, i) => <li key={i}>{step}</li>)}
            <li>Revenez ici et cliquez sur <strong>Rafraîchir</strong> : les scanners du réseau apparaissent.</li>
          </ol>
        </>
      )}
    </div>
  );
}
